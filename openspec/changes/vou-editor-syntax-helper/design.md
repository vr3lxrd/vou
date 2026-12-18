## Context

O editor (`editor/`, change `vou-policy-editor`) é uma SPA Angular com navegação principal por seções (`state.section`: meta, contracts, flow, tests, source) e um painel inferior com as abas Validação e Simulador. As expressões são escritas num `vou-expr` (CodeMirror 6) com destaque CEL em `shared/cel/cel-language.ts`.

O parser de expressões está em `internal/expr/expr.go`. Ele usa só o parser do `cel.dev/cel-go` v0.32.0, **sem macros** (`parser.Macros()` vazio) e sem o ambiente completo, para manter o WASM pequeno. Assim, `has(x)` vira uma chamada de função comum e `lista.exists(...)` uma chamada de método, e as duas são rejeitadas como "construção não suportada". O checker aceita um subconjunto:

- operadores `!`, `-` unário, `+ - *`, `/` (sempre decimal), `< <= > >=`, `&& ||`, `== !=`, ternário e `in`;
- `min`, `max`, `abs`, `round(x, n[, modo])`;
- rejeita: `%`, indexação, chamadas de método, literais `uint` e `bytes`, macros (`has`, `exists`, `all`, `map`, `filter`…) e funções fora da lista.

Números são `decimal` em decimal128 com `apd` (`runtime/`). Um literal `int` ou `decimal` vira o texto original normalizado. O modo de arredondamento vem da política.

## Goals / Non-Goals

**Goals:**
- Dicionário completo da sintaxe do cel-go v0.32.0 (literais, operadores, precedência, funções, macros, erros comuns de tipo) com a indicação do que o vou aceita.
- Seção de decimais explicando o tratamento numérico do vou em relação ao cel-go.
- O status "aceito / rejeitado" de cada exemplo vem do compilador real, não de texto escrito à mão.
- A versão do dicionário fica presa à versão do cel-go do `go.mod`. Se o `go.mod` mudar, um teste falha até o conteúdo ser revisado.

**Non-Goals:**
- Inserir ou transformar expressões automaticamente.
- Documentar cel-go em outras versões, ou a parte do ambiente completo que o vou não carrega.
- Gerar o conteúdo descritivo (texto explicativo) automaticamente. Ele é escrito à mão em português.

## Decisions

**D1. Onde fica a aba.** Nova seção de navegação principal `syntax` (rótulo "Syntax helper"), e não uma aba no painel inferior. Motivo: o painel inferior tem altura pequena e é usado para validação e simulação ao lado do trabalho de edição. O dicionário precisa de área de leitura grande e de busca. Alternativa descartada: aba no painel inferior, por ficar apertada e por misturar referência com resultado de execução.

**D2. Fonte do conteúdo.** Um arquivo JSON estático `editor/src/app/syntax/cel-syntax.json`, escrito à mão, com um registro por entrada: `id`, `categoria`, `titulo`, `sintaxe`, `descricao` (pt-BR), `exemplos` (lista de `{ cel, esperado }`, onde `esperado` é `aceita` ou `rejeita`), `status` e `observacao` (o que o vou faz, quando diferente do cel-go). Alternativa descartada: gerar o JSON a partir do código-fonte do cel-go, porque a descrição precisa de texto revisado e a geração só traria nomes.

**D3. Status vem do compilador.** Um teste Go em `internal/expr/` lê `cel-syntax.json` e chama `expr.Compile` para cada exemplo, com um escopo de teste que declara `input`, `var` e `output` usados nos exemplos. Ele falha se o resultado real não bater com o `esperado` declarado. O editor mostra esses campos, sem recalcular nada. Alternativa descartada: validar os exemplos no WASM dentro do navegador, porque exige rodar o WASM em cada abertura da aba e duplica o teste que já existe em Go.

**D4. Cobertura do cel-go vs. contrato do dicionário.** Um segundo teste Go lista as funções e macros do cel-go v0.32.0 via `cel.StdLib()` e `parser.AllMacros` e verifica que cada uma tem uma entrada no JSON. Assim, uma função nova no cel-go, ou uma versão nova do módulo, quebra o teste até o dicionário ser atualizado.

**D5. Busca e filtro no cliente.** Busca por texto (título, sintaxe, descrição) e filtro por categoria e por status, feitos sobre a lista em memória, sem biblioteca nova. O volume é de algumas centenas de linhas no máximo.

**D6. Exemplos com destaque.** Os exemplos são mostrados com `celHighlight` e têm botão "copiar". Eles são somente leitura: não são editados nem enviados ao editor de expressões.

**D7. Seção de decimais.** Um capítulo fixo do dicionário, com entradas próprias: tipo `decimal` e precisão decimal128; `/` sempre decimal; mistura `int` com `decimal`; literal como texto exato (`0.1` não é um `double` binário); `round(x, n, modo)` e o modo padrão da política; `scale` e `rounding` de output como o valor final serializado. Os exemplos de cada entrada também são verificados pelo teste D3.

## Risks / Trade-offs

- **[Conteúdo desatualizado em relação ao cel-go]** → Teste D4 falha quando a lista de funções muda; a versão do módulo fica no `go.mod`, e o cabeçalho da aba mostra a versão do cel-go lida do conteúdo.
- **[Descrição em português fica diferente do comportamento real]** → Os campos `esperado` e os exemplos são verificados pelo compilador (D3); a descrição textual é revisada em PR, sem garantia automática.
- **[Peso do arquivo JSON no bundle]** → Algumas dezenas de KB, carregado de forma preguiçosa quando a seção é aberta, ou importado com o bundle principal se ficar pequeno.
- **[Ambiguidade entre o cel-go e o vou]** → Cada entrada tem `observacao` com a diferença quando houver; o status "rejeitado pelo vou" aparece com destaque.

## Migration Plan

Não há migração de dados. A seção é adicionada à navegação existente e o restante do editor não muda. Rollback: remover a entrada de `app.html` e a rota de seção; o JSON e os testes podem ficar.

## Open Questions

- O JSON deve ficar em `editor/src/app/syntax/` ou em `docs/` na raiz, para ser reaproveitado pela documentação do repositório? Proposta atual: `editor/src/app/syntax/`, com cópia gerada para `docs/` se a documentação precisar.
- A seção de decimais cabe no dicionário ou deve ser uma página separada no README? Proposta atual: capítulo dentro do dicionário, com link para o README para a semântica completa.
