## ADDED Requirements

### Requirement: Build do módulo WASM
O repositório SHALL produzir um módulo `vou.wasm` a partir de `cmd/vou-wasm`, compilado com `GOOS=js GOARCH=wasm` e reutilizando os mesmos pacotes Go do compilador (`internal/policy`, `internal/expr`, `internal/analysis`, `internal/ir`, `runtime`). O módulo MUST NOT conter uma reimplementação própria da semântica de validação ou de execução.

#### Scenario: Módulo gerado
- **WHEN** o alvo de build do WASM é executado
- **THEN** são produzidos `vou.wasm` e o `wasm_exec.js` correspondente à versão do Go usada

#### Scenario: Mesma versão do motor
- **WHEN** o módulo é carregado e consultado sobre sua versão
- **THEN** ele informa a mesma versão de compilador que a CLI `vou` construída do mesmo commit

### Requirement: Função check
O módulo SHALL expor `check(policyText, format)`, onde `format` é `yaml` ou `json`. A função MUST retornar a lista completa de diagnósticos (erros e avisos) produzidos pelas mesmas etapas de `vou check`. Cada diagnóstico contém:
- `severity`: `error` ou `warning`;
- `code`;
- `message`;
- `path`: caminho no documento, ex.: `flow[2].rules[4][1]`;
- quando disponíveis, `nodeId`, `line` e `column`.

#### Scenario: Paridade com a CLI
- **WHEN** a mesma política é validada por `vou check` e por `check` no WASM
- **THEN** o conjunto de diagnósticos (severity, code, path) é idêntico

#### Scenario: Diagnóstico com caminho
- **WHEN** a política tem erro de tipo na célula da coluna 1 da linha 4 do nó de índice 2
- **THEN** o diagnóstico retornado tem `path: "flow[2].rules[4][1]"` e o `nodeId` do nó

### Requirement: Função decide
O módulo SHALL expor `decide(policyText, format, inputJson)`, que executa a política no interpretador do IR. A função MUST retornar o mesmo conteúdo que `POST /decide` do serviço gerado retornaria para o mesmo input: `status` (200, 400 ou 422), `output`, `trace`, `policy` e os erros. Se a política tiver erros de `check`, a função MUST retornar esses diagnósticos sem executar.

#### Scenario: Paridade com o serviço
- **WHEN** a mesma política e o mesmo input são enviados ao `decide` do WASM e ao `POST /decide` do binário gerado
- **THEN** `status`, `output` e `trace` são idênticos

#### Scenario: Política inválida
- **WHEN** `decide` é chamado com uma política que tem erro de tipo
- **THEN** a resposta contém os diagnósticos de `check` e nenhuma execução ocorre

### Requirement: Função runTests
O módulo SHALL expor `runTests(policyText, policyFormat, testsText, testsFormat)`. A função aplica as mesmas regras de validação, vínculo por product/version e comparação definidas pela capacidade `policy-tests` e MUST retornar, por caso: `name`, `passed`, o esperado, o obtido e o trace. Também retorna o resumo `passed`/`failed`.

#### Scenario: Caso reprovado
- **WHEN** um caso espera `taxa: 0.12` e a política produz `0.18`
- **THEN** o resultado do caso tem `passed: false`, esperado `0.12`, obtido `0.18` e o trace

### Requirement: Execução fora da thread de UI
O módulo SHALL ser carregado e executado dentro de um Web Worker, e as chamadas MUST ser assíncronas do ponto de vista da UI. Uma chamada que ultrapasse 5 segundos MUST ser cancelada (o Worker é reiniciado) e reportada como timeout.

#### Scenario: Timeout
- **WHEN** uma chamada a `runTests` passa de 5 segundos
- **THEN** a UI recebe um erro de timeout, o Worker é reiniciado e a interface continua responsiva
