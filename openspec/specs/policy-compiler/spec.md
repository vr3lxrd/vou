# policy-compiler Specification

## Purpose
TBD - created by syncing change `vou-policy-engine-poc`. Update Purpose after archive.

## Requirements

### Requirement: Comandos da CLI
O compilador SHALL ser uma CLI `vou` com os comandos:
- `vou check <policy.yaml>`: valida e faz a análise estática;
- `vou test <policy> [--tests <arquivo>]`: `check`, depois compila num diretório temporário e executa o arquivo de testes contra o binário gerado;
- `vou build <policy> [--tests <arquivo>] -o <dir>`: o mesmo que `test`, mas publica o binário em `<dir>` somente se todos os casos passarem;
- `vou image <policy.yaml>`: `build` mais a imagem de container.

Cada comando MUST terminar com código de saída diferente de zero quando houver qualquer erro.

#### Scenario: Política válida
- **WHEN** `vou check` é executado sobre uma política válida
- **THEN** o comando termina com código 0

#### Scenario: Política inválida
- **WHEN** `vou build` é executado sobre uma política com erro de tipo
- **THEN** o comando termina com código diferente de zero, nenhum artefato é produzido em `<dir>` e o erro indica arquivo, nó e descrição

### Requirement: Validação estrutural
O compilador SHALL validar a política contra o JSON Schema do vou antes de qualquer outra etapa e MUST reportar todos os erros estruturais encontrados, não apenas o primeiro.

#### Scenario: Múltiplos erros
- **WHEN** a política tem dois campos obrigatórios ausentes
- **THEN** ambos os erros são reportados numa única execução

### Requirement: Type-check de expressões
O compilador SHALL inferir e checar o tipo de toda expressão contra os tipos declarados. Ele MUST rejeitar:
- atribuição de tipo incompatível com o alvo;
- operações entre tipos incompatíveis;
- comparações de `enum` com valores fora de `values`.

#### Scenario: Atribuição incompatível
- **WHEN** `output.taxa` é `decimal` e um nó atribui `output.taxa: "alta"`
- **THEN** o compilador rejeita indicando o nó e os tipos envolvidos

#### Scenario: Enum com valor inexistente
- **WHEN** `input.canal` é `enum` com `values: [app, loja]` e uma condição usa `input.canal == "site"`
- **THEN** o compilador rejeita indicando o valor inválido

### Requirement: Análise de atribuição definida
O compilador SHALL rejeitar a leitura de `var.*` ou `output.*` em um nó quando o nome não está definitivamente atribuído por um nó anterior e não declara `default`. Atribuem definitivamente:
- um nó `expression`;
- um nó `rule` que atribui o nome em `then` e em `else`;
- um nó `decision_table` que possui uma linha cujas condições são todas `-`.

#### Scenario: Leitura de var possivelmente não atribuída
- **WHEN** `var.segmento` só é atribuída no `then` de uma regra sem `else`, não declara `default` e um nó posterior lê `var.segmento`
- **THEN** o compilador rejeita indicando o nó leitor e o nome

#### Scenario: Referência a nome atribuído só depois
- **WHEN** o nó `a` lê `var.x` e `var.x` só é atribuída pelo nó `b`, posterior a `a`
- **THEN** o compilador rejeita indicando dependência fora de ordem entre `a` e `b`

### Requirement: Análise de decision tables
Para cada `decision_table`, o compilador SHALL:
- rejeitar tabelas `hit_policy: unique` que tenham duas linhas capazes de casar com o mesmo input, indicando os índices das linhas;
- emitir aviso para linhas de tabelas `hit_policy: first` que estejam totalmente cobertas por uma única linha anterior (linhas inalcançáveis).

#### Scenario: Sobreposição em unique
- **WHEN** uma tabela `unique` tem as linhas `["> 0.6", "-"]` e `["> 0.8", "< 12000"]`
- **THEN** o compilador rejeita indicando a sobreposição entre as duas linhas

#### Scenario: Linha inalcançável em first
- **WHEN** uma tabela `first` tem `["-", "-"]` como primeira linha e outras linhas depois
- **THEN** o compilador emite aviso de linhas inalcançáveis e a compilação prossegue

### Requirement: Geração de código determinística
O compilador SHALL gerar código Go a partir de um IR tipado. A geração MUST ser determinística: a mesma política e a mesma versão do compilador produzem código-fonte byte a byte idêntico. O binário gerado MUST NOT depender de interpretação de expressões em runtime.

#### Scenario: Build reprodutível
- **WHEN** `vou build` é executado duas vezes sobre o mesmo arquivo
- **THEN** o código-fonte Go gerado é idêntico nas duas execuções

### Requirement: Identificação da política
O compilador SHALL calcular o `digest` da política como `sha256` dos bytes do arquivo YAML de entrada e MUST embutir `product`, `version` e `digest` no binário gerado.

#### Scenario: Digest embutido
- **WHEN** um binário é gerado a partir de um arquivo com sha256 `abc…`
- **THEN** o serviço gerado reporta `digest: "sha256:abc…"`

### Requirement: Testes no código compilado bloqueiam o build
O compilador SHALL executar todos os casos do arquivo de testes (capacidade `policy-tests`) contra o **binário gerado** antes de publicar qualquer artefato. Ele MUST falhar quando qualquer caso divergir, mostrando para cada falha o nome do caso, o esperado, o obtido e o trace. Ao final, o compilador MUST reportar o total de casos executados, aprovados e reprovados.

#### Scenario: Todos os casos passam
- **WHEN** o arquivo de testes tem 120 casos e o binário gerado produz o esperado em todos
- **THEN** o build publica o artefato e reporta `120 passed, 0 failed`

#### Scenario: Teste falhando
- **WHEN** um caso espera `taxa: 0.12` e a lógica produz `0.18`
- **THEN** `vou build` falha, nenhum artefato é produzido e a saída mostra o caso, `0.12` esperado, `0.18` obtido e o trace

### Requirement: Verificação cruzada com o interpretador
Além de rodar no binário, o compilador SHALL executar cada caso de teste num interpretador interno do IR. Se o binário e o interpretador produzirem respostas diferentes para um mesmo caso, o compilador MUST falhar com um erro identificado como divergência interna do compilador, distinto de uma falha de teste da política.

#### Scenario: Divergência interna
- **WHEN** para um caso o interpretador produz `taxa: 0.12` e o binário produz `taxa: 0.13`
- **THEN** o build falha com erro de divergência interna do compilador, indicando o caso e os dois resultados

### Requirement: Imagem de container
`vou image` SHALL produzir uma imagem de container baseada em imagem mínima (distroless, usuário não-root) contendo apenas o binário gerado, com a tag `vou-<product>:<version>` e os labels:
- `vou.policy.digest`: sha256 do arquivo de política;
- `vou.tests.digest`: sha256 do arquivo de testes usado no build.

#### Scenario: Imagem gerada
- **WHEN** `vou image` é executado para `product: credito-pessoal`, `version: 2026.10.1`
- **THEN** existe a imagem `vou-credito-pessoal:2026.10.1` com os labels dos digests da política e dos testes
