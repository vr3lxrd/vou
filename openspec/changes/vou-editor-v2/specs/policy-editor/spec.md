## MODIFIED Requirements

### Requirement: Indicador de alterações não salvas
O editor SHALL indicar alterações não salvas com um ponto junto ao nome do arquivo na barra superior, e o botão Salvar MUST estar habilitado só quando há alterações. Antes de descartar alterações, seja ao abrir outro arquivo, criar um novo ou fechar a aba, o editor MUST pedir confirmação. O estado de não salvo MUST ser indicado num único lugar da barra, sem repetir o mesmo estado em texto e em pílula.

#### Scenario: Fechar com alterações
- **WHEN** o usuário altera uma célula e tenta abrir outro arquivo sem salvar
- **THEN** o editor pede confirmação para descartar as alterações

#### Scenario: Ponto de não salvo
- **WHEN** o usuário altera uma célula
- **THEN** aparece um ponto junto a `policy.yaml` na barra superior, e o ponto some depois de salvar

### Requirement: Edição de metadados e contratos
A seção Contrato SHALL oferecer:
- no topo, os formulários de `metadata` (`product`, `version`, `description`), `rounding` e `on_unresolved`;
- abaixo, listas editáveis de `inputs`, `vars` e `outputs`, em que cada item mostra nome e tipo e, conforme o tipo, `required`, `min`/`max` (`int` e `decimal`), `values` (`enum`), `default` e, em outputs decimais, `scale` e `rounding`.

Campos que não se aplicam ao tipo escolhido (ex.: `values` num input `decimal`, `scale` num output `string`) MUST NOT ser exibidos. Ao trocar o tipo, os valores que não se aplicam MUST ser removidos do documento. Renomear uma variável MUST atualizar todas as referências a ela nas expressões e tabelas da política.

#### Scenario: Escala só em decimal
- **WHEN** o usuário muda o tipo de um output de `decimal` para `string`
- **THEN** os campos `scale` e `rounding` desse output deixam de ser exibidos e são removidos do documento

#### Scenario: Campos por tipo
- **WHEN** o input `score` é `decimal`
- **THEN** a linha de `score` mostra `min`, `max` e `default`, e não mostra `values`

#### Scenario: Renomear input
- **WHEN** o usuário renomeia o input `pa` para `pre_aprovado`
- **THEN** todas as ocorrências de `input.pa` nas expressões e nos inputs de tabelas passam a ser `input.pre_aprovado`

### Requirement: Edição do flow
O editor SHALL exibir o `flow` na sidebar como um **pipeline**: uma lista vertical na ordem de execução, em que cada nó mostra o número da posição (1-based), um ícone do tipo (`rule`, `decision_table`, `expression`) e o `id`. Depois de uma simulação, cada nó executado MUST mostrar à direita o resultado do passo, em texto:
- o ramo executado em `rule` (`então` / `senão`);
- a linha casada (1-based) ou "nenhuma linha" em `decision_table`;
- `aplicado` em `expression`;
- e o valor atribuído, quando couber em uma linha (ex.: `prime`).

Nós `skipped` MUST aparecer esmaecidos e com o texto "pulado". Nós com diagnósticos MUST mostrar a contagem de erros ou avisos com ícone. O usuário MUST poder:
- adicionar nós `rule`, `decision_table` e `expression` por um único botão "+", que abre a escolha do tipo;
- remover e duplicar nós pelas ações do item (visíveis no hover e no foco do teclado);
- renomear o `id` no título do editor do nó (com verificação de unicidade);
- reordenar por arrastar e soltar e pelo teclado.

#### Scenario: Reordenar nós
- **WHEN** o usuário arrasta o nó `ajuste_final` para antes de `grade_taxa`
- **THEN** a ordem do `flow` no documento muda, a numeração do pipeline é recalculada e o `check` reporta a dependência fora de ordem se `ajuste_final` ler `output.taxa`

#### Scenario: Resultado do passo
- **WHEN** a simulação de `credito-pessoal` com `score 0.9` e `canal loja` casa a linha 2 de `grade_taxa`
- **THEN** o passo 3 do pipeline (`grade_taxa`) mostra "linha 2", e o passo 1 (`segmento`) mostra "prime"

#### Scenario: Adicionar nó
- **WHEN** o usuário clica no "+" do pipeline e escolhe "Tabela de decisão"
- **THEN** um nó `decision_table` é inserido depois do nó selecionado e fica selecionado

### Requirement: Editor de nó rule
O editor SHALL oferecer, para nós `rule`:
- o campo "Quando" (`when`);
- a lista de atribuições "Então" (`then`), em que cada atribuição mostra alvo e expressão na largura do conteúdo;
- uma seção "Senão" (`else`) opcional, recolhível, com sua lista de atribuições.

#### Scenario: Adicionar else
- **WHEN** o usuário ativa o "Senão" num nó `rule` e adiciona `output.taxa = 0.18`
- **THEN** o documento passa a conter `else: {output.taxa: 0.18}` nesse nó

### Requirement: Grade de decision table
O editor SHALL exibir nós `decision_table` numa grade inspirada no `jdm-editor`, com:
- uma faixa de grupo "SE" sobre as colunas de condição e uma faixa "ENTÃO" sobre as colunas de resultado, em cores distintas;
- o cabeçalho de cada coluna com a expressão de input (condição) ou o alvo (resultado), editável no mesmo estilo de controle nos dois tipos;
- uma linha por regra, com o número da linha a partir de 1 (o `path` dos diagnósticos continua 0-based e aparece no tooltip);
- o `hit_policy` num controle segmentado "Acerto: primeira / única".

As ações de coluna (mover, remover) MUST ficar num menu que aparece no hover ou no foco do cabeçalho, e MUST NOT ficar sempre visíveis. Os atalhos de teclado MUST estar documentados num popover acessível pela barra da grade, e não como texto fixo. O usuário MUST poder:
- adicionar, remover e reordenar colunas e linhas;
- duplicar linhas;
- editar cada célula inline;
- navegar entre células pelo teclado (setas, Tab, Enter).

Células com diagnóstico MUST ser destacadas, mostrando a mensagem ao passar o cursor. Tabelas com até 500 linhas MUST continuar responsivas: rolagem e edição sem travamento perceptível.

#### Scenario: Adicionar coluna de condição
- **WHEN** o usuário adiciona a coluna de condição `input.canal` a uma tabela com 3 linhas
- **THEN** a coluna é criada sob a faixa "SE", e as 3 linhas recebem `-` nessa coluna

#### Scenario: Célula com erro
- **WHEN** uma célula contém `> abc` numa coluna decimal
- **THEN** a célula fica destacada e, ao passar o cursor, mostra a mensagem de erro do `check`

#### Scenario: Linha inalcançável
- **WHEN** o `check` emite aviso de linha inalcançável para a regra de índice 4 de uma tabela `first`
- **THEN** a linha numerada 5 aparece com destaque de aviso

#### Scenario: Acerto segmentado
- **WHEN** o usuário escolhe "única" no controle de acerto
- **THEN** o documento passa a ter `hit_policy: unique` nesse nó

### Requirement: Validação ao vivo
O editor SHALL executar o `check` do WASM a cada alteração, com debounce de no máximo 300ms. O resultado aparece no badge de problemas da barra superior (contagem de erros e avisos). A lista de diagnósticos fica no painel de problemas recolhível, e clicar num diagnóstico MUST levar ao nó, à célula ou ao campo correspondente. Além disso, cada nó com diagnósticos MUST mostrar a contagem no pipeline, e o editor do nó MUST mostrar as mensagens junto aos campos.

#### Scenario: Navegar até o erro
- **WHEN** o painel de problemas lista um erro com `path: "flow[2].rules[4][1]"` e o usuário clica nele
- **THEN** o editor abre o nó de índice 2 e foca a célula da linha numerada 5, coluna 1
