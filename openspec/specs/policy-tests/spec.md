# policy-tests Specification

## Purpose
TBD - created by syncing change `vou-policy-engine-poc`. Update Purpose after archive.

## Requirements

### Requirement: Arquivo de testes obrigatório
Toda política SHALL ter um arquivo de testes separado. O compilador MUST localizar o arquivo:
- pelo argumento `--tests <arquivo>`, quando informado;
- ou, sem o argumento, pela convenção `<nome-da-política>.tests.(yaml|yml|json)` no mesmo diretório da política.

Se nenhum arquivo for encontrado, ou se houver mais de um candidato pela convenção, o compilador MUST falhar.

#### Scenario: Arquivo encontrado por convenção
- **WHEN** `vou build politicas/credito/policy.json` é executado e existe `politicas/credito/policy.tests.json`
- **THEN** o compilador usa esse arquivo de testes

#### Scenario: Arquivo explícito
- **WHEN** `vou build policy.yaml --tests casos/regressao.yaml` é executado
- **THEN** o compilador usa `casos/regressao.yaml`, mesmo que exista `policy.tests.yaml`

#### Scenario: Arquivo ausente
- **WHEN** `vou build policy.yaml` é executado sem `--tests` e não existe arquivo pela convenção
- **THEN** o build falha indicando que o arquivo de testes é obrigatório e os caminhos procurados

#### Scenario: Candidatos ambíguos
- **WHEN** existem `policy.tests.yaml` e `policy.tests.json` no diretório e `--tests` não foi informado
- **THEN** o build falha indicando a ambiguidade

### Requirement: Formato do arquivo de testes
O arquivo de testes SHALL ser YAML ou JSON, validado por um JSON Schema próprio (`schema/tests.v1.json`), com os campos:
- `policy`: `product` e `version` da política testada;
- `cases`: lista com ao menos um caso.

Cada caso MUST conter `name` (único no arquivo), `input` e exatamente um entre:
- `expect.output`: mapa de outputs esperados;
- `expect.error`: código de erro esperado (`unresolved` ou `evaluation_error`).

Campos desconhecidos MUST ser rejeitados.

#### Scenario: Arquivo válido
- **WHEN** o arquivo declara `policy: {product: credito-pessoal, version: 2026.10.1}` e um caso com `input: {score: 0.7, pa: 10000}` e `expect: {output: {taxa: 0.12}}`
- **THEN** o arquivo é válido

#### Scenario: Sem casos
- **WHEN** o arquivo declara `cases: []`
- **THEN** a validação falha indicando que é necessário ao menos um caso

#### Scenario: Caso com output e erro
- **WHEN** um caso declara `expect.output` e `expect.error` ao mesmo tempo
- **THEN** a validação falha

#### Scenario: Nomes duplicados
- **WHEN** dois casos têm `name: score alto`
- **THEN** a validação falha indicando o nome duplicado

### Requirement: Vínculo entre testes e política
O compilador SHALL comparar `policy.product` e `policy.version` do arquivo de testes com `metadata.product` e `metadata.version` da política, e MUST falhar quando divergirem.

#### Scenario: Versão divergente
- **WHEN** a política tem `version: 2026.10.2` e o arquivo de testes declara `version: 2026.10.1`
- **THEN** o build falha indicando as duas versões

### Requirement: Validação dos casos contra o contrato
Antes de executar, o compilador SHALL validar cada caso contra o contrato da política e MUST rejeitar o arquivo de testes quando:
- um `input` violar o contrato de inputs;
- um `expect.output` referenciar um output não declarado;
- um `expect.output` tiver valor incompatível com o tipo do output.

Um caso que espera input inválido não é um teste de decisão e MUST ser rejeitado.

#### Scenario: Output esperado inexistente
- **WHEN** um caso espera `{output: {juros: 0.1}}` e a política não declara `juros`
- **THEN** o arquivo de testes é rejeitado indicando o caso e o output

### Requirement: Comparação de resultados
Um caso SHALL passar quando:
- com `expect.output`, cada output listado é igual ao output produzido, comparando decimais por valor numérico depois do arredondamento de saída (`0.12` é igual a `0.1200`);
- com `expect.error`, o serviço retorna o código de erro esperado.

Outputs produzidos e não listados em `expect.output` MUST ser ignorados na comparação.

#### Scenario: Comparação decimal por valor
- **WHEN** o caso espera `taxa: 0.12` e o serviço produz `0.1200` (`scale: 4`)
- **THEN** o caso passa

#### Scenario: Erro esperado
- **WHEN** o caso espera `error: unresolved` e o serviço responde `422` com `unresolved`
- **THEN** o caso passa

#### Scenario: Output parcial
- **WHEN** a política produz `taxa` e `prazo` e o caso só declara `taxa` em `expect.output`
- **THEN** só `taxa` é comparado
