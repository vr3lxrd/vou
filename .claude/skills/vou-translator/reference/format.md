# Formato da política e dos testes (vou/v1)

## Conteúdo
- [Política](#política) — campos de topo, tipos, nós
- [Aspas e YAML](#aspas-e-yaml) — quando uma expressão ou texto precisa de aspas
- [Testes](#testes) — arquivo de casos
- [Exemplos prontos no repositório](#exemplos-prontos-no-repositório)

Fonte: `schema/policy.v1.json` e `docs/regras-de-negocio.md`. Em caso de dúvida, o schema e `vou check` mandam.

## Política

```yaml
apiVersion: vou/v1            # obrigatório, const
kind: Policy                  # obrigatório, const
metadata:
  product: credito-pessoal    # obrigatório: ^[a-z0-9][a-z0-9._-]*$
  version: "2026.10.1"        # obrigatório: ^[A-Za-z0-9][A-Za-z0-9._-]*$ (use aspas)
  description: "texto livre"  # opcional
rounding: half_up             # obrigatório: half_up | half_even | down (sem default implícito)
on_unresolved: default        # obrigatório: default | error
inputs:                       # obrigatório, ao menos 1
  score: {type: decimal, min: 0, max: 1}
  canal: {type: enum, values: [app, loja]}
  valor: {type: decimal, min: 0, description: "Valor solicitado em reais"}
  opcional: {type: int, required: false, default: 0}   # required: false exige default
vars:                         # opcional: valores intermediários
  segmento: {type: string}
  parcela: {type: decimal, default: 0}   # default de var já vale para leitura no flow
outputs:                      # obrigatório, ao menos 1; com on_unresolved: default todo output tem default
  taxa: {type: decimal, scale: 4, default: 0.18}
  iof: {type: decimal, scale: 2, rounding: down, default: 0}   # rounding próprio exige scale
  aprovado: {type: bool, default: false}
flow:                         # obrigatório, ao menos 1 nó; roda em ordem
  - id: ...                   # id único: ^[A-Za-z_][A-Za-z0-9_-]*$
    type: rule | decision_table | expression
```

### Tipos
`bool`, `int`, `decimal`, `string`, `enum` (enum exige `values`; `values` só existe em enum).
`scale` e `rounding` de output só valem para `decimal`. `scale` vai de 0 a 34.
`min`/`max` só em numéricos e são inclusivos.

### Nós

**rule** — `when` obrigatório; `then` obrigatório; `else` opcional.
```yaml
- id: taxa_base
  type: rule
  when: input.score > 0.6 || input.pa < 12000
  then:
    output.taxa: 0.12
  else:
    output.taxa: 0.18
```

**expression** — `set` obrigatório; aplica todas as atribuições em ordem.
```yaml
- id: iof
  type: expression
  set:
    output.iof: input.valor * 0.0038
```

**decision_table** — `hit_policy`, `inputs`, `outputs`, `rules` obrigatórios.
- `inputs`: colunas de condição (`input.*`, `var.*` ou `output.*`). Um `var`/`output` só pode ser coluna se tiver `default` ou for atribuído por um nó anterior; dá para misturar tipos (ex.: uma coluna bool e uma faixa decimal na mesma tabela).
- `outputs`: colunas de resultado (`output.*` ou `var.*`).
- `hit_policy: first` aplica a primeira linha que casa; `unique` exige que nenhuma faixa se sobreponha.
- Células de condição: `-` (qualquer), comparação (`> >= < <= == !=` + literal), literal, intervalo `[a,b)` (ou `(a,b]`, etc.), `in [..]`.
- Células de resultado: **sempre CEL**. Número e booleano puros; texto com aspas CEL (`'"x"'` em YAML); cálculo como expressão (`input.x * 2`).
- Sem linha que case: nada é atribuído (`no_match`).
- Célula de condição bool: `true` ou `false` sem aspas.

```yaml
- id: grade_taxa
  type: decision_table
  hit_policy: first
  inputs: [var.segmento, input.canal]
  outputs: [output.taxa]
  rules:
    - [prime, app, 0.09]
    - [prime, "-", 0.10]
    - ["-", "-", output.taxa]     # mantém o valor atual
```

Atribuições (`then`, `else`, `set`) são `alvo: expressão CEL` (texto leva aspas CEL, ver abaixo). Alvo é `input.`, `var.` ou `output.` (input é somente leitura).

### Análise estática (o que `vou check` aponta)
- Leitura de `var`/`output` não atribuído e sem `default`: erro. Se só um nó posterior atribui: "dependência fora de ordem".
- Tabela `unique` com sobreposição: erro. Linha de tabela `first` coberta por linha anterior: aviso.
- Tipos incompatíveis, `when` que não é bool, valor fora do enum.

## Aspas e YAML

Quatro tipos de lugar, três regras diferentes:

| Onde | Conteúdo | Texto escrito como |
|---|---|---|
| `then` / `else` / `set` | CEL | `'"aprovado"'` |
| célula de resultado da tabela | CEL | `'"aprovado"'` |
| célula de condição da tabela | sintaxe de célula | `aprovado`, `">= 12"`, `"[0, 10)"`, `"in [1, 2]"` |
| `default`, `expect.output`, `input` dos testes | valor puro | `aprovado`, `""` |

Armadilhas verificadas contra `vou check`:
- `output.s: input.canal == "app" ? "A" : "B"` → `YAML inválido: mapping values are not allowed`. Use `'input.canal == "app" ? "A" : "B"'`.
- Linha `["(20, 30)", app, round(input.x, 1)]` → `linha N da tabela tem X células, esperado Y` (a vírgula criou células a mais). Use `"round(input.x, 1)"` entre aspas.
- Célula de resultado `x` sem aspas CEL → `referência "x" sem campo: use input.<nome>, var.<nome> ou output.<nome>`. Use `'"x"'`.
- `version: 1.10` → `metadata.version: got number, want string`. Use `"1.10"`.
- Valores de enum como `yes`, `no`, `on`, `off` funcionam sem aspas em `values` (o parser os trata como texto); aspas continuam seguras.

## Testes

Arquivo separado: `<nome>.tests.yaml` no mesmo diretório da política (ou `--tests`). Ausente ou ambíguo é erro.

```yaml
policy: {product: credito-pessoal, version: "2026.10.1"}   # tem que bater com a política
cases:
  - name: prime no app                                      # único dentro do arquivo
    input: {score: 0.9, pa: 10000, canal: app, valor: 1000}
    expect:
      output: {taxa: 0.09, iof: 3.8, aprovado: true}        # só os outputs listados são comparados
  - name: input fora da faixa
    input: {score: 1.5, pa: 10000, canal: app, valor: 1000}
    expect:
      error: unresolved                                      # ou: evaluation_error
```

Regras dos casos:
- Exatamente um entre `expect.output` e `expect.error`.
- Os inputs são validados contra o contrato (tipo, `min`/`max`, `values`, campos declarados).
- Decimais são comparados por valor: `0.12` e `0.1200` são iguais.
- Outputs não listados são ignorados.
- Ao menos um caso.

## Exemplos prontos no repositório
- `examples/credito-pessoal/policy.json` e `policy.tests.json`
- `examples/credito-pessoal-yaml/policy.yaml` e `policy.tests.yaml`
- `examples/bench-pricing.yaml` e `bench-pricing.tests.yaml` (decision table de 50 linhas com `unique`)
