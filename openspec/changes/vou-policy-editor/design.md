## Context

A change `vou-policy-engine-poc` define o formato da política (YAML/JSON), o arquivo de testes obrigatório, o compilador `vou` e um interpretador do IR usado como oráculo. Hoje a autoria é manual em editor de texto. O time de políticas está acostumado a ferramentas visuais (o RMA do FICO). O `jdm-editor` do GoRules mostra o nível de simplicidade desejado, mas não pode ser reaproveitado diretamente:
- edita JDM;
- usa a linguagem de expressão do Zen;
- simula com o engine do Zen;
- é React, e a preferência aqui é Angular.

Restrições:
- Ferramenta de autoria, sem requisitos de produção. É uma SPA estática, sem backend.
- O simulador precisa ter a mesma semântica do binário gerado, então o editor não pode reimplementar regra nenhuma.
- **Depende** dos pacotes Go da change do motor, que precisam compilar para `js/wasm`.

## Goals / Non-Goals

**Goals:**
- Editor simples para criar e editar políticas e arquivos de testes, preservando o formato de origem.
- Validação ao vivo e simulação com **exatamente** a semântica do vou, via WASM.
- Grade de decision table produtiva: teclado, reordenação, até 500 linhas.

**Non-Goals:**
- Backend, autenticação, colaboração, integração com git, build e deploy a partir do editor.
- Canvas de grafo livre (o flow do vou é sequencial).
- Import/export de Excel, histórico e diff de versões, undo/redo (avaliar depois).
- Suporte completo a navegadores sem File System Access API. Eles usam o fallback de upload/download.

## Decisions

### D1. Arquitetura geral

```
┌──────────────────────────── navegador ─────────────────────────────┐
│                                                                    │
│  Angular SPA (editor/)                    Web Worker               │
│  ┌──────────────────────────────┐        ┌──────────────────────┐  │
│  │ DocumentStore (signals)       │ texto  │ vou.wasm (Go)        │  │
│  │  └ yaml.Document (fonte única)│ ─────▶ │  check()             │  │
│  │ Views:                        │        │  decide()            │  │
│  │  contratos · flow · grade ·   │ ◀───── │  runTests()          │  │
│  │  expressões · simulador ·     │ diag., │  (mesmos pacotes Go  │  │
│  │  testes · código-fonte        │ trace  │   do compilador)     │  │
│  └──────────────────────────────┘        └──────────────────────┘  │
│           ▲  File System Access API / upload-download               │
└───────────┼─────────────────────────────────────────────────────────┘
            ▼
     policy.yaml / policy.tests.yaml (disco do usuário)
```

### D2. Angular com standalone components e signals, sem NgRx
Usaremos a versão estável atual do Angular, com standalone components, signals e Angular Material + CDK. O estado é pequeno: um documento de política e um de testes. Um `DocumentStore` baseado em signals basta, e NgRx seria cerimônia sem ganho. A alternativa React permitiria reutilizar o `jdm-editor` diretamente, mas foi descartada pela preferência do time e porque reaproveitaríamos pouco do componente (D4).

### D3. Fonte única de verdade: `yaml.Document` (lib `yaml`, eemeli)
Os dois formatos são carregados como `yaml.Document`, pois todo JSON é YAML válido.
- **Edições:** toda edição da UI vira uma operação por caminho (`setIn`, `deleteIn`, inserção e movimentação em sequências) aplicada ao `Document`. Isso preserva comentários e a ordem das chaves nos trechos não alterados.
- **Leitura:** as views leem um `computed` com `doc.toJS()`.
- **Serialização:** YAML usa `doc.toString()`; JSON usa `JSON.stringify(doc.toJS(), null, 2)`.
- **Validação:** o texto serializado é o que vai para o `check` no WASM, então o que é validado é exatamente o que será salvo.
- **Alternativa considerada:** manter um modelo TS próprio e serializar no salvamento. É mais simples, mas perde os comentários do YAML.

### D4. Grade de decision table própria, inspirada no `jdm-editor`
Embutir o componente React dentro do Angular foi descartado. Seriam dois frameworks no bundle, estilos inconsistentes, e ainda teríamos de trocar o editor de expressões e o simulador. Reimplementaremos a grade em Angular, usando:
- **CDK Drag&Drop** para reordenar linhas e colunas;
- **CDK Virtual Scroll** para tabelas grandes;
- **CodeMirror** de uma linha nas células, ativado só na célula em edição, com texto simples no restante para manter o desempenho.

Da UX do `jdm-editor` copiamos: separação visual entre colunas de condição e de resultado, cabeçalho editável, número da linha, menu de contexto na linha (inserir acima/abaixo, duplicar, remover) e navegação pelo teclado. O `jdm-editor` é MIT. Se algum trecho de código for copiado, mantemos o aviso de copyright num `NOTICE`.

### D5. Editor de expressões: CodeMirror 6
Um editor de uma linha com:
- **destaque de sintaxe** por um tokenizer `StreamLanguage` simples para o subconjunto CEL (identificadores, namespaces, números, strings, operadores, funções). Uma gramática Lezer completa não é necessária;
- **autocomplete** alimentado pelo contrato atual (`input.*`/`var.*`/`output.*` com tipo) e pelas funções suportadas;
- **diagnósticos** vindos do `check`, mapeados pelo `path` para o campo.

O **rename** de variáveis (spec `policy-editor`) usa o mesmo tokenizer para substituir apenas tokens de referência `namespace.nome` exatos, ignorando strings. Uma busca por regex trocaria também `input.pa_extra` ou textos entre aspas.

### D6. WASM: Go padrão (`GOOS=js GOARCH=wasm`) dentro de Web Worker
- `cmd/vou-wasm/main.go` registra as funções `check`, `decide`, `runTests` e `version` via `syscall/js` e devolve JSON em string.
- **Protocolo Worker:** mensagens `{id, fn, args}` → `{id, ok, result | error}`. Um serviço Angular (`VouEngine`) expõe `Promise`s.
- **Timeout** de 5s: o Worker é encerrado e recriado, porque o Go WASM não tem cancelamento cooperativo.
- **Por que Go padrão e não TinyGo:** o parser do `cel-go` (ANTLR) e o `apd` dependem de reflection e de partes da stdlib que o TinyGo não suporta bem. O binário fica maior (estimado entre 5 e 15MB, ou 2 a 4MB com brotli), o que é aceitável para uma ferramenta interna com cache.
- O `check` de uma política com tabela de 500 linhas deve levar poucos ms mesmo no WASM, que é cerca de 2 a 3 vezes mais lento que o nativo. O debounce de 300ms é folgado.

### D7. Diagnósticos com `path`: ajuste necessário no motor
A navegação até o erro e o destaque de células dependem de cada diagnóstico do compilador carregar o **caminho no documento** (ex.: `flow[2].rules[4][1]`). O spec do compilador na change do motor exige apenas "arquivo, nó e descrição". Esta change exige que o tipo de diagnóstico do compilador tenha `path`, `code`, `severity`, `nodeId`, `line` e `column`.
- Se a change do motor ainda não tiver sido implementada, isso entra nela.
- Caso contrário, é a primeira task desta change.

A CLI passa a se beneficiar também, com mensagens mais precisas.

### D8. Acesso a arquivos
- **Chromium (Chrome/Edge):** File System Access API (`showOpenFilePicker`/`showSaveFilePicker`), gravando no mesmo arquivo.
- **Demais navegadores:** `<input type="file">` para abrir e download com o mesmo nome para salvar.

O arquivo de testes é aberto separadamente. Não fazemos busca automática pela convenção `<nome>.tests.*`, porque o navegador não tem acesso ao diretório sem permissão explícita. A permissão por diretório (`showDirectoryPicker`) fica como melhoria futura.

### D9. Layout do repositório

```
cmd/vou-wasm/            entrypoint WASM (syscall/js)
editor/                  workspace Angular
  src/app/core/          DocumentStore, VouEngine (worker), FileService
  src/app/views/         contracts, flow, rule, decision-table, expression,
                         simulator, tests, source
  src/app/shared/cel/    tokenizer CEL, extensões CodeMirror, rename
  src/assets/wasm/       vou.wasm + wasm_exec.js (gerados no build)
Makefile                 alvo `wasm` que compila e copia para editor/src/assets/wasm
```

O `wasm_exec.js` precisa ser exatamente o da versão do Go usada no build. O Makefile copia esse arquivo de `$(go env GOROOT)`.

## Risks / Trade-offs

- [Tamanho do `vou.wasm` (ANTLR + apd)] → Compressão brotli no servidor estático, cache longo com hash no nome e carregamento assíncrono com indicador. Avaliar TinyGo depois, se incomodar.
- [Preservação de comentários YAML imperfeita em movimentações complexas (reordenar nós e linhas)] → A lib `yaml` mantém os comentários ligados aos nós movidos. Testes cobrem os casos de abrir → mover → salvar. A visão de código-fonte permite conferir antes de salvar.
- [Divergência entre o simulador e o binário] → O WASM reutiliza o interpretador, e o build do motor já verifica interpretador contra binário (D2 da change do motor). Não existe lógica de decisão no TypeScript.
- [Duas fontes de validação (UI e WASM)] → A UI não valida regras da política. Ela só restringe entradas óbvias, como esconder `scale` em tipos não decimais. Toda regra vem do `check`.
- [Grade com muitas linhas e CodeMirror por célula fica lenta] → Usar CodeMirror só na célula em edição e virtual scroll. Meta: 500 linhas responsivas.
- [Dependência da change do motor] → Esta change só começa depois que os pacotes `internal/*` e `runtime` existirem e compilarem para `js/wasm`. Uma task de verificação de compatibilidade abre a implementação.

## Migration Plan

Não se aplica. É uma ferramenta nova de autoria, sem impacto em produção. Distribuição como site estático interno, com hospedagem a definir.

## Open Questions

- Undo/redo entra numa próxima iteração? Uma pilha de snapshots do texto seria barata.
- Onde hospedar o editor (bucket estático interno, junto de algum portal existente)?
- Import/export de Excel nas decision tables, como faz o `jdm-editor`, é necessário para o time de políticas?
- Abrir uma pasta inteira (`showDirectoryPicker`) para localizar o arquivo de testes automaticamente pela convenção?
