## ADDED Requirements

### Requirement: Formulário de input gerado do contrato
O simulador SHALL gerar um formulário a partir de `inputs`, com um campo por input conforme o tipo:
- `bool` vira um interruptor;
- `enum` vira uma lista de `values`;
- `int` e `decimal` viram campos numéricos aceitos como texto exato, sem conversão para float;
- `string` vira um campo de texto.

O formulário MUST indicar os campos obrigatórios e se atualizar quando o contrato mudar. O usuário MUST poder alternar para um editor JSON do input.

#### Scenario: Formulário por tipo
- **WHEN** a política declara `score: decimal`, `canal: enum [app, loja]` e `novo: bool`
- **THEN** o formulário exibe um campo numérico, uma lista com `app` e `loja` e um interruptor

#### Scenario: Contrato alterado
- **WHEN** o usuário adiciona o input `renda` enquanto o simulador está aberto
- **THEN** o campo `renda` aparece no formulário

### Requirement: Execução da simulação
O simulador SHALL executar `decide` do módulo WASM com a política atual em memória (inclusive alterações não salvas) e o input informado. Ele MUST exibir:
- o `status`;
- o `output`, com os valores exatos já arredondados;
- os erros (400/422), quando houver.

Se a política tiver erros de `check`, a simulação MUST ser bloqueada, com indicação para o painel de validação.

#### Scenario: Simulação bem-sucedida
- **WHEN** a política tem a regra `input.score > 0.6 || input.pa < 12000 → output.taxa = 0.12` e o usuário simula `score = 0.7`, `pa = 10000`
- **THEN** o simulador exibe status 200 e `taxa = 0.12`

#### Scenario: Política com erro
- **WHEN** a política atual tem erro de tipo e o usuário tenta simular
- **THEN** a simulação não roda, e o simulador indica que há erros a corrigir

### Requirement: Trace e destaque visual
Depois de uma simulação, o simulador SHALL exibir o trace em ordem de execução e destacar no editor o caminho percorrido:
- nós `rule` com o ramo executado (`then`, `else` ou `skipped`);
- em decision tables, a linha casada (ou a indicação de `no_match`);
- outputs com `defaulted` ou com arredondamento, mostrando o valor antes e depois.

Qualquer alteração na política MUST limpar o destaque, pois ele deixa de corresponder ao documento.

#### Scenario: Linha casada destacada
- **WHEN** a simulação casa a linha 2 da tabela `grade_taxa`
- **THEN** a linha 2 aparece destacada na grade de `grade_taxa`

#### Scenario: Arredondamento visível
- **WHEN** `output.valor` foi calculado como `10.125` e arredondado para `10.13`
- **THEN** o trace exibe `10.125 → 10.13` para `valor`

### Requirement: Arquivo de testes no editor
O editor SHALL permitir criar um arquivo de testes novo (com `policy.product` e `policy.version` preenchidos a partir da política) ou abrir um existente em YAML ou JSON. O arquivo de testes MUST seguir as mesmas regras de salvamento preservando o formato que a política. O editor MUST alertar quando o `product` ou a `version` do arquivo de testes divergirem da política.

#### Scenario: Novo arquivo de testes
- **WHEN** a política `credito-pessoal` versão `2026.10.1` está aberta e o usuário cria um arquivo de testes
- **THEN** o arquivo já vem com `policy: {product: credito-pessoal, version: 2026.10.1}`

#### Scenario: Versão divergente
- **WHEN** o usuário muda a versão da política para `2026.10.2` com o arquivo de testes em `2026.10.1`
- **THEN** o editor exibe um alerta de divergência e oferece atualizar a versão no arquivo de testes

### Requirement: Edição e execução de casos
O editor SHALL listar os casos do arquivo de testes e permitir:
- adicionar, editar, duplicar e remover casos (com `name`, `input` e `expect.output` ou `expect.error`);
- executar todos os casos com `runTests` do WASM, exibindo o resumo `passed`/`failed`;
- abrir cada caso reprovado mostrando o esperado, o obtido e o trace.

#### Scenario: Rodar testes
- **WHEN** o usuário executa os testes e 1 de 10 casos falha
- **THEN** o editor mostra `9 passed, 1 failed` e destaca o caso reprovado com esperado, obtido e trace

### Requirement: Simulação vira caso de teste
Depois de uma simulação, o usuário SHALL poder salvá-la como caso de teste. O editor cria um caso com o input usado e, como `expect`, o output obtido ou o código de erro (`unresolved`/`evaluation_error`). O usuário MUST informar um `name` único antes de confirmar.

#### Scenario: Salvar simulação como caso
- **WHEN** o usuário simula `score = 0.7`, `pa = 10000`, obtém `taxa = 0.12` e escolhe salvar como caso com o nome `score alto`
- **THEN** o arquivo de testes passa a ter o caso `score alto` com esse input e `expect.output.taxa = 0.12`
