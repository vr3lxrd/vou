## ADDED Requirements

### Requirement: Criar política nova
O editor SHALL permitir criar uma política nova a partir de um modelo mínimo. O usuário escolhe o formato (YAML ou JSON) e informa `product` e `version`. O modelo MUST conter todos os campos obrigatórios do schema (`rounding`, `on_unresolved`, um input, um output e um nó), de forma que passe no `check` sem erros.

#### Scenario: Nova política válida
- **WHEN** o usuário cria uma política nova em JSON com `product: cartao` e `version: 1.0.0`
- **THEN** o editor abre um documento que passa no `check` sem erros, e o formato de salvamento é JSON

### Requirement: Abrir política existente
O editor SHALL abrir arquivos `.yaml`, `.yml` e `.json` do computador do usuário, deduzindo o formato pela extensão. Arquivos com extensão diferente MUST ser recusados. Um arquivo que não puder ser parseado MUST ser recusado com a mensagem de erro de parse e a linha. Um arquivo que puder ser parseado mas tiver erros de `check` MUST ser aberto, com os erros exibidos, para que possa ser corrigido.

#### Scenario: Abrir YAML existente
- **WHEN** o usuário abre `credito-pessoal/policy.yaml`
- **THEN** o editor exibe a política nas visões estruturadas e mantém YAML como formato de salvamento

#### Scenario: Arquivo com erros de política
- **WHEN** o usuário abre um arquivo sintaticamente válido mas com referência a input não declarado
- **THEN** o arquivo é aberto e o erro aparece no painel de validação apontando o nó

#### Scenario: Arquivo malformado
- **WHEN** o usuário abre um `.json` com vírgula sobrando
- **THEN** o editor recusa a abertura e mostra a mensagem de parse com a linha

### Requirement: Salvar preservando o formato
O editor SHALL salvar a política no mesmo formato em que foi criada ou aberta.
- **JSON:** salvo com indentação de 2 espaços.
- **YAML:** salvo editando o documento original. Comentários e ordem de chaves dos trechos não alterados MUST ser preservados.
- Quando o navegador suportar a File System Access API, o editor MUST gravar no mesmo arquivo aberto. Caso contrário, MUST oferecer o arquivo para download com o mesmo nome.
- Salvar com erros de `check` MUST ser permitido, mas exige confirmação explícita do usuário.

#### Scenario: Comentários preservados
- **WHEN** um YAML com comentário acima de `inputs` é aberto, uma linha de tabela é alterada e o arquivo é salvo
- **THEN** o comentário acima de `inputs` continua no arquivo salvo

#### Scenario: Salvar com erros
- **WHEN** o usuário salva uma política com erros de `check`
- **THEN** o editor pede confirmação informando a quantidade de erros antes de gravar

### Requirement: Indicador de alterações não salvas
O editor SHALL indicar quando há alterações não salvas e MUST pedir confirmação antes de descartá-las, seja ao abrir outro arquivo, criar um novo ou fechar a aba.

#### Scenario: Fechar com alterações
- **WHEN** o usuário altera uma célula e tenta abrir outro arquivo sem salvar
- **THEN** o editor pede confirmação para descartar as alterações

### Requirement: Edição de metadados e contratos
O editor SHALL oferecer formulários para:
- `metadata` (`product`, `version`, `description`), `rounding` e `on_unresolved`;
- tabelas editáveis de `inputs`, `vars` e `outputs`: nome, tipo, `required`, `min`/`max`, `values` (enum), `default` e, em outputs decimais, `scale` e `rounding`.

Campos que não se aplicam ao tipo escolhido (ex.: `scale` em output `string`) MUST ficar indisponíveis. Renomear uma variável MUST atualizar todas as referências a ela nas expressões e tabelas da política.

#### Scenario: Escala só em decimal
- **WHEN** o usuário muda o tipo de um output de `decimal` para `string`
- **THEN** os campos `scale` e `rounding` desse output ficam indisponíveis e são removidos do documento

#### Scenario: Renomear input
- **WHEN** o usuário renomeia o input `pa` para `pre_aprovado`
- **THEN** todas as ocorrências de `input.pa` nas expressões e nos inputs de tabelas passam a ser `input.pre_aprovado`

### Requirement: Edição do flow
O editor SHALL exibir o `flow` como uma lista vertical ordenada de nós, em que cada item mostra id, tipo e um resumo. O usuário MUST poder:
- adicionar nós `rule`, `decision_table` e `expression`;
- remover nós;
- duplicar nós;
- renomear o `id` (com verificação de unicidade);
- reordenar por arrastar e soltar.

#### Scenario: Reordenar nós
- **WHEN** o usuário arrasta o nó `ajuste_final` para antes de `grade_taxa`
- **THEN** a ordem do `flow` no documento muda, e o `check` reporta a dependência fora de ordem se `ajuste_final` ler `output.taxa`

### Requirement: Editor de nó rule
O editor SHALL oferecer, para nós `rule`:
- o campo `when`;
- a lista de atribuições do `then`, com alvo e expressão;
- uma seção `else` opcional, com sua lista de atribuições.

#### Scenario: Adicionar else
- **WHEN** o usuário ativa o `else` num nó `rule` e adiciona `output.taxa = 0.18`
- **THEN** o documento passa a conter `else: {output.taxa: 0.18}` nesse nó

### Requirement: Grade de decision table
O editor SHALL exibir nós `decision_table` numa grade inspirada no `jdm-editor`:
- colunas de condição (cabeçalho com a expressão de input) e colunas de resultado (cabeçalho com o alvo), visualmente distintas;
- uma linha por regra, com o número da linha;
- seletor de `hit_policy`.

O usuário MUST poder:
- adicionar, remover e reordenar colunas e linhas;
- duplicar linhas;
- editar cada célula inline;
- navegar entre células pelo teclado (setas, Tab, Enter).

Células com diagnóstico MUST ser destacadas, mostrando a mensagem ao passar o cursor. Tabelas com até 500 linhas MUST continuar responsivas: rolagem e edição sem travamento perceptível.

#### Scenario: Adicionar coluna de condição
- **WHEN** o usuário adiciona a coluna de condição `input.canal` a uma tabela com 3 linhas
- **THEN** a coluna é criada e as 3 linhas recebem `-` nessa coluna

#### Scenario: Célula com erro
- **WHEN** uma célula contém `> abc` numa coluna decimal
- **THEN** a célula fica destacada e, ao passar o cursor, mostra a mensagem de erro do `check`

#### Scenario: Linha inalcançável
- **WHEN** o `check` emite aviso de linha inalcançável para a linha 5 de uma tabela `first`
- **THEN** a linha 5 aparece com destaque de aviso

### Requirement: Editor de expressões
Todos os campos de expressão (`when`, atribuições, `set`, cabeçalhos de coluna) SHALL usar um editor de código de uma linha com:
- destaque de sintaxe CEL;
- autocomplete dos nomes declarados, com namespace e tipo;
- autocomplete das funções suportadas (`min`, `max`, `abs`, `round`).

#### Scenario: Autocomplete por namespace
- **WHEN** o usuário digita `input.` num campo de expressão
- **THEN** o editor sugere os inputs declarados, com seus tipos

### Requirement: Validação ao vivo
O editor SHALL executar o `check` do WASM a cada alteração, com debounce de no máximo 300ms. Os diagnósticos aparecem em um painel com contagem de erros e avisos, e clicar num diagnóstico MUST levar ao nó, à célula ou ao campo correspondente.

#### Scenario: Navegar até o erro
- **WHEN** o painel lista um erro com `path: "flow[2].rules[4][1]"` e o usuário clica nele
- **THEN** o editor abre o nó de índice 2 e foca a célula da linha 4, coluna 1

### Requirement: Visão do código-fonte
O editor SHALL oferecer uma visão somente leitura do documento serializado (YAML ou JSON, conforme o formato), atualizada a cada alteração, para conferência do que será salvo.

#### Scenario: Conferir antes de salvar
- **WHEN** o usuário altera uma célula e abre a visão de código-fonte
- **THEN** a visão mostra o documento já com a célula alterada
