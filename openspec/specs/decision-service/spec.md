# decision-service Specification

## Purpose
TBD - created by syncing change `vou-policy-engine-poc`. Update Purpose after archive.

## Requirements

### Requirement: Endpoint de decisão
O serviço gerado SHALL expor `POST /decide`, que recebe um objeto JSON com os inputs da política. Em caso de sucesso, ele MUST responder `200` com:
- `output`: todos os outputs declarados;
- `trace`;
- `policy`: `product`, `version` e `digest`.

#### Scenario: Decisão bem-sucedida
- **WHEN** a política tem a regra `when: input.score > 0.6 || input.pa < 12000`, `then: {output.taxa: 0.12}` e o serviço recebe `{"score": 0.7, "pa": 10000}`
- **THEN** a resposta é `200` com `output.taxa` igual a `0.12` e a identificação da política

### Requirement: Validação do input
O serviço SHALL validar o input contra o contrato declarado antes de executar o flow. Ele MUST responder `400`, listando todas as violações com o campo e o motivo, quando:
- houver campo obrigatório ausente;
- houver tipo incompatível;
- houver valor fora de `min`/`max` ou de `values`;
- houver campo não declarado.

#### Scenario: Input obrigatório ausente
- **WHEN** o serviço recebe `{"score": 0.7}` e `pa` é obrigatório
- **THEN** a resposta é `400` indicando que `pa` está ausente

#### Scenario: Campo não declarado
- **WHEN** o serviço recebe `{"score": 0.7, "pa": 10000, "extra": 1}`
- **THEN** a resposta é `400` indicando o campo `extra` como não declarado

### Requirement: Precisão decimal
O serviço SHALL ler números do JSON sem conversão para ponto flutuante binário. Valores `decimal` MUST ser calculados com aritmética decimal exata e serializados no JSON de saída como números com a representação decimal exata.

#### Scenario: Soma decimal exata
- **WHEN** um output é calculado como `input.a + input.b` com `a = 0.1` e `b = 0.2`
- **THEN** o valor serializado é `0.3`

### Requirement: Arredondamento na saída
Os cálculos intermediários SHALL usar precisão total, sem arredondar, exceto onde a política chama `round` explicitamente. Ao final do flow, depois de aplicar `on_unresolved`, o serviço MUST arredondar cada output decimal que declara `scale`:
- para exatamente `scale` casas;
- usando o `rounding` do output ou, na falta dele, o da política.

A serialização MUST conter exatamente `scale` casas decimais, inclusive zeros à direita. Se o arredondamento alterar o valor, o trace MUST registrar, para aquele output, o valor antes e depois.

#### Scenario: Half-up na saída
- **WHEN** `rounding: half_up`, `output.valor` tem `scale: 2` e o cálculo resulta em `10.125`
- **THEN** o valor serializado é `10.13`

#### Scenario: Half-even na saída
- **WHEN** `rounding: half_even`, `output.valor` tem `scale: 2` e o cálculo resulta em `10.125`
- **THEN** o valor serializado é `10.12`

#### Scenario: Truncamento por output
- **WHEN** a política usa `half_up`, `output.iof` tem `scale: 2`, `rounding: down` e o cálculo resulta em `3.789`
- **THEN** o valor serializado de `iof` é `3.78`

#### Scenario: Zeros à direita
- **WHEN** `output.taxa` tem `scale: 4` e o cálculo resulta em `0.12`
- **THEN** o valor serializado é `0.1200`

#### Scenario: Arredondamento intermediário explícito
- **WHEN** um nó atribui `var.parcela = round(input.pa / 12, 2)` com `pa = 1000` e `rounding: half_up`, e `output.total = var.parcela * 12`
- **THEN** `var.parcela` vale `83.33` e `output.total` vale `999.96`

#### Scenario: Default também é arredondado
- **WHEN** `on_unresolved: default`, `output.taxa` tem `scale: 2` e `default: 0.185`, a política usa `half_up` e nenhum nó atribui `taxa`
- **THEN** o valor serializado é `0.19`

### Requirement: Semântica de execução
O serviço SHALL executar os nós do `flow` uma única vez, na ordem declarada:
- um `rule` aplica `then` quando `when` é verdadeiro e, caso contrário, aplica `else` se existir;
- um `decision_table` com `hit_policy: first` aplica a primeira linha que casa;
- um `decision_table` com `hit_policy: unique` aplica a única linha que casa;
- um `decision_table` sem linha que case não atribui nada;
- um `expression` aplica todas as atribuições.

Os alvos atribuídos MUST ficar visíveis aos nós seguintes. Para o mesmo input, a resposta MUST ser sempre idêntica.

#### Scenario: Primeira linha que casa
- **WHEN** uma tabela `first` tem as linhas `["> 0.6", "-", 0.12]` e `["-", "-", 0.18]` e o input tem `score = 0.7`
- **THEN** `output.taxa` é `0.12`

#### Scenario: Encadeamento via var
- **WHEN** o nó `segmento` atribui `var.segmento = "prime"` e o nó seguinte usa `var.segmento` como input de tabela
- **THEN** a tabela avalia usando `"prime"`

#### Scenario: Determinismo
- **WHEN** o mesmo input é enviado duas vezes
- **THEN** as duas respostas são idênticas

### Requirement: Outputs não resolvidos
Ao final do flow, se algum output não foi atribuído:
- com `on_unresolved: default`, o serviço SHALL preencher o output com seu `default` e marcá-lo como `defaulted` no trace;
- com `on_unresolved: error`, o serviço MUST responder `422` com o código `unresolved`, a lista de outputs não resolvidos e o trace.

#### Scenario: Default aplicado
- **WHEN** a política usa `on_unresolved: default`, `output.taxa` tem `default: 0.18` e nenhum nó atribui `output.taxa`
- **THEN** a resposta é `200` com `output.taxa = 0.18` e o trace indica `taxa` como `defaulted`

#### Scenario: Erro por não resolução
- **WHEN** a política usa `on_unresolved: error` e nenhum nó atribui `output.taxa`
- **THEN** a resposta é `422` com código `unresolved`, `taxa` na lista de não resolvidos e o trace

### Requirement: Erros de avaliação
Se a avaliação de uma expressão falhar em runtime (ex.: divisão por zero), o serviço SHALL responder `422` com o código `evaluation_error`, o `id` do nó, a descrição e o trace até o ponto da falha.

#### Scenario: Divisão por zero
- **WHEN** um nó calcula `input.a / input.b` e o input tem `b = 0`
- **THEN** a resposta é `422` com `evaluation_error` e o id do nó

### Requirement: Trace de execução
Toda resposta de `/decide`, exceto as de `400`, SHALL incluir `trace`: a lista, em ordem de execução, de cada nó com:
- `id`;
- `type`;
- `outcome`: `then`, `else` ou `skipped` para rule; índice da linha casada ou `no_match` para tabela; `applied` para expression;
- as atribuições efetuadas, com alvo e valor.

#### Scenario: Trace de regra
- **WHEN** a regra `taxa_base` casa pelo `then` atribuindo `output.taxa = 0.12`
- **THEN** o trace contém `{"id": "taxa_base", "type": "rule", "outcome": "then", "assignments": {"output.taxa": 0.12}}`

### Requirement: Endpoints operacionais
O serviço SHALL expor `GET /healthz` (`200` quando pronto) e `GET /policy` (`product`, `version`, `digest` e o contrato de inputs e outputs). Ele MUST escutar na porta definida pela variável de ambiente `PORT`, com padrão `8080`.

#### Scenario: Metadados da política
- **WHEN** `GET /policy` é chamado
- **THEN** a resposta contém `product`, `version`, `digest` e os contratos declarados

### Requirement: Desempenho
Num benchmark local com uma instância do serviço sob carga constante de 300 requisições por segundo, usando uma política de exemplo com ao menos 5 nós e uma tabela de 50 linhas, o p99 de latência de `/decide` SHALL ser menor que 10ms.

#### Scenario: Carga alvo
- **WHEN** o benchmark de carga do repositório é executado contra a política de exemplo
- **THEN** o relatório mostra p99 < 10ms a 300 RPS
