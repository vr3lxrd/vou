## Why

A análise de UI/UX do editor (`editor/design/dashboard-v2/ANALISE.md`) mostrou que o ciclo principal de trabalho (editar uma regra, ver o resultado, saber o que quebrou) está espalhado:

- o formulário de simulação fica num painel inferior fixo de 260px, o resultado ao lado dele, o caminho percorrido na lista do Flow e a linha casada na tabela;
- a simulação não reroda quando a política muda;
- os testes só rodam por botão, numa seção separada;
- a área de edição fica ~60% vazia enquanto o painel inferior ocupa altura fixa;
- a barra superior tem 7 botões de mesmo peso, alguns repetidos.

A maquete v2 (`editor/design/dashboard-v2/stageshow/`) foi aprovada como direção. Esta change leva o redesign para o editor Angular.

## What Changes

- **Nova estrutura da tela:**
  - sidebar com a política (produto e versão), as seções (Contrato, Flow, Testes, Código, Syntax helper) e o **pipeline** do flow;
  - o editor do nó no centro;
  - um **inspector de simulação** fixo à direita.
- **BREAKING (UI):** o painel inferior fixo de Validação/Simulador deixa de existir. A simulação vai para o inspector, e os problemas viram um painel recolhível, fechado quando não há diagnósticos.
- **Barra superior enxuta:** nome do arquivo com ponto de "não salvo" e breadcrumb do nó; badges de status (problemas e testes) que abrem o painel ou a seção; **Salvar** como ação primária (⌘S). Nova, Abrir e os arquivos de testes vão para um menu de arquivo.
- **BREAKING (UI): Metadados** deixa de ser seção própria e passa a ser o topo da seção **Contrato**.
- **Pipeline:**
  - nós numerados na ordem de execução, com ícone por tipo;
  - o **resultado de cada passo** da simulação ao lado do nó (`prime`, `então`, `linha 2`, `aplicado`), no lugar da barra verde;
  - um único "+" para adicionar nó.
- **Simulação ao vivo:**
  - o inspector reroda o `decide` a cada mudança do input ou da política, no mesmo debounce do `check`;
  - o destaque do caminho se atualiza em vez de ser apagado;
  - erros de input aparecem no campo.
- **Grade de decision table:**
  - faixas de grupo SE/ENTÃO sobre as colunas;
  - ações de coluna num menu no hover;
  - linhas numeradas a partir de 1 (o `path` continua 0-based);
  - `hit_policy` como controle segmentado "Acerto: primeira / única";
  - a linha casada leva um destaque que acompanha a mudança e o badge `casou`;
  - os atalhos de teclado saem do texto fixo e vão para um popover.
- **Testes ao vivo:**
  - com um arquivo de testes aberto, `runTests` roda junto com o `check`;
  - o editor de cada nó lista os **casos de teste que passam por ele**, com esperado × obtido quando o caso falha;
  - a contagem de testes fica na barra superior.
- **Contrato:** cada input, var ou output mostra só os campos que valem para o seu tipo.
- **Editor de regra:**
  - as atribuições ficam na largura do conteúdo;
  - `else` vira uma seção recolhível;
  - os rótulos ficam em português.
- **Sistema visual e acessibilidade:**
  - um conjunto de ícones no lugar dos glifos Unicode;
  - tokens de cor e tipografia únicos, com texto mínimo de 12px;
  - status sempre com ícone e texto (nunca só cor);
  - `aria-label` em todo botão-ícone.

Fora de escopo:

- undo/redo do documento (o ⌘Z da maquete ilustra o desfazer de uma edição de célula, que continua sendo o do campo em edição);
- tema escuro;
- layout para telas menores que 1024px (a v2 precisa funcionar em 1024px; abaixo disso, só não pode quebrar);
- mudanças no motor, no WASM ou no formato da política e dos testes.

## Capabilities

### New Capabilities

- `editor-workspace`: a estrutura da tela do editor e as regras visuais comuns:
  - sidebar com seções e pipeline;
  - área do nó;
  - inspector;
  - barra superior com status e ações;
  - painel de problemas recolhível;
  - menu de arquivo;
  - tokens, ícones e acessibilidade.
- `editor-live-tests`: execução dos testes ao vivo, os casos de teste por nó (a partir do trace de cada caso) e o status de testes na barra superior.

### Modified Capabilities

- `policy-editor`:
  - Edição do flow vira pipeline numerado com o resultado de cada passo.
  - A grade de decision table ganha faixas de grupo, numeração 1-based, acerto segmentado e ações de coluna no hover.
  - A validação ao vivo passa a usar o painel recolhível e o badge de problemas.
  - O indicador de não salvo fica no nome do arquivo e no Salvar.
  - Metadados vão para Contrato, com campos por tipo.
  - O editor de regra tem `else` recolhível.
- `editor-simulator`:
  - A execução passa a ser ao vivo, no inspector.
  - O destaque do caminho é recalculado em vez de apagado.
  - A validação do input aparece no campo.
  - A execução de testes também ganha o modo ao vivo.

## Impact

- **Editor Angular** (`editor/src/app/`):
  - `app.html`, `app.scss` e `app.ts` (nova estrutura);
  - `core/app-state.ts` (simulação e testes ao vivo, painel de problemas);
  - `views/flow-view.ts` (pipeline na sidebar), `views/decision-table.ts`, `views/node-editors.ts`, `views/assign-list.ts`, `views/simulator.ts` (inspector), `views/validation-panel.ts` (painel recolhível), `views/tests-view.ts`, `views/contracts-view.ts` e `views/meta-view.ts` (fundidas);
  - `styles.scss` (tokens).
- **Dependências:** um conjunto de ícones. A recomendação é Material Symbols via `MatIconModule`, que já vem com o `@angular/material` instalado; o único acréscimo é a fonte dos ícones. Nenhuma dependência de runtime nova além dessa.
- **Motor/WASM:** sem mudança. `runTests` já devolve o trace de todos os casos (`internal/api/api.go`).
- **Testes:**
  - os e2e do Playwright que usam `tab-simulator`, `tab-validation`, `nav-meta` e os botões da barra superior precisam ser atualizados;
  - os `data-testid` dos controles que continuam existindo são mantidos.
- **OpenSpec:** os specs `policy-editor` e `editor-simulator` vêm da change `vou-policy-editor`, completa mas ainda não arquivada. É preciso arquivar `vou-policy-editor` (e `vou-editor-syntax-helper`) antes de arquivar esta change, para os deltas MODIFIED terem base.
- **Referência visual:** `editor/design/dashboard-v2/` (análise, telas da v1, maquete e filmes da v2).
