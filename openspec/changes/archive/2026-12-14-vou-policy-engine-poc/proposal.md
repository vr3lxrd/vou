## Why

A empresa precifica produtos usando o FICO DM (Blaze Advisor / Decision Modeler). É uma plataforma proprietária e fechada, que roda em JVM e cujas políticas ficam presas ao formato da FICO. O **vou** é uma POC para provar que é possível ter um motor de decisão próprio, declarativo, auditável e de baixa latência:
- requisitos: p99 < 10ms; ~50 TPS por produto e 300 TPS no agregado atual, com tendência de alta;
- premissa: políticas que mudam pouco (no máximo uma vez a cada 15 dias).

## What Changes

- Novo **formato de política** em YAML, validado por um JSON Schema próprio do vou. Cada política declara:
  - os contratos tipados de `inputs` e `outputs`;
  - um `flow` sequencial de nós (`rule`, `decision_table`, `expression`);
  - a estratégia `on_unresolved` (`default` | `error`);
  - o modo de arredondamento obrigatório `rounding` (`half_up` | `half_even` | `down`), com `scale` e `rounding` opcionais por output decimal.
- Política e testes aceitos em YAML ou JSON (todo JSON também é YAML válido).
- **Arquivo de testes obrigatório e separado da política** (`<nome>.tests.(yaml|json)`). Ele contém casos com input e output ou erro esperado, e se vincula à política por `product` e `version`.
- Namespaces explícitos: `input.*` (somente leitura), `var.*` (intermediárias) e `output.*` (contrato de saída).
- Expressões e condições em **CEL** (Common Expression Language), com type-check em tempo de build.
- **Compilador** `vou` (CLI em Go): YAML → validação → análise estática → IR tipado → **codegen Go** → binário estático. A análise estática cobre:
  - tipos;
  - cobertura e sobreposição de decision tables;
  - grafo de dependências e ciclos;
  - escrita em `input.*`.
- **Serviço de decisão** por produto: imagem de container imutável e versionada, que expõe `POST /decide` e devolve `output`, `trace` (quais nós e linhas foram usados) e a identificação da política (`product`, `version`, `digest`).
- **Testes executados no binário compilado** durante o build. Uma política sem arquivo de testes, ou com teste falhando, não gera artefato. A imagem leva o digest da política e o dos testes.

Fora de escopo nesta POC:
- inferência Rete em runtime;
- LLMs ou modelos probabilísticos (ex.: Jev) no caminho da decisão;
- dependência do GoRules Zen;
- interface de autoria para o negócio (equivalente ao RMA);
- tradutor automático FICO → vou;
- shadow mode contra o FICO;
- scorecards e nós de modelo de ML;
- datas de vigência e champion/challenger.

Questões em aberto, que não bloqueiam a POC:
- se algum ruleset do FICO roda em modo inferência (o compilador já detecta ciclos e rejeita);
- se o shadow mode contra o FICO entra numa fase seguinte.

## Capabilities

### New Capabilities
- `policy-schema`: formato YAML da política. Cobre metadados, contratos tipados de input e output, namespaces, tipos de nó (`rule`, `decision_table` com `hit_policy`, `expression`), linguagem de expressão (CEL), `on_unresolved`, `rounding`/`scale` e os formatos de arquivo aceitos (YAML/JSON).
- `policy-tests`: arquivo de testes obrigatório e separado. Cobre a localização (convenção ou `--tests`), o formato, o vínculo com a política, a validação dos casos contra o contrato e a regra de comparação de resultados.
- `policy-compiler`: CLI que valida a política, faz a análise estática (tipos, tabelas, dependências, ciclos), gera o IR, gera e compila o código Go e roda o arquivo de testes contra o binário gerado, com verificação cruzada no interpretador interno.
- `decision-service`: o binário e a imagem gerados por produto. Cobre o contrato HTTP `POST /decide`, a validação do input, a semântica de execução do flow, o comportamento de `on_unresolved`, o trace, a identificação da política e as respostas de erro.

### Modified Capabilities
<!-- Nenhuma: repositório novo, sem specs existentes. -->

## Impact

- Repositório novo. Cria o módulo Go do vou (CLI compilador + runtime mínimo compartilhado pelo código gerado), o JSON Schema da política, políticas de exemplo e o Dockerfile base (distroless).
- Dependências: Go ≥ 1.22, `cel-go` (expressões), uma lib de decimal (ex.: `shopspring/decimal` ou `cockroachdb/apd`), parser YAML e validador de JSON Schema.
- Não altera nenhum sistema existente. O FICO continua em produção, e o vou é avaliado em paralelo.
- Contexto da pesquisa: `docs/pesquisa/fico-dm-como-regras-sao-definidas.md`.
