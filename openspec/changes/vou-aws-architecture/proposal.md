## Why

O vou (`vou-policy-engine-poc`) compila políticas em binários e imagens, mas hoje tudo roda localmente. Para substituir o FICO em produção, o vou precisa rodar na AWS com pontos de controle claros:
- origem única e revisada das políticas (GitHub);
- gatilho automático e auditável da publicação;
- deploy sem indisponibilidade e com verificação antes de receber tráfego (blue/green);
- registro de qual versão está ativa em cada produto;
- rollback rápido para a versão anterior sem rebuild.

**Esta change é exclusivamente de desenho de arquitetura.** Ela define os componentes AWS, os fluxos, o modelo de dados e os contratos entre as partes, e **mapeia** as adaptações que o vou vai precisar. Nenhum código do vou é alterado aqui. As adaptações viram changes futuras.

## What Changes

- **Repositório GitHub de políticas** (`vou-policies`), com um diretório por produto (`policy` + `policy.tests`). Pull requests rodam `vou check`/`vou test` no GitHub Actions. O merge publica no S3 via OIDC, sem chaves de longa duração.
- **Bucket S3 de releases** (versionado, criptografado com KMS). Cada publicação grava a política, os testes e, por último, um `release.json` com digests e metadados do git. **O gatilho é o `release.json`**, não os arquivos individuais, o que evita disparos duplos e estados parciais.
- **Orquestração via EventBridge + Step Functions**, um workflow por release:
  1. registrar a versão;
  2. compilar e testar no CodeBuild;
  3. publicar a imagem no ECR;
  4. fazer o deploy blue/green;
  5. promover a versão a atual.
- **Execução em ECS Fargate**, com um serviço por produto atrás de um ALB interno e roteamento por host. O deploy usa o **blue/green nativo do ECS** (lançado em julho/2025, sem CodeDeploy):
  - listener de teste;
  - lifecycle hook que roda o próprio arquivo de testes da política contra o ambiente green;
  - bake time com rollback automático por alarmes de 5xx e latência.
- **Registro de versões em DynamoDB** (`vou-policy-registry`): histórico de versões por produto, um item `CURRENT` com a versão atual e a anterior, e eventos de auditoria append-only.
- **Rollback por flag no DynamoDB**: gravar `rollback_requested = true` no item `CURRENT` do produto. O DynamoDB Streams aciona o workflow de rollback, que reimplanta a imagem anterior já existente no ECR, usando o mesmo blue/green.
- **Sugestões adicionais**:
  - log de auditoria de decisões (CloudWatch Logs → Firehose → S3 → Athena);
  - VPC endpoints sem NAT;
  - contas separadas por ambiente;
  - imagens imutáveis e escaneadas;
  - cache de imagens base no ECR;
  - Graviton (ARM64);
  - métricas EMF;
  - dashboards e alarmes por produto.
- **Mapa de adaptações do vou** (só documentado):
  - tag e registry configuráveis em `vou image`;
  - build multi-arquitetura;
  - imagens base vindas do ECR;
  - shutdown gracioso com SIGTERM;
  - timeouts do servidor HTTP;
  - logs estruturados de decisão com mascaramento de dados pessoais;
  - `manifest.json` do build com resumo de testes e versão do compilador;
  - um modo para executar o arquivo de testes contra uma URL remota.

## Capabilities

### New Capabilities
- `policy-release-publishing`: repositório GitHub, validação em PR, publicação no S3 via GitHub Actions/OIDC, layout do bucket e formato do `release.json`.
- `policy-release-orchestration`: gatilho S3 → EventBridge, workflow Step Functions, build no CodeBuild, push no ECR, idempotência, serialização por produto e tratamento de falhas.
- `policy-deployment`: topologia ECS Fargate + ALB interno, blue/green nativo do ECS, validação do green com os testes da política, bake time e rollback automático por alarmes.
- `policy-version-registry`: modelo de dados DynamoDB, estados de uma versão, item `CURRENT`, trilha de auditoria e rollback por flag.

### Modified Capabilities
<!-- Nenhuma. As capacidades do motor não mudam nesta change. As adaptações necessárias estão mapeadas no design.md (seção "Mapa de adaptações do vou") e serão propostas em changes próprias. -->

## Impact

- **Código do vou:** nenhuma alteração nesta change. As lacunas estão mapeadas em `design.md`.
- **Novos sistemas:**
  - repositório GitHub `vou-policies` e GitHub Actions;
  - na AWS: S3, EventBridge, Step Functions, CodeBuild, ECR, ECS Fargate, ALB, Route 53 privado, DynamoDB (com Streams), Lambda, CloudWatch, KMS, IAM e CloudTrail.
- **Times envolvidos:** plataforma/cloud (conta, rede, IaC), segurança (IAM, OIDC, KMS), time de políticas (fluxo de PR) e sistemas consumidores (endpoint interno por produto; na POC, uma API Java no mesmo cluster ECS e na mesma VPC).
- **Entregáveis desta change:** documento de arquitetura com diagramas, modelo de dados, sequências de deploy e rollback, ADRs e o mapa de adaptações.
