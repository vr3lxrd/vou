# Editor vou: análise de UI/UX do dashboard e proposta v2

**Escopo:** a tela principal do editor depois que uma política é aberta (seção Flow, painel inferior de Validação/Simulador), com passagem por Contratos e Testes. Base: `examples/credito-pessoal-yaml`, capturas a 1440×900 e 1024×700.
**A v1 não foi alterada.** A v2 é uma maquete animada (stageshow, React) em `stageshow/`, fora do app Angular.

| v1 (atual) | v2 (proposta) |
|---|---|
| ![v1](img/v1/03-simulador.png) | ![v2](img/v2/02-poster-teste-quebrado.png) |

---

## 1. Diagnóstico da v1

### 1.1 Layout e uso do espaço

| # | Problema | Evidência | Impacto |
|---|---|---|---|
| L1 | **Espaço invertido.** A área de edição usa ~40% da altura útil e o resto fica vazio; o painel inferior tem altura fixa de 260px mesmo quando só mostra "Nenhum problema encontrado." | `app.scss`: `grid-template-rows: minmax(0,1fr) 260px`; `img/v1/01-flow-tabela.png` | A tabela de 500 linhas ganha só ~420px de viewport (`MAX_VP_H`), e o espaço vazio fica abaixo dela |
| L2 | **Três colunas de navegação antes do conteúdo:** nav de seções (150px, 6 itens e o resto vazio), lista do Flow (290px em card) e o editor do nó em outro card | `app.html`, `flow-view.ts` | O conteúdo começa em x≈470px; a nav ocupa uma coluna inteira só para 6 links |
| L3 | **Cards dentro do canvas cinza** (lista e editor), cada um com borda, raio e padding próprios | `flow-view.ts` `.list`, `.editor` | Hierarquia feita só de caixas iguais, e o olho não sabe para onde ir |
| L4 | **Painel inferior sem controle:** não redimensiona nem recolhe, e o trace do simulador sai da dobra | `img/v1/03-simulador.png` (trace cortado em 900px) | O resultado da simulação, que é o que importa, fica fora da tela |
| L5 | **Em 1024px**, a dica de teclado quebra a linha, a tabela ganha scroll horizontal e o botão Simular vai para baixo da dobra | `img/v1/07-1024px.png` | Notebook de 13" vira experiência degradada |

### 1.2 Hierarquia e barra superior

| # | Problema | Evidência |
|---|---|---|
| H1 | **7 botões de mesmo peso** no topo (Nova, Abrir…, Salvar, Abrir testes…, Salvar testes, Syntax helper), todos com borda cinza; Salvar não muda quando há alterações | `app.html` |
| H2 | **Ações duplicadas:** "Abrir testes…/Salvar testes" estão no topo e de novo na seção Testes; "Syntax helper" está no topo e na nav | `app.html`, `tests-view.ts` |
| H3 | **Estado de "não salvo" dito duas vezes** (o "•" no nome e a pílula "alterações não salvas"), enquanto o botão Salvar segue igual | `img/v1/04-erro.png` |
| H4 | **Contadores zerados em vermelho/âmbar:** a aba Validação mostra pílulas "0" vermelha e "0" laranja quando está tudo certo | `img/v1/01-flow-tabela.png` |
| H5 | **Status do arquivo de testes invisível fora da seção Testes:** não dá para saber se os testes passam enquanto se edita o Flow | — |

### 1.3 Flow (lista de nós)

| # | Problema |
|---|---|
| F1 | A ordem é a ordem de execução, mas **nada indica sequência**: sem numeração, sem conector |
| F2 | **Trace pouco informativo:** depois de simular, cada nó executado ganha a mesma barra verde de 3px. Com quase todos executados, a lista inteira fica verde e o *resultado* de cada passo (ramo, linha, valor) só aparece no painel de baixo |
| F3 | **Ícones improvisados:** `⠿`, `⎘` (duplicar renderiza como um glifo minúsculo e ambíguo), `✕`; ações só aparecem no hover |
| F4 | Tipo do nó em chip de 10px pastel (`expr`/`regra`/`tabela`), resumo em 11px: texto pequeno demais para leitura contínua |
| F5 | Adicionar nó são 3 botões permanentes no rodapé da lista ("+ regra", "+ tabela", "+ expressão") |

### 1.4 Editor de decision table

| # | Problema |
|---|---|
| T1 | **"SE"/"ENTÃO" repetidos em cada coluna** em 10px, ao lado de três botões-glifo ◀ ▶ ✕ sempre visíveis: ruído em todo cabeçalho |
| T2 | **Controles misturados no cabeçalho:** a condição é um CodeMirror e o resultado é um `<select>` nativo; mesma linha, duas linguagens visuais |
| T3 | A **dica de teclado** ("setas/Tab/Enter navegam · Alt+↑/↓ … botão direito: menu") é texto permanente na barra e quebra linha em telas menores |
| T4 | **hit_policy** aparece com o nome técnico e num `<select>` para só duas opções |
| T5 | Linhas numeradas a partir de **0** (bom para o `path`, estranho para quem lê regra de negócio) |
| T6 | O menu da linha (`⋯`) e o clique direito são pouco descobríveis; não há affordance de drag |
| T7 | A linha casada tem fundo verde e o selo "▶ linha 0 casou" fica longe, na barra |

### 1.5 Editor de regra, contratos, simulador, testes

| # | Problema |
|---|---|
| R1 | Atribuições "ENTÃO": `<select>` + "=" + input de 900px para um valor como `0.12`. Os campos esticam muito além do conteúdo |
| R2 | "SENÃO (else)" é um checkbox nativo; os rótulos misturam PT e EN ("QUANDO (when)") |
| C1 | **Contratos:** todos os campos para todos os tipos. `values (enum)` com placeholder "a, b, c" aparece em inputs `decimal`; `min/max` em `enum`. A tabela tem 8 colunas, a maioria vazia |
| S1 | **Simulador desconectado do contexto:** o formulário fica embaixo à esquerda, o resultado embaixo à direita, o caminho na lista do Flow e a linha na tabela. São quatro lugares para entender uma execução |
| S2 | A simulação não reroda: depois de editar, aparece "(política alterada desde esta simulação)" e é preciso clicar de novo |
| S3 | Clicar "Simular" com o formulário vazio mostra 400 + quatro "campo obrigatório ausente" em vermelho, em vez de validação inline nos campos |
| X1 | **Testes** só rodam por botão, numa seção separada; o vínculo "este nó é coberto por estes casos" não existe |

### 1.6 Sistema visual e acessibilidade

- **Angular Material é importado (tema azure, densidade -2) mas quase não é usado.** Botões, selects e checkboxes são nativos ou CSS próprio, e o resultado não segue nenhum dos dois sistemas.
- **Sem conjunto de ícones.** São glifos Unicode (`⠿ ⎘ ✕ ◀ ▶ ⋯ ● ▲`), com peso e alinhamento diferentes entre si.
- **Texto de 10 a 11px** em tipos de nó, resumo, rótulos de coluna e localização de diagnósticos.
- **Status só por cor:** a barra verde do trace e o fundo da linha casada.
- Botões-glifo têm só `title`, sem `aria-label`.
- **Idioma misturado:** "Syntax helper", "passed/failed", "hit_policy", "Flow", "expr".

---

## 2. Proposta v2

![v2 abertura](img/v2/01-abertura.png)

### 2.1 Princípios

1. **Uma tela, um ciclo:** editar → ver o resultado → ver o que quebrou, sem trocar de seção nem abrir painel.
2. **Dizer cada coisa uma vez**, no lugar onde ela é causada.
3. **Espaço para o conteúdo:** nada de altura fixa para painel vazio.
4. **Um sistema:** uma família neutra, um acento (o azul `#1a5fb4` da v1), cor de status só para status, monoespaçada só para identificadores e valores, um conjunto de ícones.

### 2.2 Mudanças

| Área | v1 | v2 | Resolve |
|---|---|---|---|
| **Estrutura** | Nav + lista em card + editor em card + painel inferior 260px | Sidebar (política, seções, pipeline) · editor do nó · inspector de simulação à direita | L1 L2 L3 L4 |
| **Barra superior** | 7 botões iguais | Nome do arquivo + ponto de "não salvo" + breadcrumb do nó; à direita: `Sem problemas`, `6/6 testes` (status clicáveis), **Salvar** primário. Nova/Abrir vão para um menu de arquivo (⌘O, ⌘N) | H1 H2 H3 H5 |
| **Problemas** | Aba fixa com pílulas "0" vermelhas | Badge verde "Sem problemas" quando zera; com erros vira `2 erros` vermelho e abre um painel recolhível (ou ⌘J) | H4 L1 |
| **Flow** | Lista com chips de tipo | **Pipeline numerado** com conector vertical, ícone por tipo (função, ramo, tabela) e o **resultado do passo à direita** (`prime`, `então`, `linha 1`, `aplicado`). Um único "+" abre o menu de tipos | F1 F2 F4 F5 |
| **Cabeçalho do nó** | `id` em input pequeno + título | Ícone do tipo, `id` como título editável, "Tabela de decisão · 3 linhas" | — |
| **hit_policy** | `<select>` "first/unique" | Segmentado **Acerto: primeira / única** (com o valor YAML no tooltip) | T4 |
| **Tabela** | SE/ENTÃO por coluna + ◀▶✕ fixos | **Faixas de grupo** SE / ENTÃO sobre as colunas; ações de coluna num menu no hover; numeração **1-based** (o `path` 0-based continua no tooltip e no painel de problemas) | T1 T5 |
| **Linha casada** | Fundo verde + selo distante | Faixa verde que **desliza** até a linha que casou + badge `casou` na própria linha | T7 F2 |
| **Atalhos** | Texto permanente | Um ícone ⌨ com popover de atalhos e um item "Atalhos" na paleta | T3 |
| **Simulação** | Formulário embaixo, botão Simular, "política alterada" | **Inspector à direita, ao vivo:** reroda (debounce de 300ms, igual ao `check`) a cada mudança de input *ou* da política; enum vira segmentado; resultado com a saída principal em destaque e as demais em lista | S1 S2 |
| **Validação de input** | 400 + lista vermelha no resultado | Erro inline no campo (o motor já devolve `violations[].field`) | S3 |
| **Testes** | Seção separada, roda por botão | Rodam ao vivo junto com o `check`; **"Casos de teste que passam por este nó"** sob o editor (do trace de cada caso), com esperado × obtido quando falha | X1 H5 |
| **Contratos** | Todas as colunas para todos os tipos | Campos por tipo (enum mostra valores; decimal mostra min/max/scale); linha expande para o detalhe | C1 |
| **Regra** | select + input de 900px | Atribuição como "chip" `output.taxa = 0.12` com largura do conteúdo; SENÃO como seção recolhível | R1 R2 |
| **Sistema** | Nativos + Material sem uso + glifos | Assumir **um** sistema (Material 3 do próprio Angular, ou CSS próprio com tokens) e um conjunto de ícones (Material Symbols combina com o Angular Material já instalado); texto mínimo de 12px; `aria-label` em todo botão-ícone; status com ícone + texto, nunca só cor; rótulos todos em PT | 1.6 |

### 2.3 O que a animação mostra (13s, em loop)

![loop](img/v2/04-loop-contact-sheet.png)

1. **canal: app → loja** no inspector. A faixa verde desliza da linha 1 para a 2, o passo 3 do pipeline rola de `linha 1` para `linha 2` e a `output.taxa` rola de 0.0900 para 0.1000.
2. **Edição na célula** (duplo clique, 0.10 → 0.095, Enter). A taxa rola para 0.0950, o caso **"prime na loja" fica vermelho no lugar** (*esperado 0.10 · obtido 0.095*), o toolbar vai para `5/6 testes` e o arquivo ganha o ponto de "não salvo".
3. **⌘Z** volta o valor; o teste passa de novo e o ponto some.
4. **canal → app**, e o loop recomeça do mesmo quadro.

O poster (quadro estático, miniatura e movimento reduzido) é o passo 2: o teste quebrado ao lado da causa. A versão compacta (358px) mostra a mesma história com tabela, canal, resultado e o caso de teste:

![compacto](img/v2/03-compacto.png)

---

## 3. Roteiro sugerido de implementação

Ordenado por impacto ÷ esforço. Cada item é independente.

1. **Painel inferior recolhível e com altura automática** (fecha sozinho com 0 problemas). Esforço baixo, maior ganho de espaço. *(L1, L4, H4)*
2. **Simulação ao vivo**, reusando o debounce do `check`. O estado `stale` deixa de existir. *(S2)*
3. **Trace inline no pipeline** (texto do outcome à direita de cada nó, em vez da barra verde) + **numeração**. *(F1, F2)*
4. **Barra superior enxuta**: status em badges, Salvar primário com estado, Nova/Abrir/testes num menu. *(H1–H5)*
5. **Inspector à direita** (mover `vou-simulator` para uma coluna lateral, com o formulário vertical). *(S1, L2)*
6. **Tabela:** faixas de grupo, ações de coluna no hover, linhas 1-based, badge `casou`, segmentado de acerto. *(T1, T4, T5, T7)*
7. **Testes ao vivo + "casos que passam por este nó"** (precisa de `runTests` com trace por caso; o motor já devolve trace nos reprovados). *(X1)*
8. **Sistema visual:** um conjunto de ícones, piso de 12px, `aria-label`, rótulos em PT, contratos com campos por tipo. *(1.6, C1, R1, R2)*

## 4. Implementação (branch `feat/editor-v2`, change OpenSpec `vou-editor-v2`)

O roteiro acima foi implementado inteiro. Capturas reais em `img/v2-impl/` (1440×860 e 1024×768, mesma política do exemplo `credito-pessoal-yaml` e a mesma história da maquete: canal loja, linha 2 de `grade_taxa` vai de 0.10 para 0.095, o caso "prime na loja" reprova e a barra mostra 5/6 testes).

![implementação, teste reprovado](img/v2-impl/1440-teste-reprovado.png)

### 4.1 Diferenças intencionais em relação à maquete

| Maquete | Implementação | Por quê |
|---|---|---|
| Formulário do inspector em duas colunas (nome à esquerda, campo à direita) | Rótulo em cima do campo | O inspector tem 300 px; com nomes reais (`valor_solicitado`) a coluna de rótulo comeria metade da largura. |
| Barra sem o status do motor | `motor 0.1.0` discreto antes do menu | Os e2e e o diagnóstico de carga do WASM (~24 MB) dependem dele; a v1 já mostrava. |
| Ações do arquivo escondidas | Botão de pasta abre o menu de arquivo (`⌘N`, `⌘O`, `⌘S`, testes) e há um botão para mostrar/ocultar o inspector | A maquete só mostrava o estado final da barra; os dois controles precisam existir. |
| "Sem problemas" sem painel | Painel de problemas recolhível (⌘J) e redimensionável sob o conteúdo, fechado por padrão | É onde ficam a lista de diagnósticos e a navegação até o campo. |
| Cabeçalho do nó com selo "linha 2" | Só nas regras e expressões ("entrou no então"); na tabela, o "casou" fica na própria linha | Evita dizer a mesma coisa duas vezes na tabela. |
| Linha da grade com coluna "casou" à direita | Coluna de 84 px com o badge "casou" e o menu da linha | O menu da linha (`⋯`) precisa continuar visível e clicável. |
| Barra da tabela com "+ Linha" e "+ Coluna" | "+ Condição", "+ Resultado", "+ Linha" e um botão de atalhos (popover) | O tipo de coluna importa (condição ou resultado) e a dica fixa de teclado da v1 virou popover. |
| Cinza `#8b93a3` para texto terciário e verde `#1b7f3b` | `#697285` e `#17723a` (aviso `#985a00`) | Contraste AA (≥ 4,5:1) para texto de 12 px sobre os fundos suaves, verificado com axe no e2e `a11y.spec.ts`. |
| Seções "Contrato / Flow / Testes / Código" | Iguais, mais "Ajuda de sintaxe" no pé da sidebar | A ajuda de sintaxe CEL (change anterior) continua acessível. |

### 4.2 Além do que a maquete mostrava

- Simulação ao vivo: `check → decide → runTests` numa cadeia com debounce de 300 ms e números de sequência; respostas antigas são descartadas. Sem inputs obrigatórios ou com erro de validação, `decide` não roda e o inspector diz por quê.
- Contrato: metadados no topo; cada campo mostra só o que vale para o seu tipo (`values` em enum, mínimo/máximo em int/decimal de entrada, casas e arredondamento em saída decimal).
- Regra: "Quando / Então / Senão" com a chave YAML como dica, o ramo executado marcado e o "Senão" recolhível.
- Acessibilidade: ícones com `aria-hidden` e rótulo no botão, status sempre com texto, pipeline navegável por teclado (↑/↓, Alt+↑/↓ reordena), separador redimensionável por teclado, e um e2e com axe sem violações sérias nas seções principais.

## 5. Arquivos

- `img/v1/`: capturas reais da v1 (Playwright, 1440×900 e 1024×700).
- `img/v2/`: stills e filmes da maquete (largo 1080×548, compacto 358×336).
- `img/v2-impl/`: capturas da implementação (geradas por um spec Playwright temporário).
- `stageshow/`: código da maquete (React + kit stageshow). Para rodar, copie para `.agents/skills/stageshow/examples/vou-editor-v2/`, rode `npm run dev` lá e abra `?capture=vou-editor-v2`.
- `REHEARSAL.md`: o que foi verificado na maquete e o que não foi.
