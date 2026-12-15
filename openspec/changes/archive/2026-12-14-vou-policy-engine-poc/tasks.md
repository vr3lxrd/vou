## 1. Setup do repositório

- [x] 1.1 Criar o módulo Go (`go.mod`) e o layout de diretórios do design D8 (`cmd/vou`, `internal/*`, `runtime/`, `schema/`, `examples/`, `bench/`)
- [x] 1.2 Adicionar as dependências: parser do `cel-go`, `cockroachdb/apd/v3`, parser YAML e validador de JSON Schema
- [x] 1.3 Criar o esqueleto da CLI `vou` com os subcomandos `check`, `test`, `build`, `image` e códigos de saída

## 2. Formato da política (policy-schema)

- [x] 2.1 Escrever `schema/policy.v1.json` cobrindo metadata, inputs/vars/outputs (com `scale`/`rounding` em outputs decimais), nós `rule`/`decision_table`/`expression`, `on_unresolved` e `rounding`, rejeitando campos desconhecidos
- [x] 2.2 Implementar `internal/schema`: carregar YAML ou JSON pela extensão (rejeitando outras) e validar contra o schema embutido, reportando todos os erros com o caminho do campo
- [x] 2.3 Implementar `internal/policy`: structs do modelo e parse do YAML, preservando a posição (linha) de cada nó para mensagens de erro
- [x] 2.4 Validar regras semânticas simples: ids únicos, enum com `values`, default compatível com o tipo, `on_unresolved: default` exige default em todo output, número de colunas das linhas de tabela, `scale`/`rounding` só em outputs decimais e `rounding` exigindo `scale`
- [x] 2.5 Escrever `schema/tests.v1.json` (campo `policy` com product/version, `cases` com ao menos um caso, `name` único, `input`, exatamente um entre `expect.output` e `expect.error`)
- [x] 2.6 Implementar a localização do arquivo de testes (`--tests` ou convenção `<nome>.tests.(yaml|yml|json)`, com erro para ausente ou ambíguo), o vínculo por product/version e a validação dos casos contra o contrato da política
- [x] 2.7 Escrever `examples/credito-pessoal/policy.json` e `examples/credito-pessoal/policy.tests.json` (exemplo da exploração)

## 3. Expressões (sintaxe CEL, semântica decimal)

- [x] 3.1 Parsear expressões com o parser do `cel-go` e converter o AST para o AST interno do vou
- [x] 3.2 Rejeitar construções fora do subconjunto (macros, chamadas não suportadas) com erro indicando nó e construção
- [x] 3.3 Implementar a resolução de nomes por namespace (`input.`/`var.`/`output.`) e a regra de `input` somente leitura
- [x] 3.4 Implementar o type-checker com tipos `bool`/`int`/`decimal`/`string`/`enum`, unificação de literais numéricos, validação de valores de enum e funções `min`/`max`/`abs`/`round(x, n[, modo])`
- [x] 3.5 Implementar o parse das células de decision table (`-`, comparação, literal, intervalos, `in [..]`) e a normalização em conjuntos de valores

## 4. Análise estática e IR

- [x] 4.1 Definir o IR tipado (nós, expressões, tabelas normalizadas, metadados, digest sha256 do arquivo)
- [x] 4.2 Implementar a análise de atribuição definida, com erro específico de "dependência fora de ordem" (design D7)
- [x] 4.3 Implementar a detecção de sobreposição em tabelas `unique` (erro) e de linhas inalcançáveis em `first` (aviso) (design D6)
- [x] 4.4 Implementar `vou check` encadeando schema → parse → expressões → análise, com testes unitários para cada cenário dos specs `policy-schema`, `policy-tests` e `policy-compiler`

## 5. Runtime e interpretador (oráculo)

- [x] 5.1 Implementar o pacote `runtime/` com decimal (contexto decimal128 com o modo da política), quantização por output (`half_up`/`half_even`/`down`) com serialização em exatamente `scale` casas, estrutura de trace (incluindo antes/depois do arredondamento) e códigos de erro (`unresolved`, `evaluation_error`)
- [x] 5.2 Implementar o interpretador do IR com a semântica do spec `decision-service` (ordem, then/else, first/unique, on_unresolved, arredondamento na saída, trace)

## 6. Codegen Go e build

- [x] 6.1 Escrever os templates de codegen: structs `Input`/`Vars`/`Output`, função `Decide` linear, nós como blocos `if`, trace pré-alocado
- [x] 6.2 Garantir emissão determinística (ordenação estável, `gofmt`) com teste de build reprodutível
- [x] 6.3 Gerar o servidor HTTP: `POST /decide` (decode com `UseNumber`, validação 400, mapeamento 422), `GET /healthz`, `GET /policy`, porta via `PORT`
- [x] 6.4 Embutir `product`/`version`/`digest` no binário gerado
- [x] 6.5 Gerar o harness, um binário auxiliar que chama `Decide()` diretamente para cada caso e devolve JSON
- [x] 6.6 Implementar a execução dos testes: rodar os casos no harness compilado e no interpretador, comparar com `expect` (decimais por valor depois do arredondamento, outputs não listados ignorados) e comparar binário contra interpretador. Distinguir "teste da política falhou" de "divergência interna do compilador" e reportar o resumo passed/failed
- [x] 6.7 Implementar `vou test` (compila em diretório temporário e roda 6.6) e `vou build` (o mesmo, publicando em `-o` só se tudo passar)

## 7. Imagem de container

- [x] 7.1 Criar o Dockerfile multi-stage (golang → `distroless/static:nonroot`)
- [x] 7.2 Implementar `vou image`: tag `vou-<product>:<version>` e labels `vou.policy.digest` e `vou.tests.digest`

## 8. Verificação ponta a ponta

- [x] 8.1 Testes de integração HTTP cobrindo todos os cenários do spec `decision-service` (sucesso, 400, 422 unresolved, 422 evaluation_error, default, trace, decimal exato, arredondamento half_up/half_even/down, zeros à direita, `round` intermediário, determinismo)
- [x] 8.2 Teste de propriedade: inputs aleatórios executados no interpretador e no binário gerado devem produzir respostas idênticas
- [x] 8.3 Criar `examples/bench-pricing.yaml` (≥ 5 nós, tabela com 50 linhas) e o script de carga em `bench/` a 300 RPS. Registrar o relatório com p99 < 10ms
- [x] 8.4 Escrever o README: formato da política, semântica decimal do "CEL do vou", comandos da CLI e fluxo de build e deploy
