## 1. Conteúdo do dicionário

- [ ] 1.1 Levantar a lista de funções (`cel.StdLib()`) e macros (`parser.AllMacros`) do cel-go v0.32.0 e registrar os nomes no próprio JSON como base da cobertura
- [ ] 1.2 Criar `editor/src/app/syntax/cel-syntax.json` com as entradas de literais (bool, int, uint, double, string, bytes, null) e de operadores, incluindo precedência
- [ ] 1.3 Adicionar as entradas de funções built-in e de macros, com status "aceito" ou "rejeitado pelo vou" e observação quando o comportamento diferir do cel-go
- [ ] 1.4 Escrever a seção de decimais (tipo `decimal`, `/`, mistura `int`/`decimal`, literal exato, `round` e modo da política, `scale`/`rounding` de output) com exemplos
- [ ] 1.5 Escrever os exemplos de cada entrada com `esperado: aceita|rejeita`, usando nomes declarados em um escopo de teste fixo

## 2. Verificação no backend (Go)

- [ ] 2.1 Criar o teste em `internal/expr/` que lê `cel-syntax.json`, roda `expr.Compile` em cada exemplo e compara com `esperado`, com a mensagem do compilador em caso de divergência
- [ ] 2.2 Criar o teste de cobertura que compara os nomes de `cel.StdLib()` e `parser.AllMacros` com as entradas do JSON e falha listando o que falta
- [ ] 2.3 Garantir que o teste de cobertura falha quando a versão de `cel.dev/cel-go` no `go.mod` muda sem revisão do dicionário (campo de versão no JSON comparado ao `go.mod`)

## 3. Navegação e view no editor

- [ ] 3.1 Adicionar a seção `syntax` em `state.section` e o botão "Syntax helper" na navegação de `app.html`, com `data-testid="nav-syntax"`
- [ ] 3.2 Criar o componente da view `vou-syntax-view` que carrega o JSON e lista as entradas
- [ ] 3.3 Mostrar a versão do cel-go lida do JSON no cabeçalho da aba

## 4. Busca, filtros e exemplos

- [ ] 4.1 Implementar a busca sem distinção de maiúsculas e acentos sobre título, sintaxe e descrição
- [ ] 4.2 Implementar os filtros por categoria e por status, combinados com a busca
- [ ] 4.3 Exibir a mensagem "nenhuma entrada encontrada" quando a combinação não retorna nada
- [ ] 4.4 Renderizar cada exemplo com `celHighlight` e um botão de copiar, sem torná-lo editável

## 5. Testes e validação

- [ ] 5.1 Testes unitários (Angular) do filtro e da busca, incluindo busca sem acento
- [ ] 5.2 Teste e2e Playwright: abrir a seção sem política, buscar `min`, filtrar operadores rejeitados e copiar um exemplo sem alterar o indicador de alterações
- [ ] 5.3 Rodar `make test` e `make editor-test` e registrar os resultados
