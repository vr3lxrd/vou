## Context

O editor (`editor/`) é uma SPA Angular 20 com standalone components e signals. Toda validação, simulação e teste roda no WASM do vou, dentro de um Web Worker (`core/vou-engine.ts`), e o documento é um `yaml.Document` em `DocStore`. A tela atual (`app.html`) é um grid fixo: nav de 150px, conteúdo e um painel inferior de 260px com as abas Validação/Simulador. O estado global fica em `core/app-state.ts` (`section`, `selectedNode`, `bottomTab`, `diagnostics`, `highlight`).

A análise (`editor/design/dashboard-v2/ANALISE.md`) e a maquete aprovada (`editor/design/dashboard-v2/stageshow/`) definem a direção visual. A maquete é React e serve só de referência: nada dela é reaproveitado como código.

Restrições:
- não mudar o motor, o WASM nem o formato dos arquivos;
- manter o desempenho da grade com 500 linhas (rolagem ≈ 30 ms e edição ≈ 90 ms nos e2e);
- o app roda offline depois de carregado, sem CDN.

## Goals / Non-Goals

**Goals:**
- Nova estrutura: sidebar com pipeline, conteúdo, inspector e painel de problemas recolhível.
- Simulação e testes ao vivo, com descarte de resultados desatualizados.
- Trace mostrado onde a decisão acontece: no pipeline, na grade e no editor de regra.
- Um sistema visual (tokens, ícones, tamanhos mínimos) e acessibilidade básica.
- Migração incremental, em que cada passo deixa o app utilizável e os e2e verdes.

**Non-Goals:**
- undo/redo do documento, tema escuro e layout mobile (< 1024px);
- trocar o CodeMirror, o `DocStore` ou o Worker;
- redesenhar a seção Syntax helper (ela só muda de lugar na navegação).

## Decisions

### 1. Layout em CSS grid no `App`, com estado de UI em `AppState`

`app.html` passa a ser um grid `auto 1fr` (barra / corpo), e o corpo um grid `sidebar | conteúdo | inspector` (`232px minmax(0,1fr) 300px`). O inspector colapsa para `0`. O painel de problemas sobrepõe a base do conteúdo, numa linha extra do grid, com altura `auto` até `40vh` e um handle de redimensionar.

Novos signals em `AppState`:
- `inspectorOpen` (persistido em `localStorage`);
- `problemsOpen`.

Saem `bottomTab` e `section === 'meta'`.

*Alternativa:* `MatSidenav` para sidebar e inspector. Foi descartada porque o comportamento de overlay e a animação não ajudam num editor desktop e acrescentam CSS do Material para sobrescrever.

### 2. `FlowView` se divide em `PipelineView` (sidebar) e `NodeView` (conteúdo)

A seleção já mora em `AppState.selectedNode`, então os dois componentes conversam por ela.

`PipelineView` herda de `flow-view.ts`:
- a lista, com drag (CDK `DragDropModule`) e reordenação por teclado (Alt+↑/↓, como na grade);
- duplicar/remover;
- o "+" com `MatMenu` dos três tipos.

O renomear vai para o título editável do `NodeView`. O resumo textual do nó (`summary()`) vira o tooltip do item.

O texto do resultado de cada passo é um `computed` sobre `AppState.highlight()` (`traceOutcome` já existe), formatado assim:
- `rule`: then → "então", else → "senão";
- `decision_table`: `linha ${row + 1}`, ou "nenhuma linha";
- `expression`: o valor atribuído, quando é um só e tem até 12 caracteres, senão "aplicado";
- `skipped`: "pulado".

### 3. Simulação ao vivo: o input sai do componente e vai para `AppState`

Hoje o formulário e o resultado vivem em `Simulator`. Para rerodar a cada edição da política, que pode acontecer com o inspector recolhido, passam para `AppState`:
- `simInput` (`FormValues`);
- `simResult`;
- `simRunning`.

O ciclo de execução:
1. Um `effect` observa `policy.text()`, `simInput()` e o fim do `check`.
2. Quando o `check` termina sem erros e os obrigatórios estão preenchidos, chama `decide` com um `simSeq` incrementado.
3. Respostas com `seq` antigo são descartadas, no mesmo padrão do `checkSeq` atual.

`highlight` passa a ser derivado de `simResult` (e vazio quando há erros), e não mais apagado em qualquer edição.

*Ordem no Worker:* o Go/WASM é single-thread, então as chamadas são serializadas. A cadeia é `check` → (sem erros) `decide` → `runTests`, para que a simulação nunca rode contra uma política inválida e o `check`, que alimenta o badge, chegue primeiro.

*Alternativa:* rodar `decide` em paralelo com o `check` e ignorar o resultado se o `check` falhar. Foi descartada porque gasta tempo do Worker à toa e duplica o tratamento de erro.

### 4. Testes ao vivo e índice por nó

`AppState` ganha `testsResult` (`TestsResult`), atualizado depois do `decide` na mesma cadeia, com `testsSeq`, sempre que existe arquivo de testes e o `check` não tem erros. Também roda quando só o arquivo de testes muda.

Um `computed` `casesByNode` monta um `Map<nodeId, {case, passed, row?, diffs}[]>` a partir de `cases[].trace`. A estrutura dispensa mudança no WASM: `internal/api/api.go` já preenche `Trace` em todos os casos. Os `diffs` comparam `expected.output` e `got.output` como texto exato, com a mesma igualdade numérica que `policy-tests` usa (`0.1200 == 0.12`). Para não reimplementar a regra, o `diffs` só lista as chaves de casos com `passed: false` e mostra os dois valores.

O botão "Rodar testes" da seção Testes continua existindo: força a execução e ignora o debounce.

### 5. Barra superior e menu de arquivo com `MatMenu`

- Nova, Abrir, Abrir testes, Novo arquivo de testes e Salvar testes vão para um `MatMenu` ancorado no nome do arquivo.
- Atalhos ⌘S, ⌘O, ⌘N e ⌘J via `@HostListener('document:keydown')` no `App`, ignorados quando o foco está num CodeMirror que já trata a tecla.
- Os badges de problemas e de testes são botões (`<button>`) com ícone e texto.

### 6. Ícones: Material Symbols, servidos localmente

O app já usa `@angular/material`, cujo `MatIcon` funciona com ligaduras de fonte. A fonte *Material Symbols Outlined* (pacote npm `material-symbols`, só arquivos de fonte e CSS) é incluída em `styles` do `angular.json`, sem CDN, para manter o app offline.

Os glifos Unicode atuais (`⠿ ⎘ ✕ ◀ ▶ ⋯ ● ▲ ▶`) são trocados um a um. O peso e o tamanho (`opsz 20`, `wght 400`) são definidos em um único lugar.

*Alternativa:* `lucide-angular`, usado na maquete. Foi descartada para não trazer um segundo sistema ao lado do Material, já presente.

### 7. Tokens em `styles.scss`; Material só para overlays

`:root` ganha os tokens da maquete:
- superfícies (`--vou-canvas`, `--vou-surface`, `--vou-line`, `--vou-line-faint`);
- texto (`--vou-text-strong`, `--vou-text`, `--vou-text-faint`);
- acento `#1a5fb4` e a versão `-soft`;
- status (os vermelho, âmbar e verde atuais, cada um com `-soft`);
- `--vou-if` e `--vou-then` para as faixas da grade;
- `--vou-mono`.

`.btn` vira um componente de botão com as variantes primary, secondary e ghost e os tamanhos small e medium. O controle segmentado é um componente próprio (`vou-segmented`), usado no acerto e nos enums do inspector, com `role="radiogroup"`. O Material fica para menus, diálogos e snackbar, que já estão em uso.

*Alternativa:* adotar Material 3 em todos os controles. Foi descartada porque a densidade e o visual dos campos do M3 ficam pesados para uma grade de células, e o ganho não compensa a reescrita.

### 8. Numeração 1-based só na apresentação

A grade mostra `r + 1`. Os `data-testid` (`row-${r}`, `cell-${r}-${c}`), os `path`s e a navegação por diagnóstico continuam 0-based. O tooltip do número mostra o `path`. Os textos de trace ("linha 2") usam `row + 1`.

### 9. Metadados dentro de Contrato

`MetaView` vira um bloco no topo de `ContractsView`. O `data-testid` `nav-meta` sai. Os e2e que o usam (3 em `scenarios.spec.ts`) passam a navegar para `nav-contracts`.

### 10. Compatibilidade dos testes e2e

Os `data-testid` que continuam existindo são mantidos: `simulate`, `sim-in-*`, `sim-status`, `sim-trace`, `node-*`, `cell-*`, `hit-policy`, `diag-*`, `btn-save`.

Saem:
- `tab-simulator`: o inspector está sempre visível;
- `tab-validation`: substituído por `problems-badge`;
- `btn-open-tests` e `btn-save-tests` da barra: passam a `menu-open-tests` e `menu-save-tests`, dentro do menu de arquivo;
- `nav-meta`.

O botão `simulate` continua no inspector como "Simular agora", útil com o inspector recolhido ou para forçar a execução. `btn-syntax` passa para o link da tela inicial. `hit-policy` passa para o controle segmentado. Os testes leem `data-value` em vez do valor de um `<select>`.

## Risks / Trade-offs

- **[Carga no Worker a cada tecla]** Com política e testes grandes, a cadeia `check` → `decide` → `runTests` pode passar de 300 ms. → Mitigação: o debounce reinicia a cadeia, e resultados antigos são descartados por `seq`. O `runTests` só roda se o `decide` terminou e nenhuma edição chegou nesse meio-tempo. O e2e de 500 linhas ganha a medição de `runTests`, com teto de 1 s.
- **[Simulação ao vivo esconde que a política mudou]** Sem o aviso "política alterada", a pessoa pode não perceber que o número mudou. → Mitigação: os valores que mudam no inspector e no pipeline ganham uma animação curta de troca (respeitando `prefers-reduced-motion`).
- **[Menos espaço horizontal]** Sidebar e inspector somam 532px. Em 1024px, a grade fica com ~490px. → Mitigação: o inspector colapsável é lembrado entre sessões, e a grade mantém o scroll horizontal interno.
- **[Quebra dos e2e]** Muitos testes usam a navegação atual. → Mitigação: a migração por etapas (abaixo) atualiza os e2e em cada etapa, e a decisão 10 mantém os `data-testid` estáveis.
- **[Deltas sobre specs não arquivados]** `policy-editor` e `editor-simulator` ainda estão na change `vou-policy-editor`. → Mitigação: arquivar `vou-policy-editor` e `vou-editor-syntax-helper` antes de arquivar esta change.

## Migration Plan

Etapas independentes, cada uma com os e2e verdes:

1. Tokens, ícones e componentes base (botão, segmentado, badge), sem mudar o layout.
2. Estado de simulação em `AppState` e simulação ao vivo, ainda no painel inferior.
3. Nova estrutura: sidebar com pipeline, inspector à direita, painel de problemas recolhível, barra superior e menu de arquivo.
4. Grade: faixas de grupo, 1-based, acerto segmentado, ações de coluna no hover, popover de atalhos.
5. Testes ao vivo, badge de testes e casos por nó.
6. Contrato com metadados e campos por tipo, editor de regra, rótulos em PT, revisão de acessibilidade.

Rollback: cada etapa é um conjunto de commits na branch `feat/editor-v2`. Como não há mudança de formato nem de motor, voltar é reverter os commits.

## Open Questions

- O rótulo "Syntax helper" deve virar "Referência CEL", seguindo a regra de rótulos em PT? O spec `editor-syntax-helper` cita o nome "Syntax helper", então a troca exige um delta nesse spec. Proposta: manter nesta change e decidir à parte.
- Qual o limite de valores de enum para usar o controle segmentado no inspector? Proposta: até 4.
- O inspector deve ficar visível na seção Código? Proposta: sim, recolhido por padrão nessa seção.
