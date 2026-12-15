# vou: material de apoio para a defesa da POC

> Todos os números e afirmações abaixo vêm de arquivos do repositório ou de medições feitas nele. Onde algo é
> proposta, suposição ou não foi medido, está dito. Última conferência: 2026-12-14.

## 1. A POC em 30 segundos

- **Problema:** a precificação roda no FICO DM, um BRMS proprietário em JVM. Requisitos: p99 < 10 ms, ~50 TPS por produto e 300 TPS agregados, políticas que mudam no máximo a cada 15 dias.
- **Solução:** o **vou** (vdm, *vini decision manager*) é um compilador de políticas. A política é um arquivo YAML/JSON com um arquivo de testes obrigatório. O compilador valida, testa e gera **um binário Go estático por produto** (e uma imagem de container) que expõe `POST /decide`.
- **Resultado medido:** p99 de **1,06 ms** a 300 req/s em uma política de 9 nós com tabela de 50 linhas, contra um limite de 10 ms. Zero erros em 8.999 requisições.
- **Onde a POC termina:** na imagem de container. Não há deploy; o rollback é trocar a tag da imagem.

```
policy.yaml + policy.tests.yaml
   │ vou check   schema → nomes → tipos → atribuição definida → tabelas
   ▼
 IR tipado ──► interpretador (oráculo)
   │
   ▼ codegen Go ──► go build ──► harness executa os testes ──► binário / imagem
```

## 2. De onde buscar as referências

### 2.1 Neste repositório (fonte primária)

| O que você procura | Onde está |
|---|---|
| Visão geral, comandos, formato da política, semântica decimal, API do serviço | [`README.md`](README.md) |
| Como o FICO define regras (Blaze Advisor / Decision Modeler) e o que o vou precisa replicar | [`docs/pesquisa/fico-dm-como-regras-sao-definidas.md`](docs/pesquisa/fico-dm-como-regras-sao-definidas.md) |
| Regras de negócio cobertas, em uma página | [`docs/regras-de-negocio.md`](docs/regras-de-negocio.md) |
| Decisões de arquitetura da POC (D1 a D8), alternativas consideradas, riscos | `openspec/changes/archive/2026-12-14-vou-policy-engine-poc/design.md` |
| Por que e o que muda (motivação, escopo, fora de escopo) | `openspec/changes/archive/2026-12-14-vou-policy-engine-poc/proposal.md` |
| Requisitos formais, com cenários (SHALL/MUST + WHEN/THEN) | [`openspec/specs/`](openspec/specs/): `policy-schema`, `policy-compiler`, `policy-tests`, `decision-service` |
| Tarefas e status de implementação (34 de 34 concluídas) | `openspec/changes/archive/2026-12-14-vou-policy-engine-poc/tasks.md` |
| JSON Schemas do formato | [`schema/policy.v1.json`](schema/policy.v1.json), [`schema/tests.v1.json`](schema/tests.v1.json) |
| Exemplos de política | [`examples/credito-pessoal`](examples/credito-pessoal) (JSON), [`examples/credito-pessoal-yaml`](examples/credito-pessoal-yaml), [`examples/bench-pricing.yaml`](examples/bench-pricing.yaml) |
| Benchmark: script, gerador de carga, relatório | [`bench/run.sh`](bench/run.sh), [`bench/loadtest/main.go`](bench/loadtest/main.go), [`bench/report.md`](bench/report.md) |
| Editor visual de políticas (change própria) | `openspec/changes/vou-policy-editor/` e [`editor/README.md`](editor/README.md) |
| Dicionário de sintaxe no editor (proposto, não implementado) | `openspec/changes/vou-editor-syntax-helper/` |
| Arquitetura AWS (proposta, não implementada) | [`docs/arquitetura/aws/`](docs/arquitetura/aws/README.md), com ADRs 0001 a 0005 |

### 2.2 Fontes externas

**Padrões e especificações**
- CEL (Common Expression Language): <https://github.com/google/cel-spec>. É a sintaxe de expressão do vou.
- cel-go, a implementação em Go usada como parser: <https://github.com/google/cel-go> (módulo `cel.dev/cel-go`, versão **v0.32.0**).
- JSON Schema 2020-12, usado para validar políticas e testes (o `$schema` dos arquivos em `schema/`).

**FICO** (a pesquisa registra que a documentação oficial está atrás de login; ver §6)
- FICO Blaze Advisor: <https://devcloud.fico.com/en/products/fico-blaze-advisor-decision-rules-management-system>
- FICO Decision Modeler no AWS Marketplace: <https://aws.amazon.com/marketplace/pp/prodview-exhrqcwnf63zi>
- Demais links (TDWI, The Register, InfoWorld, KDnuggets, Software AG, Vertica, OutSystems): lista completa ao final do documento de pesquisa.

**Bibliotecas** (repositórios de cada dependência, listados no §4)

## 3. Projetos open source em que nos baseamos

A distinção importa na defesa: uma coisa é **usar** uma biblioteca, outra é **se inspirar** num projeto, outra é **avaliar e descartar**.

### 3.1 Usados diretamente (estão no `go.mod` / `package.json`)

| Projeto | Papel no vou | Licença |
|---|---|---|
| **cel-go** (`cel.dev/cel-go` v0.32.0) | Só o **parser** de expressões (sem o ambiente completo, para manter o WASM menor). O type-checker e a semântica são próprios. O binário gerado **não** depende do cel-go. | Apache-2.0 |
| **cockroachdb/apd** (v3.2.3) | Aritmética decimal exata (contexto decimal128, 34 dígitos) no compilador e no runtime gerado. Dá controle explícito de precisão e arredondamento por operação. | Apache-2.0 |
| **santhosh-tekuri/jsonschema** (v6.0.3) | Validação do JSON Schema da política e dos testes. | Apache-2.0 |
| **go-yaml** (`gopkg.in/yaml.v3`) | Leitura de YAML, preservando a linha de cada nó para mensagens de erro. | MIT + Apache-2.0 |
| **golang.org/x/text** | Suporte de texto. | BSD |
| **distroless** (`gcr.io/distroless/static:nonroot`) | Imagem base de execução do container. | — (não verificado aqui) |

No editor: Angular 20 e Angular Material/CDK (MIT), CodeMirror 6 (MIT), `yaml` (ISC), `lossless-json` (MIT), Playwright (Apache-2.0). Ver §4.

### 3.2 Inspiração (não são dependência)

| Projeto | O que aproveitamos | Onde está registrado |
|---|---|---|
| **GoRules Zen** | Decisão de que todo número é decimal (no Zen, `rust_decimal`, 28 dígitos), o que reforça a escolha pelo decimal exato. O vou **não depende** do Zen (é um não-objetivo explícito). | `design.md`, D4 e Non-Goals |
| **GoRules `jdm-editor`** | A UX do editor visual e a grade de decision table. O vou não reutiliza o código: o jdm-editor edita outro formato (JDM), usa outra linguagem de expressão e simula com o engine do Zen. | `openspec/changes/vou-policy-editor/proposal.md` |
| **FICO Blaze Advisor** (proprietário, é a referência funcional) | O modelo de dados tipado (BOM), as metáforas de decisão (ruleset, decision table, decision flow) e o conceito de gerar código a partir das regras (Blaze Advisor for COBOL, citado na pesquisa como precedente). | `docs/pesquisa/` |

### 3.3 Avaliados e descartados

| Projeto | Motivo do descarte | Onde está registrado |
|---|---|---|
| **cel-go completo** | Não tem tipo decimal; proíbe misturar `int` e `double`. Inaceitável para pricing. | `design.md`, D3 |
| **expr-lang** | Também não tem decimal e não é uma especificação. | `design.md`, D3 |
| **`shopspring/decimal`** | API mais simples, mas controle de contexto e de arredondamento menos explícito que o `apd`. | `design.md`, D4 |
| **Gramática própria de expressão** | Mais trabalho e sintaxe menos conhecida. | `design.md`, D3 |
| **Engine único com IR embarcado** | Mais simples de manter e com desempenho também suficiente. Ficou como **plano B** caso o codegen se mostre frágil (o IR é o mesmo nos dois caminhos). | `design.md`, D1 |

> **Frase de defesa:** "No vou, *CEL* significa **sintaxe CEL**. Usamos o parser do cel-go, mas a semântica numérica é decimal exata, que o CEL não tem."

## 4. Tecnologias envolvidas

| Camada | Tecnologia | Observação |
|---|---|---|
| **Compilador / CLI** | Go (módulo `go 1.24`; medido com go1.27.3) | CLI `vou` com `check`, `test`, `build`, `image` |
| **Formato** | YAML ou JSON + JSON Schema | A extensão define o formato; a semântica é a mesma |
| **Expressões** | Sintaxe CEL (parser do cel-go), type-checker próprio | Subconjunto: `+ - * /`, comparações, `&& \|\| !`, ternário, `in [literais]`, `min`, `max`, `abs`, `round` |
| **Números** | `cockroachdb/apd` (decimal128, 34 dígitos) | Nunca `float64`; `0.1 + 0.2 = 0.3` |
| **Geração de código** | Templates Go, emissão determinística, `gofmt` | Mesmo input gera o mesmo código, byte a byte |
| **Serviço gerado** | `net/http` do Go; JSON lido com `UseNumber` | `POST /decide`, `GET /healthz`, `GET /policy`, porta em `PORT` |
| **Container** | Dockerfile multi-stage: `golang` → `distroless/static:nonroot` | Labels `vou.policy.digest` e `vou.tests.digest` |
| **Verificação** | Interpretador do IR como **oráculo** + binário gerado | Cada caso roda nos dois; diferença = "divergência interna" (exit 3) |
| **Testes do repositório** | `go test`; integração HTTP sobre binários realmente compilados; teste de propriedade (inputs aleatórios, binário vs. interpretador) | Ver §5.3 |
| **Editor** | Angular 20, Angular Material/CDK, CodeMirror 6 (+ Lezer), `yaml`, `lossless-json` | SPA estática, sem backend |
| **Simulação no editor** | Go compilado para **WebAssembly** (`GOOS=js GOARCH=wasm`) | O editor roda o próprio código do compilador |
| **Testes do editor** | Karma + Jasmine (unitários), Playwright (e2e) | |
| **Benchmark** | Gerador de carga próprio em Go (`bench/loadtest`) | Taxa aberta, evita *coordinated omission* |
| **Spec-driven** | OpenSpec (proposal → specs → design → tasks) | Rastreabilidade de requisito a tarefa |
| **AWS (proposta)** | GitHub Actions (OIDC), S3, EventBridge, Step Functions, CodeBuild, ECR, ECS Fargate (blue/green nativo), ALB interno, DynamoDB, CloudWatch | **Apenas desenho** em `docs/arquitetura/aws/`; não implementado |

## 5. Números

### 5.1 Benchmark de latência (`bench/report.md`)

**Cenário**

| Item | Valor |
|---|---|
| Política | `bench-pricing`: 9 nós, incluindo uma decision table de **50 linhas** (10 faixas de score × 5 prazos) |
| Carga | **300 req/s constantes** por 30 s, após 3 s de aquecimento, taxa aberta |
| Máquina | darwin/arm64, 10 CPUs, go1.27.3 (conforme o relatório) |
| Data da medição | 2026-10-23 |
| Alvo | processo único do binário gerado, em `127.0.0.1` |

**Resultado**

| Métrica | Valor |
|---|---|
| Requisições medidas | 8.999 |
| Taxa efetiva | 300,0 req/s |
| Erros (status ≠ 200) | **0** |
| p50 | 659,7 µs |
| p90 | 750,9 µs |
| **p99** | **1,055 ms** |
| p99,9 | 1,434 ms |
| máximo | 9,061 ms |
| **Limite** | **p99 < 10 ms → APROVADO** |

**Como ler:** o p99 fica em cerca de **1/9,5** do limite (10 ms ÷ 1,055 ms). O processo recebeu os 300 req/s **inteiros** em uma só política, ou seja, 6× a carga de ~50 TPS esperada por produto.

**Metodologia:** a latência é medida a partir do instante em que a requisição *deveria* ter sido enviada, não de quando foi enviada. Isso evita o viés de *coordinated omission*, que faz muitos testes de carga parecerem melhores do que são. Para repetir: `bench/run.sh [duração]` (o relatório é gravado em `bench/report.md`).

### 5.2 Outras medidas (feitas em 2026-12-14, em Apple M4 com go1.27.3)

| Medida | Valor | Observação |
|---|---|---|
| Tempo de `vou build` da política de benchmark | ~1,0 s | Com cache de build do Go aquecido; um build frio não foi medido |
| Tamanho do binário gerado (`vou-bench-pricing`) | 9,6 MB | Estático |
| Tamanho do módulo WASM do editor | 24 MB | Sem compressão; é o ponto menos favorável da POC |
| Testes do repositório (`go test ./...`) | 63 `--- PASS`, 0 `--- FAIL` | Contagem inclui subtestes |
| Tarefas da change da POC | 34 de 34 concluídas | `tasks.md` |

### 5.3 O que os testes cobrem

- Cada cenário dos specs `policy-schema`, `policy-tests` e `policy-compiler` tem teste na análise e no compilador.
- Testes de integração HTTP (`internal/e2e`) cobrem sucesso, `400`, `422 unresolved`, `422 evaluation_error`, default, trace, decimal exato, os três modos de arredondamento, zeros à direita, `round` intermediário e determinismo.
- Um teste de propriedade compara o binário gerado com o interpretador em milhares de inputs aleatórios.

### 5.4 O que esses números **não** provam (diga antes que perguntem)

- **É medição local, em loopback.** Não inclui rede, ALB (a ADR 0004 estima cerca de 1 ms a mais) nem TLS.
- **Uma política, uma máquina, um perfil de carga.** Não há teste com várias políticas ao mesmo tempo nem com concorrência maior que 300 req/s.
- **O máximo foi 9,06 ms**, abaixo do limite, mas perto dele. Foi um evento isolado (p99,9 = 1,43 ms), e a causa não foi investigada.
- **Não há medição de memória nem de CPU** do binário.
- **O relatório é de 2026-10-23.** Se a banca pedir número fresco, rode `bench/run.sh` na hora (ele regrava o `bench/report.md`).
- O limite de 10 ms é de p99 **de ponta a ponta** no ambiente real; a POC mede o serviço, não o ambiente.

## 6. Pontos fortes e limites, para as perguntas da banca

### Por que isso substitui o FICO nesse escopo?
Porque o núcleo é o mesmo: contrato tipado de dados, regras sequenciais, decision tables com hit policy e um fluxo que encadeia os nós. A pesquisa lista o que é necessário (tabela do §5 do documento) e a POC marca o que cobre. O que **não** cobre está nos limites abaixo.

### Por que gerar um binário por política, e não um engine genérico?
Com mudanças quinzenais, o custo de build é irrelevante. Em troca: nenhuma interpretação em runtime, o compilador Go vira uma camada extra de verificação, e a imagem identifica a política (digest + versão). O engine genérico com IR ficou como plano B, e o IR é o mesmo.

### Por que decimal, e não float?
`0.1 + 0.2` em `float64` dá `0.30000000000000004`. Em pricing isso muda fronteiras de regra e gera diferença de centavos. No vou todo número é decimal exato (34 dígitos), o arredondamento é **obrigatório e explícito** (`half_up`, `half_even`, `down`, sem default) e a saída é quantizada para exatamente `scale` casas.

### Como se garante que o binário calcula o que a política diz?
Três camadas: (1) análise estática no `check` (tipos, atribuição definida, tabelas sobrepostas); (2) o arquivo de testes, obrigatório, executado **no binário compilado**; (3) verificação cruzada contra o interpretador, que acusa qualquer divergência como erro interno do compilador. Falha em qualquer uma impede a publicação.

### Quais são os limites assumidos?
- **Não há inferência (Rete).** A pesquisa deixa claro que, se alguma política atual dependia de forward-chaining, ela não traduz direto. Nesse caso `vou check` acusa "dependência fora de ordem".
- Fora da POC (non-goals do design): scorecards, datas de vigência, champion/challenger, autoria para usuário de negócio (RMA), tradutor FICO → vou e *shadow mode* contra o FICO.
- A análise de tabelas não detecta cobertura de uma linha pela **união** de várias linhas anteriores (só por uma).
- A semântica de expressões é um **subconjunto** de CEL. O resto (macros, métodos, `%`, indexação, listas e mapas) é rejeitado com erro, e não aproximado.

### O que ainda é pergunta em aberto?
A pesquisa lista 8 perguntas para o time que opera o DM hoje. As mais críticas para a migração:
1. Qual produto exatamente (Blaze Advisor on-prem ou Decision Modeler na nuvem) e em qual versão.
2. Em que formato as políticas atuais podem ser exportadas (XML do repositório, FSML, DMN).
3. Algum ruleset roda em modo de **inferência**.
4. Qual modo de arredondamento e quantas casas por output as políticas usam, e se arredondam em etapas intermediárias.
5. Se existe log histórico de inputs e outputs do DM (insumo para testar paridade em *shadow mode*).

### Qual o nível de confiança da pesquisa sobre o FICO?
A documentação oficial fica atrás de login. O documento marca cada item como ✅ confirmado em fonte pública ou ⚠️ conhecimento consolidado, não reconfirmado. **Os pontos ⚠️ precisam ser validados com o time que opera o DM** (por exemplo: o formato de armazenamento em XML, o modo de inferência Rete e as datas de vigência).

## 7. Roteiro de demonstração

```sh
go build -o vou ./cmd/vou

# 1. política válida: check + testes no binário gerado
./vou check examples/credito-pessoal-yaml/policy.yaml
./vou test  examples/credito-pessoal-yaml/policy.yaml     # 6 passed, 0 failed

# 2. mesma política em JSON: mesma semântica
./vou test  examples/credito-pessoal/policy.json          # 6 passed, 0 failed

# 3. publicar o binário só se tudo passar, depois chamar o serviço
./vou build examples/credito-pessoal-yaml/policy.yaml -o out/
PORT=8080 ./out/vou-credito-pessoal &
curl -s localhost:8080/decide -d '{"score":0.9,"pa":10000,"canal":"app","valor":1000}'

# 4. benchmark
bench/run.sh 30s
```

Para mostrar o `check` falhando de propósito (boa demonstração do valor da análise estática): copie `examples/credito-pessoal-yaml/` para uma pasta nova e, em `policy.yaml`, mova o nó `segmento` (o primeiro do `flow`) para depois do nó `grade_taxa`. Rode `vou check` na cópia. Saída verificada:

```
erro: [nó grade_taxa] flow[1].inputs[0]: dependência fora de ordem: grade_taxa lê var.segmento, que só é atribuída pelo nó posterior segmento
```

O caminho do arquivo e o número da linha aparecem antes de `erro:`.

Editor com simulação em WebAssembly: `make wasm` e `cd editor && npm start`.
