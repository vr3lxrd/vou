## Why

Quem escreve políticas no editor precisa lembrar a sintaxe das expressões CEL, e o vou aceita só um subconjunto do cel-go v0.32.0 com regras próprias para decimais. Sem referência dentro do editor, o time descobre essas regras só quando o `check` rejeita a expressão. Um dicionário de sintaxe na própria aplicação mostra o que existe, o que o vou aceita e como o número é tratado, sem sair da tela.

## What Changes

- Nova **aba "Syntax helper"** na navegação principal do editor, ao lado de Metadados, Contratos, Flow, Testes e Fonte.
- A aba é um **dicionário pesquisável e filtrável** da sintaxe do cel-go v0.32.0 (a versão em `go.mod`), com entradas para:
  - literais (bool, int, uint, double, string, bytes, null) e formas de escrita;
  - operadores aritméticos, relacionais, lógicos, de igualdade, ternário, `in` e precedência;
  - funções e métodos built-in (`min`, `max`, `abs`, `round` e as demais do cel-go);
  - macros (`has`, `all`, `exists`, `exists_one`, `map`, `filter`);
  - peculiaridades de tipos e de erro do cel-go nessa versão.
- Cada entrada indica se o **vou aceita**, com a mensagem do compilador quando rejeita. Por exemplo, `%` e indexação são rejeitados, e macros viram erro de "construção não suportada".
- Seção de **decimais**: como o vou trata números (`decimal` em decimal128 com `apd`, `/` sempre decimal, `int` e `decimal` misturados viram `decimal`, literal `0.1` exato), o modo de arredondamento da política, `round(x, n[, modo])` e a diferença entre o número do literal e o valor serializado do output (`scale`).
- Cada entrada tem exemplos de código CEL que podem ser copiados. Os exemplos são validados contra o compilador WASM, para não ficarem desatualizados.
- Busca por texto e filtro por categoria e por status (aceito / rejeitado pelo vou).

Fora de escopo:
- inserir a sintaxe automaticamente no editor de expressões ou reescrever expressões;
- documentar linguagens além do cel-go v0.32.0 nem versões antigas;
- traduzir o conteúdo para outros idiomas além do português.

## Capabilities

### New Capabilities
- `editor-syntax-helper`: a aba de referência de sintaxe do editor. Cobre o conteúdo do dicionário (cel-go v0.32.0), a indicação do que o vou aceita, a seção de decimais, a busca e os filtros, e a validação dos exemplos contra o compilador WASM.

### Modified Capabilities

(nenhuma; a aba é adicionada à navegação do editor definida pela change `vou-policy-editor`, mas o comportamento das capacidades existentes não muda)

## Impact

- **Editor Angular** (`editor/src/app/`): nova seção de navegação em `app.html` e `app.ts`, nova view de syntax helper e um componente de exemplo com destaque de sintaxe reaproveitado do `cel-language`.
- **Dados do dicionário**: um arquivo estático com as entradas, gerado ou conferido contra o cel-go v0.32.0 do `go.mod`, para que a versão da documentação acompanhe a do parser.
- **WASM** (`vou-wasm`, da change `vou-policy-editor`): usado para validar os exemplos. Nenhuma função nova no WASM é necessária se a validação usar `check` sobre uma política mínima.
- **Testes**: testes unitários do conteúdo do dicionário (cada entrada tem status e exemplo) e e2e Playwright para a navegação, busca e filtro.
- **Dependências**: nenhuma nova dependência de runtime.
