# Editor de políticas vou

SPA Angular (standalone components + signals + Angular Material/CDK) para criar e editar políticas e arquivos de testes do vou. Não há backend: toda validação e simulação roda no navegador, no **mesmo código Go** do compilador, compilado para WebAssembly (`cmd/vou-wasm`). O editor não reimplementa nenhuma regra.

```
Angular (editor/)  ──texto──▶  Web Worker ── vou.wasm (check · decide · runTests)
 yaml.Document é a fonte única      ◀── diagnósticos (severity, code, path, nodeId, line, column), output, trace
```

## Gerar o WASM e rodar

Requisitos: Go ≥ 1.24 (o `wasm_exec.js` copiado é o da mesma versão do Go do build) e Node ≥ 20.19.

```sh
make wasm                  # na raiz do repositório: gera editor/src/assets/wasm/{vou.wasm,wasm_exec.js}
cd editor
npm ci
npm start                  # http://localhost:4200
```

Outros alvos: `npm run build` (bundle em `dist/`), `npm test` (unitários, Karma + Chrome headless) e `npm run e2e` (Playwright, inclui a checagem de acessibilidade com axe; sobe o `ng serve` sozinho; na primeira vez rode `npx playwright install chromium`). Na raiz: `make editor-build`, `make editor-test`, `make editor-e2e`.

Os testes de paridade do WASM (`go test ./internal/e2e`, precisa de `node`) comparam o módulo com a CLI e com o binário gerado: `check` (severity/code/path), `decide` (status, output e trace contra `POST /decide`) e `runTests` (contra `vou test`).

## Como funciona

- **Documento:** política e testes são carregados como `yaml.Document` (todo JSON é YAML válido). Cada edição da UI é uma operação por caminho (`setIn`, inserir/mover/remover em sequências, renomear chave), o que preserva comentários e a ordem das chaves do que não foi tocado. Números mantêm o texto original (`0.10`, decimais longos, `1e3`) por tags próprias.
- **Salvar:** YAML via `doc.toString()`, JSON com 2 espaços. O texto serializado é o mesmo enviado ao `check`, então o que é validado é o que será salvo. Salvar com erros pede confirmação.
- **Tela:** barra superior (arquivo com ponto de não salvo, local atual, badges de problemas e de testes, menu de arquivo e Salvar), sidebar com as seções **Contrato · Flow · Testes · Código** e o **pipeline** do flow, conteúdo no centro e o **inspector de simulação** à direita (pode ser ocultado; a escolha fica salva). Atalhos: ⌘S salvar (⇧⌘S salva os testes), ⌘O abrir, ⌘N nova, ⌘J painel de problemas.
- **Validação ao vivo:** `check` do WASM com debounce de 300 ms. O badge mostra "Sem problemas" ou a contagem; o painel de problemas (⌘J, redimensionável) lista os diagnósticos com o `path` (ex.: `flow[2].rules[4][1]`), e clicar abre o nó e foca a célula ou o campo (a linha aparece numerada a partir de 1).
- **Simulação ao vivo:** formulário vertical gerado do contrato (decimais como texto exato, enum de até 4 valores como controle segmentado). Ao mudar o input ou a política, `decide` roda sozinho depois do `check` (mesmo debounce; respostas antigas são descartadas). Não roda com erros de validação nem com input obrigatório faltando. A saída principal aparece em destaque, o pipeline mostra o resultado de cada passo (então/senão, linha N, valor) e a tabela marca a linha casada. "Simular agora" força a execução; "Salvar como caso de teste" cria o caso.
- **Testes ao vivo:** com um arquivo de testes aberto (menu de arquivo), `runTests` roda depois de cada simulação e quando os testes mudam. O badge mostra `N/M testes` e leva ao primeiro reprovado; cada nó lista os casos que passam por ele (com a linha casada e "esperado X · obtido Y"); a seção Testes mostra "N de M passam", o detalhe dos reprovados e "Rodar testes". Divergência de `product`/`version` gera alerta com ação para atualizar.
- **Grade de decision table:** faixas SE (condições) e ENTÃO (resultados), cabeçalhos editáveis com autocomplete, ações de coluna no menu do cabeçalho, acerto "primeira / única", linhas numeradas a partir de 1, teclado (setas, Tab, Enter, F2, Delete, Esc, Alt+↑/↓; lista no botão de atalhos), menu de contexto na linha, virtual scroll e CodeMirror só na célula em edição. Com 500 linhas: rolagem ≈ 30 ms e edição ≈ 90 ms nos testes e2e.
- **Rename:** renomear um input/var/output atualiza expressões, alvos, cabeçalhos, células e também os casos do arquivo de testes, por tokenizer (não troca `input.pa_extra` nem textos entre aspas).

## Navegadores e limitações

- **Chrome/Edge:** File System Access API; salvar grava no mesmo arquivo aberto.
- **Firefox/Safari:** abrir por upload e salvar por download com o mesmo nome (não há gravação no arquivo original).
- O arquivo de testes é aberto separadamente (não há busca pela convenção sem permissão de diretório).
- **Tamanho do WASM:** ≈ 24 MB sem compressão (≈ 3,5 MB com brotli, ≈ 5 MB com gzip) por causa do parser CEL (ANTLR) e do `apd`; é baixado e carregado uma vez, de forma assíncrona (a barra mostra "carregando motor…"). Sirva com compressão e cache longo.
- Chamadas ao WASM acima de 5 s são canceladas (o Worker é reiniciado).
- Reordenação de linhas da tabela é por menu/teclado (não por arrastar); colunas pelo menu do cabeçalho; nós do flow por arrastar, pelo menu do nó ou Alt+↑/↓ no pipeline.
- Ícones: Material Symbols Outlined do pacote `material-symbols`, servido junto com o app (sem CDN; a fonte variável tem ≈ 3,7 MB e é baixada uma vez).
- Comentários YAML colados antes do primeiro item de uma lista pertencem à lista, não ao item, e não acompanham o item quando ele é movido (comportamento da lib `yaml`).
- Sem undo/redo, import/export de Excel, histórico ou colaboração (fora do escopo).
- O Angular usado é o 20.x (compatível com Node 20.19+).
