# policy-schema Specification

## Purpose
TBD - created by syncing change `vou-policy-engine-poc`. Update Purpose after archive.

## Requirements

### Requirement: Formato de arquivo
Arquivos de política SHALL ser aceitos em YAML (`.yaml`/`.yml`) ou JSON (`.json`), com o mesmo JSON Schema e a mesma semântica nos dois formatos. A extensão MUST determinar o formato. Outras extensões MUST ser rejeitadas.

#### Scenario: Política em JSON
- **WHEN** a mesma política é fornecida como `policy.json` e como `policy.yaml`
- **THEN** as duas são aceitas e produzem o mesmo IR

#### Scenario: Extensão não suportada
- **WHEN** a política é fornecida como `policy.toml`
- **THEN** o arquivo é rejeitado indicando os formatos aceitos

### Requirement: Estrutura do documento de política
Uma política SHALL ser um documento com os campos de topo:
- `apiVersion` (valor `vou/v1`);
- `kind` (valor `Policy`);
- `metadata`, com `product` e `version` obrigatórios e `description` opcional;
- `inputs`, `vars` (opcional), `outputs`, `flow`, `on_unresolved` e `rounding`.

Os casos de teste não fazem parte da política. Eles ficam em um arquivo separado, definido na capacidade `policy-tests`.

O formato MUST ser definido por um JSON Schema versionado no repositório. Campos desconhecidos MUST ser rejeitados.

#### Scenario: Política mínima válida
- **WHEN** um documento declara `apiVersion: vou/v1`, `kind: Policy`, `metadata.product`, `metadata.version`, ao menos um input, ao menos um output, ao menos um nó em `flow`, `on_unresolved` e `rounding`
- **THEN** o documento é válido segundo o JSON Schema do vou

#### Scenario: Campo desconhecido
- **WHEN** um documento contém um campo de topo não previsto, como `rulez`
- **THEN** a validação falha indicando o caminho do campo desconhecido

### Requirement: Contratos tipados de inputs, vars e outputs
Cada entrada em `inputs`, `vars` e `outputs` SHALL declarar um `type` entre `bool`, `int`, `decimal`, `string` e `enum`. Tipos `enum` MUST declarar `values`. Inputs MAY declarar `required` (padrão `true`) e, quando numéricos, `min`/`max`. Outputs e vars MAY declarar `default`, e o default MUST ser compatível com o tipo declarado.

#### Scenario: Enum sem valores
- **WHEN** um input é declarado com `type: enum` sem `values`
- **THEN** a validação falha

#### Scenario: Default incompatível
- **WHEN** um output `taxa` do tipo `decimal` declara `default: "alta"`
- **THEN** a validação falha indicando incompatibilidade de tipo

### Requirement: Namespaces de variáveis
Expressões e alvos de atribuição SHALL referenciar variáveis exclusivamente pelos namespaces `input.<nome>`, `var.<nome>` e `output.<nome>`. Cada nome MUST estar declarado na seção correspondente. O namespace `input` MUST ser somente leitura.

#### Scenario: Referência a nome não declarado
- **WHEN** uma condição referencia `input.renda` e `renda` não está declarado em `inputs`
- **THEN** a política é rejeitada com erro indicando o nó e o nome não declarado

#### Scenario: Atribuição em input
- **WHEN** um nó tenta atribuir valor a `input.score`
- **THEN** a política é rejeitada com erro indicando que `input` é somente leitura

### Requirement: Linguagem de expressão
Condições e expressões SHALL usar a sintaxe CEL, restrita a um subconjunto suportado pelo vou:
- literais;
- referências com namespace;
- operadores aritméticos `+ - * /`;
- comparações `== != < <= > >=`;
- lógicos `&& || !`;
- ternário `? :`;
- `in` com lista literal;
- as funções `min`, `max`, `abs` e `round(x, casas[, modo])`. Sem `modo`, `round` usa o `rounding` da política.

Literais numéricos em contexto `decimal` MUST ser interpretados como decimais exatos, nunca como ponto flutuante binário. Construções fora do subconjunto MUST ser rejeitadas.

#### Scenario: Expressão suportada
- **WHEN** um nó usa `input.score > 0.6 || input.pa < 12000`
- **THEN** a expressão é aceita

#### Scenario: Construção não suportada
- **WHEN** um nó usa uma macro CEL fora do subconjunto, como `input.lista.exists(x, x > 1)`
- **THEN** a política é rejeitada com erro indicando a construção não suportada e o nó

### Requirement: Flow sequencial
`flow` SHALL ser uma lista ordenada de nós executados uma única vez, na ordem declarada. Cada nó MUST ter um `id` único na política e um `type` entre `rule`, `decision_table` e `expression`. Um mesmo alvo MAY ser atribuído por mais de um nó, e a última atribuição executada prevalece.

#### Scenario: Ids duplicados
- **WHEN** dois nós declaram `id: taxa_base`
- **THEN** a política é rejeitada

#### Scenario: Sobrescrita de output
- **WHEN** o nó `grade_taxa` atribui `output.taxa` e o nó posterior `ajuste_final` atribui `output.taxa: min(output.taxa, 0.25)`
- **THEN** a política é válida e o valor final de `output.taxa` é o atribuído por `ajuste_final`

### Requirement: Nó rule
Um nó `rule` SHALL declarar `when` (expressão `bool`) e `then` (mapa alvo → expressão). Ele MAY declarar `else` (mapa alvo → expressão). Quando `when` é falso e não há `else`, o nó não atribui nada.

#### Scenario: Regra com else
- **WHEN** um nó `rule` declara `when: input.score > 0.6`, `then: {output.taxa: 0.12}` e `else: {output.taxa: 0.18}`
- **THEN** a política é válida

#### Scenario: Condição não booleana
- **WHEN** `when` é `input.pa + 1`
- **THEN** a política é rejeitada com erro de tipo

### Requirement: Nó decision_table
Um nó `decision_table` SHALL declarar:
- `hit_policy` (`first` ou `unique`);
- `inputs` (lista de expressões);
- `outputs` (lista de alvos);
- `rules` (lista de linhas).

Cada linha MUST ter uma célula por input seguida de uma expressão por output. Cada célula de condição MUST ser:
- `-` (qualquer valor);
- um operador de comparação seguido de literal (ex.: `> 0.6`);
- um literal (igualdade);
- um intervalo `[a, b]`, `[a, b)`, `(a, b]` ou `(a, b)`;
- uma lista `in [..]`.

#### Scenario: Tabela válida
- **WHEN** uma tabela declara `inputs: [input.score, input.pa]`, `outputs: [output.taxa]` e linhas `["> 0.6", "-", 0.12]` e `["-", "-", 0.18]`
- **THEN** a política é válida

#### Scenario: Linha com número errado de colunas
- **WHEN** uma linha tem duas células de condição e a tabela declara três inputs
- **THEN** a política é rejeitada indicando o nó e o índice da linha

### Requirement: Nó expression
Um nó `expression` SHALL declarar `set` (mapa alvo → expressão) e sempre atribuir todos os seus alvos.

#### Scenario: Expressão de ajuste
- **WHEN** um nó `expression` declara `set: {output.taxa: "min(output.taxa, 0.25)"}`
- **THEN** a política é válida

### Requirement: Estratégia on_unresolved
Toda política SHALL declarar `on_unresolved` com valor `default` ou `error`, que define o comportamento quando um output não foi atribuído ao final do flow. Com `on_unresolved: default`, todo output MUST declarar `default`.

#### Scenario: Default sem valores
- **WHEN** a política declara `on_unresolved: default` e o output `taxa` não declara `default`
- **THEN** a política é rejeitada indicando o output sem default

#### Scenario: Estratégia ausente
- **WHEN** a política não declara `on_unresolved`
- **THEN** a política é rejeitada

### Requirement: Modo de arredondamento da política
Toda política SHALL declarar `rounding` com um modo entre:
- `half_up`: 0,125 → 0,13;
- `half_even`: arredondamento bancário, 0,125 → 0,12;
- `down`: truncamento em direção a zero, 0,129 → 0,12.

Não existe modo padrão implícito. A política MUST declarar o modo explicitamente.

#### Scenario: Modo ausente
- **WHEN** a política não declara `rounding`
- **THEN** a política é rejeitada indicando que o modo de arredondamento é obrigatório

#### Scenario: Modo inválido
- **WHEN** a política declara `rounding: ceiling`
- **THEN** a política é rejeitada listando os modos aceitos

### Requirement: Escala e arredondamento de outputs decimais
Outputs do tipo `decimal` MAY declarar:
- `scale`: inteiro ≥ 0, número de casas decimais da saída;
- `rounding`: modo que sobrescreve o da política para esse output.

`scale` e `rounding` MUST NOT ser declarados em outputs de outros tipos. `rounding` sem `scale` MUST ser rejeitado. Sem `scale`, o output sai com a precisão total do cálculo.

#### Scenario: Output com escala e modo próprio
- **WHEN** a política declara `rounding: half_up` e o output `iof` declara `type: decimal`, `scale: 2`, `rounding: down`
- **THEN** a política é válida, e `iof` usa truncamento enquanto os demais outputs usam `half_up`

#### Scenario: Escala em tipo não decimal
- **WHEN** um output `type: string` declara `scale: 2`
- **THEN** a política é rejeitada

#### Scenario: Rounding sem scale
- **WHEN** um output decimal declara `rounding: down` sem `scale`
- **THEN** a política é rejeitada indicando que `rounding` exige `scale`
