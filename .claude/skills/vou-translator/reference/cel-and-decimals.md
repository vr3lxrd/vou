# Expressões CEL no vou e regras de decimal

Fonte: `internal/expr/expr.go` (cel-go v0.32.0, só o parser, sem macros) e `docs/regras-de-negocio.md`.

## Sintaxe aceita

Operadores:
| Grupo | Operadores | Observação |
|---|---|---|
| Aritméticos | `+ - *` | resultado `int` só se os dois lados forem `int`; senão `decimal` |
| Divisão | `/` | **sempre `decimal`**, mesmo entre dois `int` (não há divisão inteira) |
| Negação | `-x` (unário), `!b` | `!` exige bool |
| Comparação | `< <= > >=` | só entre numéricos |
| Igualdade | `== !=` | numérico com numérico, bool com bool, texto/enum com texto/enum; comparar enum com valor fora de `values` é erro |
| Lógicos | `&&`, `\|\|` | só bool |
| Ternário | `cond ? a : b` | `cond` bool; ramos numéricos, bool, ou texto/enum (não misture: `c ? "a" : 1` é erro) |
| Pertencimento | `x in [a, b]` | lista **não vazia de literais** à direita (`x in [input.n]` é erro); em enum, cada literal precisa estar em `values` |

Funções built-in: `min(a, b, ...)` e `max(a, b, ...)` (2 ou mais argumentos), `abs(x)`, `round(x, n)` e `round(x, n, "half_up"|"half_even"|"down")`. Em `round`, `n` precisa ser `int` e o modo precisa ser um texto literal. Sem o modo, vale o `rounding` da política.

Literais: `true`/`false`, inteiros (`12`), decimais (`0.0038`), strings entre aspas duplas (`"prime"`). Não existe literal `uint`, `bytes` nem `null`.

Referências: sempre com namespace. `input.score`, `var.segmento`, `output.taxa`. Nome sem namespace é erro ("use input.<nome>, var.<nome> ou output.<nome>").

## Rejeitado pelo vou (não escreva)

- Macros: `has`, `exists`, `exists_one`, `all`, `map`, `filter` (erro: "construção não suportada: macro de comprehension").
- Métodos: `texto.startsWith(...)`, `lista.size()` (erro: "chamada de método").
- Operador `%` (erro: "operador %").
- Concatenação de texto: `"a" + "b"` é erro (`+` só vale entre números).
- Indexação `a[i]` (erro: "indexação").
- Funções que não estão na lista acima (erro: "função ... não suportada").
- Literais `uint` (`1u`) e `bytes`.
- Identificadores soltos sem namespace.

Se o documento pedir algo desses, traduza para a forma aceita ou pergunte. Ex.: "se o nome começar com A" não existe; pergunte se é um enum.

## Decimais (o que muda em relação ao cel-go)

- Todo número é **decimal exato** (até 34 dígitos), nunca `float`/`double` binário. `0.1 + 0.2 == 0.3` é verdadeiro.
- `int` e `decimal` se misturam; o resultado é `decimal`.
- `/` produz `decimal`. Divisão por zero é erro de avaliação (`evaluation_error`), não infinito.
- **Não há arredondamento intermediário.** Um cálculo como `valor * taxa / 12` fica exato até a saída. Arredonde explicitamente só com `round(x, n[, modo])`.
- **Arredondamento na saída**: depois do flow (e depois do `on_unresolved`, inclusive para defaults), cada output decimal com `scale` é quantizado para exatamente `scale` casas, pelo `rounding` do próprio output ou, se ausente, pelo da política. Ex.: `scale: 2` com valor `3.8` é serializado como `3.80`.
- Modos: `half_up` (meio para cima, longe de zero), `half_even` (banqueiro), `down` (trunca em direção a zero).
- Sem `scale` o valor não é quantizado: sai com as casas que o cálculo produziu. Coloque `scale` em todo output de dinheiro e taxa.

### Quando pedir `round` explícito

Use `round(x, n, modo)` quando o documento manda arredondar **um valor intermediário** que alimenta outra conta (ex.: "a parcela arredondada em centavos entra no cálculo do IOF"). Caso contrário, deixe o arredondamento para a saída, com `scale`.

## Padrões úteis

Faixa numérica com decision table:
```yaml
rules:
  - ["[0.0, 0.5)", 12, 0.30]
  - ["[0.5, 1.0]", 12, 0.18]
```
Intervalo: `[a,b)` inclui `a`, exclui `b`. Use o que o documento diz; se ele usa "até 0,5" sem dizer se inclui, pergunte.

Vírgula decimal do português (`0,5`) **não** é válida: escreva `0.5`.
