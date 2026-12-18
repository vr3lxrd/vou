# vou

vou (vdm - vini decision manager) é um motor de decisão declarativo: a política é um arquivo YAML/JSON, o compilador `vou` valida, testa e transforma cada política em um **binário Go estático** (e numa imagem de container) que expõe `POST /decide`.

POC de substituição do FICO DM para precificação. Requisitos: p99 < 10ms, ~300 TPS agregados, políticas que mudam no máximo a cada 15 dias.

**Documentação:** https://vr3lxrd.github.io/vou/ (o que é, arquitetura de deploy e parte técnica) · **Editor:** https://vr3lxrd.github.io/vou/editor/

```
policy.yaml + policy.tests.yaml
   │ vou check   schema → nomes → tipos → atribuição definida → tabelas
   ▼
 IR tipado ──► interpretador (oráculo)
   │
   ▼ codegen Go ──► go build ──► harness executa os testes ──► binário / imagem
```

Requisitos: Go ≥ 1.24 (o código gerado é compilado na sua máquina) e, para `vou image`, Docker.

## Fluxo de build e deploy

```sh
go build -o vou ./cmd/vou

vou check examples/credito-pessoal/policy.json            # valida e analisa
vou test  examples/credito-pessoal/policy.json            # compila e roda os testes no binário gerado
vou build examples/credito-pessoal/policy.json -o out/    # só publica se tudo passar
vou image examples/credito-pessoal/policy.json            # + imagem vou-credito-pessoal:2026.10.1
```

| Comando | O que faz |
|---|---|
| `vou check <policy>` | valida contra o JSON Schema, checa nomes e tipos, faz a análise de atribuição e de tabelas |
| `vou test <policy> [--tests f]` | `check`, gera o código num diretório temporário, compila e executa o arquivo de testes no binário **e** no interpretador |
| `vou build <policy> [--tests f] -o dir` | igual a `test`, e publica em `dir` somente se todos os casos passarem: `vou-<product>` (binário), `src/` (código gerado) e `manifest.json` |
| `vou image <policy> [--tests f] [-o dir]` | `build` + `docker build` multi-stage (golang → `distroless/static:nonroot`), tag `vou-<product>:<version>` e labels `vou.policy.digest` e `vou.tests.digest` |

Códigos de saída: `0` ok; `1` política/testes inválidos ou caso falhando; `2` uso; `3` divergência interna do compilador (binário ≠ interpretador); `4` falha de ambiente (`go build`, `docker`).

Não há deploy na POC: ela termina na imagem. O rollback é trocar a tag da imagem.

## Formato da política

Política e testes são aceitos em `.yaml`, `.yml` ou `.json` (a extensão define o formato; a semântica é a mesma). Campos desconhecidos são rejeitados. Os JSON Schemas estão em [`schema/policy.v1.json`](schema/policy.v1.json) e [`schema/tests.v1.json`](schema/tests.v1.json). Exemplo completo: [`examples/credito-pessoal`](examples/credito-pessoal).

```yaml
apiVersion: vou/v1
kind: Policy
metadata: {product: credito-pessoal, version: "2026.10.1"}
rounding: half_up          # obrigatório: half_up | half_even | down
on_unresolved: default     # obrigatório: default | error
inputs:
  score: {type: decimal, min: 0, max: 1}
  canal: {type: enum, values: [app, loja]}
vars:
  segmento: {type: string}
outputs:
  taxa: {type: decimal, scale: 4, default: 0.18}
  iof:  {type: decimal, scale: 2, rounding: down, default: 0}
flow:
  - id: taxa_base
    type: rule
    when: input.score > 0.6
    then: {output.taxa: 0.12}
    else: {output.taxa: 0.18}
```

- **Tipos:** `bool`, `int`, `decimal`, `string`, `enum` (com `values`). Inputs aceitam `required` (padrão `true`), `min` e `max`; um input opcional (`required: false`) exige `default`. Vars e outputs aceitam `default`.
- **Namespaces:** `input.*` (somente leitura), `var.*` (intermediárias), `output.*` (contrato de saída). Todo nome precisa estar declarado.
- **Flow:** lista de nós executados uma única vez, em ordem. Vários nós podem atribuir o mesmo alvo; vale a última atribuição executada. Dentro de `then`/`else`/`set`, as atribuições são sequenciais (a segunda enxerga a primeira).
- **Valores:** um número, booleano ou texto YAML/JSON vira expressão. Para um literal de texto, escreva as aspas dentro da expressão (`'"prime"'`).

### Nós

| Tipo | Campos | Comportamento |
|---|---|---|
| `rule` | `when` (bool), `then`, `else` (opcional) | aplica `then` se `when` for verdadeiro, senão `else`; sem `else` não atribui nada (`skipped` no trace) |
| `expression` | `set` | aplica todas as atribuições |
| `decision_table` | `hit_policy` (`first`\|`unique`), `inputs`, `outputs`, `rules` | cada linha tem uma célula por input seguida de uma expressão por output; aplica a primeira linha que casa |

Células de condição: `"-"` (qualquer valor), `"> 0.6"` (também `>=`, `<`, `<=`, `==`, `!=`), um literal, um intervalo `"[a, b)"` / `"(a, b]"` etc., ou `"in [a, b]"`. Em colunas de texto/enum o literal pode vir sem aspas (`prime`). As células de saída são expressões. Linhas são numeradas a partir de 0 (`row` no trace e nas mensagens). Recomenda-se citar as células (`"-"`, `"> 0.6"`) por causa do YAML.

### Análise estática (`vou check`)

- **Tipos:** atribuição e operações incompatíveis, `when` não booleano, valor de enum fora de `values`.
- **Atribuição definida:** ler `var.*`/`output.*` que pode não estar atribuído (e sem `default`) é erro. Atribuem definitivamente: `expression`; `rule` com o alvo em `then` **e** `else`; `decision_table` com uma linha toda `-`. Se o nome só é atribuído por um nó posterior, o erro é "dependência fora de ordem" (políticas FICO de modo inferência traduzidas sem reordenar caem aqui).
- **Tabelas:** `unique` com duas linhas que podem casar o mesmo input é erro; em `first`, uma linha totalmente coberta por **uma** linha anterior gera aviso (cobertura por união de várias linhas não é analisada).

### Arquivo de testes (obrigatório)

`<nome>.tests.(yaml|yml|json)` ao lado da política, ou `--tests <arquivo>`. Nenhum candidato, ou mais de um, é erro. Vincula-se à política por `product` e `version`:

```yaml
policy: {product: credito-pessoal, version: "2026.10.1"}
cases:
  - name: prime no app
    input: {score: 0.9, canal: app}
    expect: {output: {taxa: 0.09}}      # ou: expect: {error: unresolved}
```

Os casos devem respeitar o contrato (input válido, outputs declarados e do tipo certo). Decimais são comparados por valor depois do arredondamento de saída (`0.12` = `0.1200`); outputs não listados são ignorados. Cada caso roda no binário gerado e no interpretador; qualquer diferença entre os dois é uma **divergência interna do compilador**, distinta de uma falha de teste da política.

## Expressões: sintaxe CEL, semântica decimal

A sintaxe é a do [CEL](https://github.com/google/cel-spec) (o parser é o do `cel-go`), mas **a semântica numérica não é a do CEL**, que não tem decimal e proíbe misturar `int` e `double`. No vou:

- todo número é **decimal exato** (apd, contexto decimal128 de 34 dígitos); nunca há `float64`. `0.1 + 0.2` é `0.3`;
- literais numéricos são lidos pelo texto, `int` e `decimal` se misturam livremente, e `/` produz sempre `decimal` (divisão por zero é `evaluation_error`);
- o JSON de entrada é lido com `UseNumber` e a saída é escrita com a representação exata.

Subconjunto aceito: literais, `input.x`/`var.x`/`output.x`, `+ - * /`, `== != < <= > >=`, `&& || !`, ternário `c ? a : b`, `x in [literais]` e as funções `min`, `max`, `abs` e `round(x, casas[, modo])`. Todo o resto (macros como `exists`, métodos, `%`, indexação, listas e mapas) é rejeitado com erro indicando o nó. Em CEL `var` é palavra reservada; o vou reescreve `var.` antes do parse.

### Arredondamento

`rounding` (`half_up` 0,125→0,13; `half_even` 0,125→0,12; `down` 0,129→0,12) é **obrigatório** na política, sem default implícito. Outputs decimais podem declarar `scale` (e `rounding` próprio, que exige `scale`).

1. Cálculo intermediário: precisão total (34 dígitos; só divisões inexatas arredondam, com o modo da política).
2. `round(x, n[, "modo"])`: arredondamento explícito no meio do cálculo.
3. Saída: depois do `on_unresolved`, cada output decimal com `scale` é quantizado para exatamente `scale` casas (zeros à direita incluídos); o trace registra antes e depois quando o valor muda.

## Serviço de decisão

Cada binário/imagem atende uma política. Porta via `PORT` (padrão `8080`).

- `POST /decide` — recebe os inputs como objeto JSON.
  - `200` `{"output": {...}, "trace": [...], "policy": {"product","version","digest"}}`
  - `400` `{"error": {"code": "invalid_input", "violations": [{"field","message"}]}}` — campo ausente, tipo errado, fora de `min`/`max`/`values` ou não declarado (todas as violações juntas).
  - `422` `{"error": {"code": "unresolved", "unresolved": [...]}, "trace": [...]}` com `on_unresolved: error`; ou `{"error": {"code": "evaluation_error", "node": "id", "message": "..."}, "trace": [...]}`.
- `GET /healthz`, `GET /policy` (`product`, `version`, `digest` e contratos).

`digest` é o sha256 do arquivo da política. O **trace** lista cada nó executado com `id`, `type`, `outcome` (`then`/`else`/`skipped` em rule; `row` + `row: <índice>` ou `no_match` em tabela; `applied` em expression) e `assignments` (valores antes do arredondamento de saída). Ao final aparecem entradas `default` (`defaulted`) e `rounding` (`before`/`after`) com id `output.<nome>`.

`on_unresolved`: `default` preenche com o `default` do output (todo output precisa declarar um); `error` responde `422`.

## Desempenho

`bench/run.sh [duração]` compila `examples/bench-pricing.yaml` (9 nós, tabela de 50 linhas), sobe o serviço e aplica 300 req/s constantes (taxa aberta, latência medida desde o instante agendado). O último relatório está em [`bench/report.md`](bench/report.md): p99 ≈ 1 ms a 300 RPS.

## Editor de políticas

`editor/` é uma SPA Angular que cria e edita políticas e testes, com validação ao vivo e simulação rodando o próprio código do compilador em WebAssembly. Veja [`editor/README.md`](editor/README.md) (`make wasm` + `cd editor && npm start`).

## Site de documentação

`site/` é o site do GitHub Pages (Vite + React, pré-renderizado), publicado pelo workflow [`pages.yml`](.github/workflows/pages.yml) a cada push em `main` que toque o site, o editor, a documentação ou o código. Os números, versões, ADRs, exemplos e diagramas são lidos do repositório no build, e o build falha se um link para o repositório ou uma âncora não existir.

```sh
make site-deps                 # uma vez: npm ci no editor e no site
make site                      # WASM + editor em /vou/editor/ + site em site/dist
cd site && npm run preview     # http://localhost:4310/vou/
cd site && npx playwright test # acessibilidade (axe, claro e escuro) e fumaça

cd site && npm run dev         # desenvolvimento: http://localhost:4300/vou/
```

O build usa o Chromium do Playwright para renderizar os diagramas Mermaid (`npx playwright install chromium`, uma vez). As demos animadas são cenas do stageshow em `site/src/scenes/`; os pôsteres em `site/public/posters/` saem de `npm run posters`.

## Testes do repositório

```sh
go test ./...
```

Inclui a análise e o compilador (cada cenário dos specs), os testes de integração HTTP (`internal/e2e`) sobre binários realmente compilados e um teste de propriedade que compara o binário gerado com o interpretador em milhares de inputs aleatórios.

## Estrutura

```
cmd/vou/            CLI
internal/schema/    carga YAML/JSON + validação por JSON Schema
internal/policy/    modelo da política + validações semânticas simples
internal/expr/      parse CEL (cel-go), type-checker e células de tabela
internal/ir/        IR tipado + interpretador (oráculo)
internal/analysis/  atribuição definida e análise de tabelas
internal/compile/   pipeline do `vou check`
internal/testfile/  localização, schema e validação dos testes
internal/codegen/   templates Go + Dockerfile (emissão determinística)
internal/runner/    go build do código gerado e execução dos testes
runtime/            pacote copiado para o módulo gerado (decimal, trace, HTTP)
schema/             JSON Schemas
examples/           políticas de exemplo e de benchmark
bench/              script de carga e relatório
```

O código gerado (`policy/policy_gen.go`, `cmd/server`, `cmd/harness`) copia `runtime/` para dentro do módulo gerado, então o build não depende de onde o repositório do vou está.
