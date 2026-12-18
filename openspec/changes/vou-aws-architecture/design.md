## Context

O vou já compila uma política e seu arquivo de testes num binário e numa imagem Docker. A CLI `vou build`/`vou image` roda testes no binário e faz a verificação cruzada com o interpretador. O serviço expõe `POST /decide`, `GET /healthz` e `GET /policy`. Hoje tudo é local.

Requisitos para a AWS:
- políticas versionadas no GitHub, publicadas no S3 pelo GitHub Actions;
- gatilho por arquivo novo ou alterado no S3;
- build e deploy automatizados, de preferência blue/green;
- registro da versão atual em DynamoDB;
- rollback para a versão anterior por flag no DynamoDB.

Requisitos não funcionais herdados: p99 < 10ms, cerca de 50 TPS por produto e 300 TPS no agregado (em crescimento), mudanças no máximo quinzenais e trilha de auditoria.

**Escopo: apenas desenho.** Nenhum código do vou muda nesta change. As adaptações estão em "Mapa de adaptações do vou".

## Goals / Non-Goals

**Goals:**
- Fluxo ponta a ponta GitHub → S3 → build → ECR → ECS (blue/green) → registro, sem passo manual depois do merge.
- Validação em quatro camadas: PR, build, green antes do tráfego e bake time com alarmes.
- Rollback para a versão anterior em minutos, sem rebuild, acionado por flag.
- Trilha de auditoria que liga cada versão ativa ao commit, PR, autor, digests e imagem.

**Non-Goals:**
- Implementar IaC, pipelines ou código. Isso fica para changes futuras.
- Shadow mode contra o FICO e espelhamento de tráfego (citados como evolução).
- Editor visual hospedado na AWS (`vou-policy-editor` segue local/estático).
- Disaster recovery multi-região.

## Decisions

### D1. Visão geral

```
 ┌──────────── GitHub ────────────┐
 │ vou-policies                    │
 │  products/<p>/policy.yaml       │  PR: vou test + checagem de versão
 │  products/<p>/policy.tests.yaml │  merge: publish (OIDC)
 └───────────────┬─────────────────┘
                 │ 1. policy + tests + release.json (por último)
                 ▼
 ┌───────────────────────── AWS (conta do ambiente) ──────────────────────────────┐
 │                                                                                │
 │  S3 vou-releases ──(Object Created */release.json)──▶ EventBridge              │
 │  (versionado, KMS)                                       │                     │
 │                                                          ▼                     │
 │                                   Step Functions "vou-release"                 │
 │   DynamoDB                         ├─ valida release, registra RECEIVED ──────▶│ vou-policy-registry
 │   vou-policy-registry ◀────────────├─ lock por produto (CURRENT)               │
 │     │ Streams                      ├─ CodeBuild: vou build + image + push ──▶ ECR vou/<p>
 │     ▼                              ├─ ECS UpdateService (blue/green nativo)    │
 │   Lambda "rollback-trigger"        │     └─ hook Lambda: testes no green       │
 │     └──▶ Step Functions            ├─ promove ACTIVE / SUPERSEDED              │
 │          "vou-rollback"            └─ SNS: resultado                           │
 │                                                                                │
 │   Route 53 privado  <p>.vou.interno ──▶ ALB interno ──▶ ECS Fargate vou-<p>    │
 │                                          (prod :443 / teste :8443)  ≥2 tasks/AZs│
 │                                                                                │
 │   CloudWatch (logs, métricas, alarmes) · CloudTrail · KMS · VPC endpoints      │
 └────────────────────────────────────────────────────────────────────────────────┘
```

### D2. `release.json` como gatilho, e não cada arquivo
O S3 emite um evento por objeto. Se o gatilho fosse "qualquer arquivo novo", uma release (política + testes) dispararia dois processamentos, e o primeiro poderia ver a política nova com os testes antigos. Por isso o GitHub Actions grava os dois arquivos e, **por último**, o `release.json` com os sha256 dos dois. O workflow só processa o `release.json` e confere os digests. Isso atende o requisito "arquivo novo ou alterado no S3", com atomicidade lógica.

O `release.json` também é o elo de auditoria com o GitHub (commit, PR, autor, run do Actions).

- **Alternativa:** um único arquivo `.zip` por release. É atômico, mas tira a capacidade de inspecionar a política direto no S3 e dificulta a auditoria.

### D3. EventBridge + Step Functions como orquestrador
- **EventBridge:** recebe notificações nativas do S3, filtra por sufixo de chave e permite adicionar outros consumidores no futuro, como auditoria.
- **Step Functions:** precisa de estado próprio que um pipeline genérico não modela bem: escrita condicional no DynamoDB, lock por produto, espera com backoff, integração `.sync` com CodeBuild e ECS e caminhos de falha que atualizam o registro. Também dá a visualização de cada execução para auditoria.
- **Alternativas consideradas:**
  - **CodePipeline:** tem fonte S3 e ação de deploy ECS, mas o blue/green dele passa pelo CodeDeploy, e lock, registro e rollback por flag precisariam de Lambdas por fora.
  - **Lambda única:** o limite de 15 minutos não cobre build + bake time.

### D4. Por que o build roda na AWS e não no GitHub Actions
Seria possível compilar e publicar a imagem direto do GitHub Actions. Escolhemos o CodeBuild porque:
- o requisito define o S3 como fronteira e gatilho;
- o GitHub só ganha permissão para **escrever no S3**, nunca para ECR ou ECS, o que reduz a superfície da cadeia de suprimentos;
- build, imagem e deploy ficam dentro da conta, com logs e CloudTrail.

O GitHub continua rodando `vou test` no PR, como feedback rápido. O CodeBuild roda de novo, como defesa em profundidade.

### D5. Blue/green: ECS Fargate com a estratégia nativa do ECS (a principal dúvida)

**Como funciona:**

```
  ALB interno
   ├─ listener :443  (produção) ─ regra host=credito-pessoal.vou.interno ─▶ TG-blue  (v2026.10.1)
   └─ listener :8443 (teste)    ─ regra host=credito-pessoal.vou.interno ─▶ TG-green (v2026.10.2)

  UpdateService(task def nova, deploymentStrategy=BLUE_GREEN)
   1. scale-up do green no TG-green
   2. hook POST_SCALE_UP (Lambda) ─▶ roda policy.tests.* contra :8443 + confere GET /policy (version/digest)
         FAILED → ECS aborta, blue continua    SUCCEEDED ↓
   3. production traffic shift: :443 passa a apontar para o TG-green
   4. bake time (15 min) monitorando alarmes: 5xx, p99 > 10ms, 422 acima do baseline
         alarme → ECS volta o tráfego para o blue automaticamente
   5. fim do bake → blue é desligado → workflow promove a versão no DynamoDB
```

- O ECS ganhou blue/green nativo em julho/2025, sem CodeDeploy, com **lifecycle hooks** em Lambda (estágios de pré/pós scale-up, deslocamento de tráfego de teste e de produção), **bake time** e rollback automático.
- **O diferencial para o vou:** o hook de validação roda **o próprio arquivo de testes da política** contra o ambiente green, pelo listener de teste. A mesma evidência que aprovou o PR e o build é verificada no ambiente real antes de qualquer tráfego de produção.

**Alternativas avaliadas:**

| Opção | Blue/green | Encaixe com p99 < 10ms | Complexidade | Veredito |
|---|---|---|---|---|
| **ECS Fargate + blue/green nativo** | Nativo, com hooks e bake time | ✅ processo sempre quente, ALB adiciona ~1ms | Baixa | **Escolhida** |
| ECS + CodeDeploy | Sim (modelo anterior) | ✅ | Média (AppSpec, deployment group) | Superada pelo nativo |
| Lambda (imagem) + alias + CodeDeploy | Deslocamento de tráfego entre versões | ⚠️ cold start e API Gateway/URL; exige provisioned concurrency | Média | Não recomendada |
| EKS + Argo Rollouts | Muito flexível (canary, análise) | ✅ | Alta, se não houver EKS na empresa | Só se a empresa já opera EKS |
| App Runner | Sem controle de blue/green | ✅ | Baixa | Descartada |

**Detalhes da escolha:**
- **Por que Fargate e não ECS em EC2:** a carga é pequena e estável, e o Fargate elimina a gestão de instâncias. Se a variância de latência do Fargate incomodar, um capacity provider EC2 resolve sem mudar a arquitetura.
- **Por que ALB e não NLB:** o roteamento por host para N produtos num único balanceador, e o blue/green com NLB adiciona 10 minutos aos estágios de deslocamento.
- **Roteamento por host e não por path:** mantém o `POST /decide` do serviço inalterado, sem reescrita de URL.

### D6. Modelo do DynamoDB (single-table)

```
PK                      SK                              atributos principais
──────────────────────  ──────────────────────────────  ─────────────────────────────────────────────
PRODUCT#credito-pessoal CURRENT                         current_version=2026.10.2
                                                        previous_version=2026.10.1
                                                        rollback_requested=false, rollback_reason,
                                                        rollback_requested_by, lock_owner,
                                                        lock_expires_at, updated_at
PRODUCT#credito-pessoal VERSION#2026.10.2               status=ACTIVE, policy_sha256, tests_sha256,
                                                        image_uri, image_digest, compiler_version,
                                                        tests={passed:120,failed:0}, git_commit,
                                                        pr_url, author, s3_keys+versionIds,
                                                        execution_arn, received_at, active_at…
PRODUCT#credito-pessoal VERSION#2026.10.1               status=SUPERSEDED, …
PRODUCT#credito-pessoal EVENT#2026-11-03T14:02:11Z#a1b2 type=PROMOTED, version, actor, execution_arn
```

Estados:

```
 RECEIVED → BUILDING → BUILT → DEPLOYING → ACTIVE → SUPERSEDED
     │          │                  │          └────→ ROLLED_BACK
     ▼          ▼                  ▼
 INVALID_RELEASE / VERSION_CONFLICT   BUILD_FAILED   DEPLOY_FAILED
```

- **Promoção e rollback** usam `TransactWriteItems`: o item `VERSION#` novo, o item `VERSION#` antigo e o `CURRENT` mudam juntos ou não mudam.
- **Lock** é feito por escrita condicional em `CURRENT.lock_owner` com expiração (`lock_expires_at`), para não travar um produto se uma execução morrer.
- **Ordenação de versões:** a versão é um rótulo livre (ex.: `2026.10.2`), e "anterior" é definido pela **ordem de ativação**, não pela ordenação lexical. Por isso `previous_version` fica explícito no `CURRENT`.

### D7. Rollback por flag

```
 operador (role vou-rollback-operator)
   └─ UpdateItem CURRENT: rollback_requested=true, rollback_reason="…"
         │ DynamoDB Streams (filtro: rollback_requested mudou false→true)
         ▼
   Lambda rollback-trigger ─▶ Step Functions "vou-rollback"
         ├─ sem previous_version, ou lock ocupado → ROLLBACK_REJECTED, flag=false
         ├─ adquire lock
         ├─ UpdateService(task def da previous_version, imagem já no ECR) — mesmo blue/green + hook
         ├─ transação: atual→ROLLED_BACK, anterior→ACTIVE, CURRENT atualizado, flag=false
         └─ SNS + EVENT#ROLLBACK_COMPLETED
```

- **Por que reimplantar via blue/green em vez de só trocar o tráfego:** depois do bake time o blue antigo já foi desligado. A imagem anterior continua no ECR, e o rollback leva o tempo de subir tasks (cerca de 1 a 3 minutos) mais a validação. Durante o bake time, o rollback de emergência é **automático por alarme** e nem passa pela flag.
- **Rollbacks consecutivos:** cada rollback volta um passo na ordem de ativação, pulando versões `ROLLED_BACK`.
- **⚠️ Divergência com o GitHub:** depois de um rollback pela flag, a `main` do repositório ainda contém a versão revertida. O workflow MUST emitir um alerta de "drift", e o procedimento operacional exige um PR de revert (com versão nova) para realinhar o repositório. Sem isso, o próximo merge parte de uma base que não está em produção.

### D8. Segurança e governança
- **GitHub → AWS:** OIDC com condição de `sub` restrita a `repo:<org>/vou-policies:ref:refs/heads/main` e ao environment. A role só pode fazer `s3:PutObject` em `releases/*`.
- **ECR:**
  - tags **imutáveis** e scan on push;
  - lifecycle que **nunca** remove imagens de `current_version`/`previous_version`: as tags são marcadas como protegidas, ou a limpeza é feita por um job que consulta o registro;
  - pull-through cache para `golang` e `distroless`.
- **KMS:** chaves dedicadas para o bucket, a tabela e os logs.
- **DynamoDB:**
  - PITR e deletion protection;
  - os `EVENT#` são arquivados (Streams → Firehose) num bucket S3 com Object Lock, porque o IAM do DynamoDB não restringe pelo prefixo da sort key, e esse arquivo é a fonte oficial de auditoria;
  - escrita só pelas roles do workflow e pela `vou-rollback-operator`, esta última limitada aos atributos de rollback;
  - CloudTrail com data events da tabela.
- **Rede:** tasks em subnets privadas, ALB interno e VPC endpoints (ECR api/dkr, S3 gateway, DynamoDB gateway, Logs, STS), sem NAT no caminho de execução.

### D9. Observabilidade
- **ALB por target group:** `TargetResponseTime` (p99), `HTTPCode_Target_5XX_Count` e `RequestCountPerTarget`. Esses são os mesmos alarmes do bake time e do autoscaling.
- **Métricas do vou via EMF** (Embedded Metric Format nos logs): decisões por status (200/400/422), `unresolved`, `evaluation_error` e versão. Ver adaptações A6 e A7.
- **Dashboard por produto:** versão ativa (lida do registro), latência, erros e histórico de deploys.

### D10. Sugestão: log de auditoria de decisões
A auditoria de **qual versão está ativa** é coberta pelo registro. A auditoria de **cada decisão** (qual input gerou qual preço, com qual versão e trace) é um requisito típico de precificação e também é o insumo do futuro shadow mode contra o FICO:

```
 vou-<p> (stdout JSON, 1 linha por decisão) → CloudWatch Logs → subscription → Firehose
   → S3 (Parquet, particionado por produto/data) → Glue Catalog → Athena
```

- Cada registro leva `request_id`, produto, versão, digest, status, latência, output e trace.
- **Inputs com dados pessoais** precisam de mascaramento ou hash por declaração na política (LGPD). Ver adaptação A6.
- O log é assíncrono (stdout), então não afeta a latência do `/decide`.

### D11. Ambientes
- **Contas separadas:** `dev`, `hml` e `prd` (AWS Organizations), cada uma com seu bucket, workflow, ECR e registro.
- **Promoção:** o merge na `main` publica em `dev`. Publicar em `hml` e `prd` exige um GitHub Environment com aprovação, que dispara o mesmo workflow de publish para o bucket da conta de destino.
- **Evolução ("build once, promote"):** compilar uma vez numa conta de ferramentas e replicar a mesma imagem (mesmo digest) entre contas via replicação do ECR. Enquanto isso, cada conta compila de novo. A paridade é garantida pelo `policy_sha256` igual e pelo codegen determinístico.

### D12. Custo (ordem de grandeza, a validar com a região usada)
- Fargate 0,25 vCPU / 0,5 GB: cerca de US$ 9 a 12 por task/mês. Com 2 tasks por produto, US$ 20 a 25 por produto/mês, dobrando apenas durante deploys.
- ALB interno compartilhado: cerca de US$ 20 a 30/mês mais LCUs.
- Step Functions, CodeBuild, DynamoDB on-demand e EventBridge: centavos a poucos dólares por mês nesse volume.
- O custo dominante tende a ser logs de auditoria de decisões (D10) e VPC endpoints de interface. Graviton (ARM64) reduz o Fargate em cerca de 20%.

### D13. Conectividade dos consumidores (escopo da POC)

Na POC, o consumidor é **uma API Java que roda no mesmo cluster ECS e na mesma VPC do vou**. O cluster é só um agrupamento lógico. O que define o caminho é estar na mesma VPC.

```
task Java ──▶ Route 53 privado (<product>.vou.<domínio-interno>) ──▶ ALB interno :443
          ──▶ regra host-header ──▶ TG ativo (a|b, decidido pelo blue/green) ──▶ task vou :8080
```

- **Sem NLB.** O NLB não roteia por host e acrescenta 10 minutos a cada estágio do blue/green nativo (D5). Além disso, não expõe as métricas HTTP (`TargetResponseTime`, `HTTPCode_Target_*`) usadas pelos alarmes do bake time e balanceia por conexão, não por requisição.
- **Security groups:** saída 443 de `sg-<consumidor-java>` para `sg-vou-alb`, e entrada 443 em `sg-vou-alb` a partir de `sg-<consumidor-java>`. A listener de teste (:8443) **não** é liberada para o consumidor. `sg-vou-task` continua aceitando só `sg-vou-alb`.
- **O consumidor não chama as tasks diretamente** (IP da task, Cloud Map). O blue/green troca o tráfego no listener do ALB, e quem contorna o ALB fica preso no blue ou falha quando ele é desligado.
- **Service Connect descartado:** removeria o salto do ALB (cerca de 1ms), mas o hook de testes (:8443) e os alarmes do bake time foram desenhados sobre o ALB. Com 300 TPS, o ALB não é gargalo.
- **Contrato do cliente** (detalhado em `docs/arquitetura/aws/consumidores.md`):
  - decimais como **número** JSON (`BigDecimal`, nunca `double` nem string, que dá 400);
  - nenhum campo fora dos inputs da política (campo não declarado dá 400);
  - `400` e `422` sem retry; `5xx` e erro de conexão com **uma** nova tentativa, segura porque `/decide` é puro e sem estado;
  - keep-alive do cliente menor que o `idle_timeout` de 60s do ALB (ex.: `jdk.httpclient.keepalive.timeout=30`);
  - timeout por tentativa da ordem de 100ms (ajustável ao SLA da API Java);
  - registrar `policy.version` e `policy.digest` da resposta para auditoria.
- **Fora da POC (evolução):** consumidores em outras VPCs (Transit Gateway ou peering, com a hosted zone associada) ou outras contas (PrivateLink: NLB com target type `alb` na frente do ALB). O NLB só entra nesse cenário, nunca no lugar do ALB.

## Mapa de adaptações do vou

Esta seção apenas mapeia o que o vou precisa mudar. Nada é alterado nesta change.

| # | Lacuna (código atual) | Necessidade na AWS | Proposta de adaptação |
|---|---|---|---|
| A1 | `vou image` fixa a tag `vou-<product>:<version>` e só faz `docker build` local (`cmd/vou/exec.go`, `buildImage`) | Publicar no ECR `vou/<product>:<version>` | Flags `--tag`/`--registry` e, opcionalmente, `--push`. Alternativa: o buildspec faz `docker tag`/`push`, com o vou só reportando a tag. |
| A2 | Dockerfile gerado usa `golang:1.24` e `gcr.io/distroless/static:nonroot` fixos (`internal/codegen/templates.go`) | Imagens base pelo ECR pull-through cache (rate limit, cadeia de suprimentos) | Imagens base configuráveis (build args ou flags do `vou image`) |
| A3 | Sem escolha de arquitetura | Graviton (ARM64) no Fargate | `--platform linux/arm64` (buildx) ou `GOARCH` no estágio de build |
| A4 | `Serve` usa `ListenAndServe` sem tratar SIGTERM e sem timeouts (`runtime/service.go`) | O ECS envia SIGTERM no fim do blue/green e no scale-in. Sem drenagem, há requisições cortadas. | Shutdown gracioso (`Server.Shutdown` com prazo menor que o `stopTimeout` da task) e `ReadHeaderTimeout`/`ReadTimeout`/`WriteTimeout`/`IdleTimeout` configuráveis |
| A5 | O `manifest.json` do build tem só product/version/digests (`cmd/vou/exec.go`) | O registro precisa do resumo dos testes, da versão do compilador e do digest da imagem | Ampliar o manifesto (ou `--report <arquivo>` em JSON) com `tests.passed/failed`, `compiler_version` e, após `image`, a referência e o digest da imagem |
| A6 | O serviço não emite logs | Auditoria de decisões (D10) e diagnóstico | Log JSON estruturado por decisão (request_id, versão, digest, status, latência, output, trace opcional). **Mudança de schema:** marcar inputs sensíveis (ex.: `sensitive: true`) para hash ou mascaramento no log |
| A7 | Sem métricas próprias | Alarmes de negócio (422/unresolved) e dashboard | Métricas EMF no próprio log (sem dependência de SDK) |
| A8 | O arquivo de testes só roda contra o binário local (harness) | Hook do blue/green precisa rodar os testes contra o green via HTTP | `vou test --target <url>`, que reaproveita a mesma comparação de `policy-tests`. A Lambda do hook empacota a CLI `vou` (Lambda com imagem de container). Evita reimplementar a comparação na Lambda. |
| A9 | Sem correlação de requisição | Rastreabilidade entre consumidor e log de decisão | Aceitar ou gerar `X-Request-Id`, devolver no header e registrar no log |
| A10 | `/healthz` responde 200 assim que o processo sobe | Health check do ALB e do ECS | Suficiente hoje, porque não há dependências externas. Documentar o uso como health check do target group e da task. |
| A11 | `vou build` exige Go e Docker no ambiente | CodeBuild | Sem mudança de código. Imagem de build com a toolchain Go na mesma versão do compilador e modo privilegiado (Docker). Documentar. |
| A12 | Editor (`vou-policy-editor`) trabalha com arquivos locais | Autoria no repositório GitHub | Sem mudança obrigatória. Evolução: abrir e salvar direto num branch/PR do GitHub. |

## Risks / Trade-offs

- [Drift entre o GitHub e a produção após rollback por flag] → Alerta automático de drift, procedimento de revert por PR e dashboard mostrando a versão ativa contra a da `main`.
- [Lock órfão bloqueia um produto] → Lock com expiração (`lock_expires_at`) e alarme de execuções do Step Functions acima de N minutos.
- [ECR lifecycle remove a imagem da versão anterior e quebra o rollback] → Proteção explícita das imagens de `current`/`previous` (D8) e verificação de existência da imagem antes de aceitar o rollback.
- [Alarmes de bake time sensíveis demais (p99 com pouco tráfego)] → Alarmes com número mínimo de amostras e avaliação em janelas de 1 minuto, com M de N pontos.
- [Hook de testes lento com muitos casos] → Execução paralela no hook e limite de tempo do estágio. Se o arquivo crescer muito (ex.: milhares de casos do log FICO), separar uma suíte "smoke" para o green.
- [Rebuild por conta gera imagens com digests diferentes] → Aceitável no início, porque a paridade lógica é garantida pelo `policy_sha256`. A evolução é "build once, promote" (D11).
- [A versão é um rótulo livre e duas versões podem ser publicadas fora de ordem] → "Anterior" é definida pela ordem de ativação, e a checagem de versão nova no PR evita reutilização.

## Migration Plan

1. Validar o desenho com os times de plataforma, segurança e políticas (ADRs).
2. Implementar as adaptações A1, A2, A4, A5 e A8 no vou (pré-requisitos do pipeline), cada uma em change própria.
3. Implementar a IaC e as pipelines em `dev`, com um produto piloto.
4. Fazer um game day: deploy normal, falha de teste no green, alarme no bake, rollback por flag e lock órfão.
5. Promover para `hml`/`prd`, com o FICO ainda em produção. O cutover por produto fica em change futura (shadow mode).

## Open Questions

- Qual ferramenta de IaC é padrão na empresa (Terraform ou CDK)?
- A empresa já opera EKS? Se sim, Argo Rollouts vira alternativa a reavaliar.
- Qual região (sa-east-1?) e quais exigências de residência de dados para os logs de decisão?
- ~~Os consumidores estão na mesma VPC/conta, ou precisam de PrivateLink ou Transit Gateway até o ALB interno?~~ **Resolvida para a POC (D13):** uma API Java na mesma VPC e no mesmo cluster ECS, via ALB interno. Fica em aberto apenas para consumidores futuros fora dessa VPC.
- O rollback deve exigir aprovação de duas pessoas (ex.: flag mais confirmação), ou basta a role dedicada?
- Quais inputs das políticas atuais contêm dados pessoais (para A6)?
- Por quanto tempo reter os logs de decisão (regulatório)?
