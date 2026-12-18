## 1. Fundação visual (sem mudar o layout)

- [x] 1.1 Adicionar o pacote `material-symbols` e incluir a fonte *Material Symbols Outlined* em `styles` do `angular.json`, servida localmente; criar um componente `vou-icon` (wrapper de `MatIcon`) com tamanho e peso padrão
- [x] 1.2 Definir em `styles.scss` os tokens da v2 (superfícies, linhas, três tons de texto, acento `#1a5fb4` e `-soft`, status com `-soft`, `--vou-if`, `--vou-then`, `--vou-mono`) e mapear os tokens antigos (`--vou-border`, `--vou-muted` etc.) para os novos
- [x] 1.3 Criar os componentes base `vou-button` (primary, secondary, ghost; small, medium; ícone opcional), `vou-segmented` (`role="radiogroup"`, teclado ←/→) e `vou-badge` (neutro, acento, sucesso, erro, aviso; ícone opcional)
- [x] 1.4 Trocar os glifos Unicode (`⠿ ⎘ ✕ ◀ ▶ ⋯ ● ▲`) por `vou-icon` em flow, grade, listas e painéis, com `aria-label` em todo botão-ícone
- [x] 1.5 Elevar o texto de interface para no mínimo 12px (tipos de nó, resumos, rótulos de coluna, localização de diagnósticos) e conferir os e2e

## 2. Simulação ao vivo (ainda no painel inferior)

- [x] 2.1 Mover para `AppState` o input do simulador (`simInput`), o resultado (`simResult`) e o estado (`simRunning`); o componente `Simulator` passa a só ler e escrever esses signals
- [x] 2.2 Implementar a cadeia `check` → `decide` em `AppState`, com `simSeq`, descarte de respostas antigas, bloqueio quando há erro de `check` e quando falta input obrigatório
- [x] 2.3 Derivar `highlight` de `simResult` (vazio com erros de `check`) e remover o apagamento do destaque a cada edição e o aviso "política alterada desde esta simulação"
- [x] 2.4 Mostrar as violações de input (`violations[].field`) no campo correspondente e, com input incompleto, a lista de campos que faltam em vez do erro 400
- [x] 2.5 Teste unitário da cadeia (descarte por `seq`, bloqueio por erro) e e2e: mudar `canal` de `app` para `loja` atualiza `taxa` sem clicar em Simular

## 3. Nova estrutura da tela

- [x] 3.1 Reescrever `app.html`/`app.scss` como grid barra / (sidebar | conteúdo | inspector), com os signals `inspectorOpen` (persistido em `localStorage`) e `problemsOpen` em `AppState`; remover `bottomTab`
- [x] 3.2 Criar `PipelineView` a partir de `flow-view.ts`: itens numerados com ícone do tipo, `id`, contagem de diagnósticos, ações de duplicar e remover no hover e no foco, drag do CDK e Alt+↑/↓, e o "+" com `MatMenu` dos três tipos
- [x] 3.3 Mostrar o resultado de cada passo no pipeline (então/senão, `linha N` 1-based, "nenhuma linha", valor curto ou "aplicado", "pulado" esmaecido), a partir de `highlight`
- [x] 3.4 Criar `NodeView` para a área de conteúdo: cabeçalho com ícone do tipo, `id` como título editável (com a validação de unicidade atual) e o subtítulo "Tabela de decisão · N linhas"
- [x] 3.5 Transformar `Simulator` no inspector à direita: formulário vertical (nome e tipo em cada campo; enum com até 4 valores como `vou-segmented`), resultado com a saída principal em destaque, os demais outputs em lista, o trace numa seção recolhível, "Salvar como caso de teste" e "Simular agora" (`data-testid="simulate"`)
- [x] 3.6 Criar o painel de problemas recolhível (altura do conteúdo até 40vh, redimensionável) e o `problems-badge` na barra ("Sem problemas" em verde, ou contagem de erros e avisos), com ⌘J/Ctrl+J; reaproveitar `ValidationPanel` como conteúdo
- [x] 3.7 Montar a barra superior: nome do arquivo com ponto de não salvo, breadcrumb do nó, badges e Salvar primário (habilitado só com alterações); o `MatMenu` de arquivo com nova, abrir, abrir testes, novo arquivo de testes e salvar testes (`menu-*` testids); atalhos ⌘S, ⌘O e ⌘N
- [x] 3.8 Remover as ações duplicadas: botões de testes da barra e da seção Testes, e "Syntax helper" da barra (fica na sidebar e como link `btn-syntax` na tela inicial)
- [x] 3.9 Atualizar os e2e (`scenarios.spec.ts`, `syntax.spec.ts`, `helpers.ts`) para a nova navegação (sem `tab-simulator`/`tab-validation`, com `menu-open-tests`) e adicionar um e2e de 1024px sem rolagem horizontal da página

## 4. Grade de decision table

- [x] 4.1 Substituir os rótulos SE/ENTÃO por coluna por faixas de grupo sobre as colunas de condição e de resultado, nas cores `--vou-if` e `--vou-then`
- [x] 4.2 Unificar o controle do cabeçalho: o alvo de resultado deixa de ser `<select>` nativo e passa a usar o mesmo estilo de campo da condição (com autocomplete dos alvos)
- [x] 4.3 Mover mover-esquerda, mover-direita e remover coluna para um menu que aparece no hover e no foco do cabeçalho, mantendo os `data-testid` `col-left-*`, `col-right-*` e `col-remove-*`
- [x] 4.4 Numerar as linhas a partir de 1 na apresentação, com o `path` 0-based no tooltip; `row-*` e `cell-*` continuam 0-based
- [x] 4.5 Trocar o `<select>` de `hit_policy` por `vou-segmented` "Acerto: primeira / única" (`data-testid="hit-policy"`, `data-value`)
- [x] 4.6 Fazer a linha casada usar uma faixa que acompanha a troca de linha (transição curta, sem animação com `prefers-reduced-motion`) e o badge "casou" na própria linha; remover o selo distante da barra
- [x] 4.7 Trocar o texto fixo de atalhos por um botão de teclado com popover
- [x] 4.8 Rodar o e2e de 500 linhas e conferir que rolagem e edição continuam nos tempos atuais (≈ 30 ms / ≈ 90 ms)

## 5. Testes ao vivo

- [x] 5.1 Acrescentar `runTests` à cadeia em `AppState` (depois do `decide`, só sem erros de `check` e com arquivo de testes), com `testsSeq` e `testsResult`; rodar também quando só o arquivo de testes muda
- [x] 5.2 Criar o `tests-badge` na barra (`N/M testes`: sucesso, erro, neutro enquanto roda e "bloqueado" com erros), que abre a seção Testes com o primeiro reprovado selecionado
- [x] 5.3 Implementar o `computed` `casesByNode` a partir de `cases[].trace` (outcome diferente de `skipped`, linha casada 1-based, chaves divergentes dos reprovados)
- [x] 5.4 Adicionar ao `NodeView` a lista "Casos de teste que passam por este nó" (ícone e texto de status, linha casada, "esperado X · obtido Y"), com clique que abre o caso e estado vazio com "Salvar simulação como caso"
- [x] 5.5 Na seção Testes, trocar o resumo para "N de M passam" com ícone e manter "Rodar testes" como execução forçada
- [x] 5.6 Testes unitários de `casesByNode` e e2e: editar a célula da linha 2 de `grade_taxa` para `0.095` muda o badge para `5/6 testes` e marca "prime na loja" como reprovado no nó

## 6. Contrato, regra e acabamento

- [x] 6.1 Fundir `MetaView` no topo de `ContractsView` e remover a seção Metadados (`nav-meta`); atualizar os e2e
- [x] 6.2 Mostrar em cada input, var e output só os campos do seu tipo (`values` só em enum, `min`/`max` em int e decimal, `scale` e `rounding` só em output decimal), removendo os valores que deixam de valer quando o tipo muda
- [x] 6.3 Editor de regra: rótulos "Quando", "Então" e "Senão" (com a chave como dica), atribuições na largura do conteúdo, "Senão" recolhível
- [x] 6.4 Revisar os rótulos da interface para português (tipos de nó, "Acerto", status de testes) e manter as chaves do documento só como dica
- [x] 6.5 Revisão de acessibilidade: foco visível em todos os controles, navegação por teclado no pipeline, no inspector e nos menus; status sempre com texto ou ícone além da cor
- [x] 6.6 Comparar a tela final com a maquete (`editor/design/dashboard-v2/img/v2/`) em 1440px e 1024px, registrar as diferenças intencionais em `editor/design/dashboard-v2/ANALISE.md` e atualizar o `editor/README.md` (navegação, simulação e testes ao vivo)
