## 1. Pré-requisitos no motor

- [x] 1.1 Verificar que `internal/policy`, `internal/expr`, `internal/analysis`, `internal/ir` e `runtime` compilam com `GOOS=js GOARCH=wasm` (sem CGO e sem syscalls incompatíveis), corrigindo o que for necessário
- [x] 1.2 Garantir que os diagnósticos do compilador tenham `severity`, `code`, `message`, `path` (ex.: `flow[2].rules[4][1]`), `nodeId`, `line` e `column` (design D7), com testes para os caminhos de nós, linhas e células de tabela

## 2. Módulo WASM (vou-wasm)

- [x] 2.1 Criar `cmd/vou-wasm/main.go` registrando `version`, `check`, `decide` e `runTests` via `syscall/js`, com entrada e saída em JSON
- [x] 2.2 Adicionar o alvo `make wasm`: compila `vou.wasm`, copia o `wasm_exec.js` da versão do Go e coloca os dois em `editor/src/assets/wasm/`
- [x] 2.3 Escrever os testes de paridade: para as políticas de `examples/`, comparar os diagnósticos de `check` (WASM contra CLI), `decide` (WASM contra `POST /decide` do binário) e `runTests` (WASM contra `vou test`)

## 3. Setup do editor Angular

- [x] 3.1 Criar o workspace Angular em `editor/` (standalone, signals, Angular Material + CDK) com o layout de diretórios do design D9
- [x] 3.2 Adicionar as dependências `yaml` (eemeli) e CodeMirror 6 (`@codemirror/state`, `view`, `language`, `autocomplete`, `lint`)
- [x] 3.3 Criar o shell da aplicação: barra de ações (novo, abrir, salvar, abrir testes), painel lateral de navegação (contratos, flow, testes, código-fonte), área principal e painel inferior (validação e simulador)

## 4. Núcleo (core)

- [x] 4.1 Implementar o `VouEngine`: Web Worker carregando o `vou.wasm`, protocolo `{id, fn, args}`, API com `Promise` e timeout de 5s com recriação do Worker
- [x] 4.2 Implementar o `DocumentStore`: `yaml.Document` como fonte única, operações por caminho (`set`, `delete`, `insert`, `move`), `computed` com `toJS()`, serialização por formato e flag de alterações não salvas
- [x] 4.3 Implementar a validação ao vivo: debounce de 300ms, chamada a `check`, signal de diagnósticos e índice por `path`
- [x] 4.4 Implementar o `FileService`: File System Access API com fallback de upload e download, dedução de formato pela extensão, recusa de extensões inválidas e de arquivos malformados (com a linha do erro)
- [x] 4.5 Implementar "Nova política" (modelo mínimo válido por formato) e a confirmação ao descartar alterações (abrir, criar, `beforeunload`)
- [x] 4.6 Implementar o salvamento preservando o formato, com confirmação quando há erros de `check`. Escrever testes de preservação de comentários YAML (abrir → editar célula/mover nó → salvar)

## 5. Editor de expressões e CEL

- [x] 5.1 Implementar o tokenizer CEL (`StreamLanguage`) para o subconjunto do vou, com destaque de sintaxe
- [x] 5.2 Criar o componente de expressão de uma linha (CodeMirror): autocomplete por namespace e tipo, autocomplete das funções suportadas e diagnósticos por `path`
- [x] 5.3 Implementar o rename de variáveis baseado no tokenizer (só tokens `namespace.nome` exatos, ignorando strings), aplicado a expressões, cabeçalhos e células

## 6. Views de edição

- [x] 6.1 Criar a view de metadados (`product`, `version`, `description`, `rounding`, `on_unresolved`)
- [x] 6.2 Criar as tabelas de contratos de `inputs`, `vars` e `outputs`, com campos condicionais por tipo (`values`, `min`/`max`, `scale`/`rounding`), remoção automática de campos inválidos ao trocar de tipo e rename integrado ao 5.3
- [x] 6.3 Criar a view de flow: lista ordenada com id, tipo e resumo; adicionar, remover, duplicar e renomear id com checagem de unicidade; reordenar com CDK Drag&Drop
- [x] 6.4 Criar o editor de nó `rule` (`when`, atribuições de `then`, `else` opcional)
- [x] 6.5 Criar o editor de nó `expression` (lista de atribuições do `set`)
- [x] 6.6 Criar a grade de decision table: colunas de condição e de resultado distintas, cabeçalhos editáveis, seletor de `hit_policy`, inclusão de coluna preenchendo `-`, reordenação de linhas e colunas, duplicar e remover linha, menu de contexto
- [x] 6.7 Adicionar à grade: navegação por teclado (setas, Tab, Enter), CodeMirror só na célula em edição, virtual scroll e destaque de erros e avisos por célula/linha com tooltip. Validar desempenho com tabela de 500 linhas
- [x] 6.8 Criar o painel de validação: contagem de erros e avisos e navegação por `path` até o nó, a célula ou o campo
- [x] 6.9 Criar a visão somente leitura do código-fonte serializado

## 7. Simulador e testes

- [x] 7.1 Criar o formulário de input gerado do contrato (campos por tipo, decimais como texto exato, obrigatórios marcados), sincronizado com o contrato, com alternância para editor JSON
- [x] 7.2 Executar `decide` com a política em memória, bloqueando quando houver erros de `check`. Exibir status, output e erros
- [x] 7.3 Exibir o trace e destacar o caminho percorrido: ramo da rule, linha casada ou `no_match` na tabela, `defaulted` e arredondamento antes → depois. Limpar o destaque quando a política mudar
- [x] 7.4 Criar e abrir o arquivo de testes (pré-preenchido com product/version), salvando no formato de origem, com alerta de divergência e ação para atualizar a versão
- [x] 7.5 Criar a lista de casos: adicionar, editar, duplicar e remover; executar `runTests`; exibir o resumo passed/failed e o detalhe dos reprovados (esperado, obtido e trace)
- [x] 7.6 Implementar "salvar simulação como caso", com `name` obrigatório e único e `expect` a partir do output ou do código de erro

## 8. Verificação

- [x] 8.1 Testes unitários do `DocumentStore`, do tokenizer CEL e do rename (incluindo casos como `input.pa` contra `input.pa_extra` e strings)
- [x] 8.2 Testes e2e (Playwright) cobrindo os cenários dos specs: criar → editar → salvar; abrir YAML com comentários → editar → salvar; navegar até o erro; simular com destaque; rodar testes; salvar simulação como caso
- [x] 8.3 Escrever o README do editor: como gerar o WASM, rodar localmente, navegadores suportados e limitações (fallback de arquivos, tamanho do WASM)
