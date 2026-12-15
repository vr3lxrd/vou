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

Outros alvos: `npm run build` (bundle em `dist/`), `npm test` (unitários, Karma + Chrome headless) e `npm run e2e` (Playwright; sobe o `ng serve` sozinho; na primeira vez rode `npx playwright install chromium`). Na raiz: `make editor-build`, `make editor-test`, `make editor-e2e`.

Os testes de paridade do WASM (`go test ./internal/e2e`, precisa de `node`) comparam o módulo com a CLI e com o binário gerado: `check` (severity/code/path), `decide` (status, output e trace contra `POST /decide`) e `runTests` (contra `vou test`).

## Como funciona

- **Documento:** política e testes são carregados como `yaml.Document` (todo JSON é YAML válido). Cada edição da UI é uma operação por caminho (`setIn`, inserir/mover/remover em sequências, renomear chave), o que preserva comentários e a ordem das chaves do que não foi tocado. Números mantêm o texto original (`0.10`, decimais longos, `1e3`) por tags próprias.
- **Salvar:** YAML via `doc.toString()`, JSON com 2 espaços. O texto serializado é o mesmo enviado ao `check`, então o que é validado é o que será salvo. Salvar com erros pede confirmação.
- **Validação ao vivo:** `check` do WASM com debounce de 300 ms. Cada diagnóstico traz o `path` (ex.: `flow[2].rules[4][1]`); clicar no painel abre o nó, foca a célula ou o campo.
- **Simulador:** formulário gerado do contrato (decimais como texto exato, sem float), `decide` com a política em memória, trace e destaque do caminho executado (some quando a política muda). "Salvar como caso de teste" cria o caso no arquivo de testes.
- **Testes:** abra `<nome>.tests.(yaml|json)` (ou crie um); `runTests` mostra `passed/failed` e, para os reprovados, esperado, obtido e trace. Divergência de `product`/`version` gera alerta com ação para atualizar.
- **Grade de decision table:** colunas de condição e de resultado, cabeçalho editável, teclado (setas, Tab, Enter, F2, Delete, Alt+↑/↓), menu de contexto na linha, virtual scroll e CodeMirror só na célula em edição. Com 500 linhas: rolagem ≈ 30 ms e edição ≈ 90 ms nos testes e2e.
- **Rename:** renomear um input/var/output atualiza expressões, alvos, cabeçalhos, células e também os casos do arquivo de testes, por tokenizer (não troca `input.pa_extra` nem textos entre aspas).

## Navegadores e limitações

- **Chrome/Edge:** File System Access API; salvar grava no mesmo arquivo aberto.
- **Firefox/Safari:** abrir por upload e salvar por download com o mesmo nome (não há gravação no arquivo original).
- O arquivo de testes é aberto separadamente (não há busca pela convenção sem permissão de diretório).
- **Tamanho do WASM:** ≈ 24 MB sem compressão (≈ 3,5 MB com brotli, ≈ 5 MB com gzip) por causa do parser CEL (ANTLR) e do `apd`; é baixado e carregado uma vez, de forma assíncrona (o rodapé mostra "carregando motor…"). Sirva com compressão e cache longo.
- Chamadas ao WASM acima de 5 s são canceladas (o Worker é reiniciado).
- Reordenação de linhas da tabela é por menu/teclado (não por arrastar); nós do flow e colunas têm botões e, no flow, arrastar e soltar.
- Comentários YAML colados antes do primeiro item de uma lista pertencem à lista, não ao item, e não acompanham o item quando ele é movido (comportamento da lib `yaml`).
- Sem undo/redo, import/export de Excel, histórico ou colaboração (fora do escopo).
- O Angular usado é o 20.x (compatível com Node 20.19+).
