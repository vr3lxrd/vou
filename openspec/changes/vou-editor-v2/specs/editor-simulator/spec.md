## MODIFIED Requirements

### Requirement: Formulário de input gerado do contrato
O simulador SHALL ficar no inspector à direita e gerar um formulário vertical a partir de `inputs`, com um campo por input conforme o tipo:
- `bool` vira um interruptor;
- `enum` vira um controle segmentado quando tem até 4 valores, e uma lista quando tem mais;
- `int` e `decimal` viram campos numéricos aceitos como texto exato, sem conversão para float;
- `string` vira um campo de texto.

Cada campo MUST mostrar o nome e o tipo do input. O formulário MUST indicar os campos obrigatórios e se atualizar quando o contrato mudar. Os valores informados MUST ser mantidos ao trocar de seção. O usuário MUST poder alternar para um editor JSON do input.

#### Scenario: Formulário por tipo
- **WHEN** a política declara `score: decimal`, `canal: enum [app, loja]` e `novo: bool`
- **THEN** o inspector exibe um campo numérico, um controle segmentado com `app` e `loja` e um interruptor

#### Scenario: Contrato alterado
- **WHEN** o usuário adiciona o input `renda` enquanto o inspector está aberto
- **THEN** o campo `renda` aparece no formulário

### Requirement: Execução da simulação
O simulador SHALL executar `decide` do módulo WASM com a política atual em memória (inclusive alterações não salvas) e o input informado, **automaticamente**: sempre que o input ou a política mudarem, com o mesmo debounce do `check`, desde que todos os inputs obrigatórios estejam preenchidos. Execuções desatualizadas por uma nova edição MUST ser descartadas. O inspector MUST exibir:
- o `status`;
- o `output`, com a saída principal (o primeiro output do contrato) em destaque e as demais em lista, com os valores exatos já arredondados;
- os erros 400/422, quando houver.

Violações de input (`violations[].field`) MUST aparecer no campo correspondente do formulário. Enquanto faltar um input obrigatório, o inspector MUST NOT chamar `decide` e MUST indicar os campos que faltam, em vez de mostrar um erro 400. Se a política tiver erros de `check`, a simulação MUST ser bloqueada, com um link para o painel de problemas.

#### Scenario: Simulação ao vivo
- **WHEN** a política tem a regra `input.score > 0.6 || input.pa < 12000 → output.taxa = 0.12` e o usuário informa `score = 0.7` e `pa = 10000`
- **THEN** sem clicar em nada, o inspector exibe status 200 e `taxa = 0.12`

#### Scenario: Mudança no input
- **WHEN** a simulação de `credito-pessoal` mostra `taxa 0.0900` com `canal app` e o usuário escolhe `loja`
- **THEN** o inspector atualiza para `taxa 0.1000` sem outro clique

#### Scenario: Input incompleto
- **WHEN** o formulário está vazio
- **THEN** o inspector não mostra erro 400: indica os campos obrigatórios que faltam preencher

#### Scenario: Política com erro
- **WHEN** a política atual tem erro de tipo
- **THEN** a simulação não roda, e o inspector indica que há erros a corrigir, com link para o painel de problemas

### Requirement: Trace e destaque visual
A cada simulação, o editor SHALL mostrar o caminho percorrido no próprio editor:
- no pipeline, o resultado de cada passo (ramo de `rule`, linha casada ou `no_match` de `decision_table`, `aplicado` em `expression`, `pulado` em nós não executados);
- em decision tables, a linha casada com um destaque que acompanha a mudança de linha entre simulações e o texto "casou";
- em nós `rule`, o ramo executado;
- no inspector, os outputs com `defaulted` ou com arredondamento, mostrando o valor antes e depois.

Como a simulação reroda a cada alteração, o destaque MUST ser recalculado a partir da nova execução, em vez de ser apagado. Enquanto a política tiver erros de `check`, o destaque MUST ser removido. O trace completo, em ordem de execução, MUST continuar disponível no inspector, numa seção recolhível.

#### Scenario: Linha casada destacada
- **WHEN** a simulação casa a regra de índice 1 da tabela `grade_taxa`
- **THEN** a linha numerada 2 da grade de `grade_taxa` aparece destacada, com o texto "casou"

#### Scenario: Destaque acompanha a edição
- **WHEN** a linha 1 está destacada e o usuário muda `canal` de `app` para `loja`
- **THEN** o destaque passa para a linha 2, e o passo `grade_taxa` do pipeline mostra "linha 2"

#### Scenario: Arredondamento visível
- **WHEN** `output.valor` foi calculado como `10.125` e arredondado para `10.13`
- **THEN** o inspector exibe `10.125 → 10.13` para `valor`

### Requirement: Edição e execução de casos
O editor SHALL listar os casos do arquivo de testes na seção Testes e permitir:
- adicionar, editar, duplicar e remover casos (com `name`, `input` e `expect.output` ou `expect.error`);
- ver o resultado de todos os casos, executados ao vivo com `runTests` (capacidade `editor-live-tests`), e executá-los de novo sob demanda;
- abrir cada caso reprovado mostrando o esperado, o obtido e o trace.

O resumo MUST ser exibido como `<aprovados> de <total> passam`, com o ícone de status.

#### Scenario: Rodar testes
- **WHEN** 1 de 10 casos falha
- **THEN** a seção Testes mostra "9 de 10 passam" e destaca o caso reprovado com esperado, obtido e trace
