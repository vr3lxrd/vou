## 1. Conteúdo do dicionário

- [x] 1.1 Levantar a lista de funções (`cel.StdLib()`) e macros (`parser.AllMacros`) do cel-go v0.32.0 e registrar os nomes no próprio JSON como base da cobertura
- [x] 1.2 Criar `editor/src/app/syntax/cel-syntax.json` com as entradas de literais (bool, int, uint, double, string, bytes, null) e de operadores, incluindo precedência
- [x] 1.3 Adicionar as entradas de funções built-in e de macros, com status "aceito" ou "rejeitado pelo vou" e observação quando o comportamento diferir do cel-go
- [x] 1.4 Escrever a seção de decimais (tipo `decimal`, `/`, mistura `int`/`decimal`, literal exato, `round` e modo da política, `scale`/`rounding` de output) com exemplos
- [x] 1.5 Escrever os exemplos de cada entrada com `esperado: aceita|rejeita`, usando nomes declarados em um escopo de teste fixo

## 2. Verificação no backend (Go)

- [x] 2.1 Criar o teste em `internal/expr/` que lê `cel-syntax.json`, roda `expr.Compile` em cada exemplo e compara com `esperado`, com a mensagem do compilador em caso de divergência
- [x] 2.2 Criar o teste de cobertura que compara os nomes de `cel.StdLib()` e `parser.AllMacros` com as entradas do JSON e falha listando o que falta
- [x] 2.3 Garantir que o teste de cobertura falha quando a versão de `cel.dev/cel-go` no `go.mod` muda sem revisão do dicionário (campo de versão no JSON comparado ao `go.mod`)

## 3. Navegação e view no editor

- [x] 3.1 Adicionar a seção `syntax` em `state.section` e o botão "Syntax helper" na navegação de `app.html`, com `data-testid="nav-syntax"`
- [x] 3.2 Criar o componente da view `vou-syntax-view` que carrega o JSON e lista as entradas
- [x] 3.3 Mostrar a versão do cel-go lida do JSON no cabeçalho da aba

## 4. Busca, filtros e exemplos

- [x] 4.1 Implementar a busca sem distinção de maiúsculas e acentos sobre título, sintaxe e descrição
- [x] 4.2 Implementar os filtros por categoria e por status, combinados com a busca
- [x] 4.3 Exibir a mensagem "nenhuma entrada encontrada" quando a combinação não retorna nada
- [x] 4.4 Renderizar cada exemplo com `celHighlight` e um botão de copiar, sem torná-lo editável

## 5. Testes e validação

- [x] 5.1 Testes unitários (Angular) do filtro e da busca, incluindo busca sem acento
- [x] 5.2 Teste e2e Playwright: abrir a seção sem política, buscar `min`, filtrar operadores rejeitados e copiar um exemplo sem alterar o indicador de alterações
- [x] 5.3 Rodar `make test` e `make editor-test` e registrar os resultados
  - Resultado (2026-12-17): `make test` ok (inclui `TestSyntaxDictShape`, `TestSyntaxDictExamples`, `TestSyntaxDictCoverage` e `TestSyntaxDictCelgoVersion`); `make editor-test` 32/32; `npx playwright test` 18/18 (2 novos em `e2e/syntax.spec.ts`). Conferido que os testes Go falham ao mudar `versao_celgo`, ao remover a cobertura de `_%_` e ao inverter um `esperado`.
