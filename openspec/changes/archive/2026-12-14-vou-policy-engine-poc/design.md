## Context

Hoje a precificação roda no FICO DM, um BRMS proprietário em JVM. A pesquisa em `docs/pesquisa/fico-dm-como-regras-sao-definidas.md` mostra que o modelo do FICO se apoia em dois pilares:
- um modelo de dados tipado (BOM);
- metáforas de decisão (ruleset, decision table, tree, scorecard), orquestradas por um decision flow.

O vou replica esse núcleo com um formato aberto (YAML) e compila cada política para um binário dedicado por produto.

Restrições conhecidas:
- p99 < 10ms;
- ~50 TPS por produto e 300 TPS agregados, com tendência de alta;
- políticas mudam pouco, no máximo uma vez a cada 15 dias. Por isso um pipeline de build por mudança é aceitável.

Repositório novo, sem código existente.

## Goals / Non-Goals

**Goals:**
- Formato de política declarativo, tipado e validável, cobrindo os casos de pricing mais comuns: regras, grades (decision tables) e ajustes.
- Detectar erros de política em tempo de build: tipos, nomes, ordem de dependências e tabelas sobrepostas.
- Artefato imutável por produto e versão, auditável via `digest` e `trace`.
- Mostrar que o desempenho atende o SLO com folga.

**Non-Goals:**
- Inferência Rete em runtime, LLM/ML no caminho da decisão e dependência do GoRules Zen.
- Autoria para usuários de negócio (RMA), datas de vigência, champion/challenger, scorecards e nós de modelo.
- Tradutor FICO → vou e shadow mode contra o FICO (fase seguinte).
- Orquestração de deploy em cloud (Kubernetes, IaC). A POC termina na imagem.

## Decisions

### D1. Arquitetura: compilador gera um binário por política

```
 policy.yaml
   │ 1. parse YAML + JSON Schema
   │ 2. resolução de nomes e namespaces
   │ 3. parse CEL → AST → type-check (checker próprio)
   │ 4. análise: atribuição definida, ordem, tabelas
   ▼
 IR (nós tipados, expressões tipadas, tabelas normalizadas em intervalos)
   │ 5a. interpretador de IR (in-process, verificação cruzada interna)
   │ 5b. codegen Go (text/template) → main.go + policy_gen.go
   ▼
 go build (CGO_ENABLED=0) → binário estático → imagem distroless
```

- **Por que codegen e não engine genérico com IR embarcado?** Com mudanças quinzenais, o custo do build é irrelevante. Em troca, o codegen dá:
  - um artefato sem interpretação em runtime;
  - o compilador Go como camada extra de verificação;
  - a imagem como identidade da política.
- **Alternativa considerada:** um engine único carregando IR. É mais simples de manter e tem desempenho também suficiente. Fica como plano B se o codegen se mostrar frágil. O IR é o mesmo nos dois caminhos, então a troca é barata.

### D2. Testes: arquivo separado, executado no binário, com verificação cruzada
O time de políticas entrega dois arquivos por política:

```
politicas/credito-pessoal/
├── policy.json          ← regras            (YAML ou JSON)
└── policy.tests.json    ← casos de teste    (YAML ou JSON, obrigatório)
```

```
 policy + tests ──▶ check ──▶ codegen ──▶ go build (dir temporário)
                                              │
                         ┌────────────────────┴────────────────────┐
                         ▼                                         ▼
           harness chama Decide() do binário        interpretador do IR (in-process)
                         │                                         │
                         └──────────▶ compara com expect ◀─────────┘
                                      e compara um com o outro
                                              │
                   falha de caso ─▶ "teste da política falhou"   (culpa da política)
                   binário ≠ interp ─▶ "divergência interna"     (culpa do compilador)
                   tudo ok ─▶ publica binário/imagem + labels de digest
```

- **Por que separar os arquivos:** os testes podem ter outro autor (QA, risco) e vir de fontes externas, como o log histórico do FICO, chegando a milhares de casos. Separados, o diff da política fica limpo.
- **Por que obrigatório:** nenhuma política chega a artefato sem evidência executável de comportamento.
- **Vínculo com a política:** por `product` e `version`, o que impede rodar testes de uma versão contra outra. O `vou.tests.digest` na imagem registra com quais casos a política foi validada.
- **Harness:** o codegen emite, além do `main`, um `harness` que chama `Decide()` diretamente e devolve JSON por caso, sem passar por HTTP. Isso testa exatamente a lógica que vai para produção, sem a latência de subir um servidor. A camada HTTP é coberta pelos testes de integração do próprio vou.
- **Interpretador como oráculo:** é invisível para o time de políticas. Ele existe para pegar bugs do codegen. O custo de manter duas implementações da semântica é aceitável enquanto a semântica for pequena.
- **Comparação:** decimais são comparados por valor depois do arredondamento de saída (`0.12` = `0.1200`). Outputs não listados no caso são ignorados, o que permite casos focados.

### D3. Expressões: sintaxe CEL, semântica do vou
O CEL não tem tipo decimal. Ele trabalha com `int`, `uint` e `double` e proíbe aritmética entre `int` e `double` sem conversão. Para pricing isso é inaceitável. Por isso:
- **Parse:** usamos o parser do `cel-go` para obter o AST. A sintaxe é conhecida, especificada e não precisamos escrever gramática.
- **Type-check:** usamos um checker próprio sobre o AST, que só aceita o subconjunto definido no spec. Literais numéricos são "número sem tipo" até serem unificados com o contexto (`int` ou `decimal`). Isso permite `input.pa < 12000` com `pa: decimal`.
- **Codegen:** expressões viram código Go nativo sobre o tipo decimal. O binário não depende do `cel-go`.
- **Alternativas consideradas:**
  - `cel-go` completo: não tem decimal;
  - `expr-lang`: também não tem decimal e não é uma especificação;
  - gramática própria: mais trabalho e sintaxe menos conhecida.
- **Consequência:** "CEL" no vou significa *sintaxe CEL*. A documentação MUST deixar claro que a semântica numérica é decimal.

### D4. Decimal, escala e arredondamento
**Por que decimal:** `float64` representa números em base 2 e não guarda 0,1 de forma exata (`0.1 + 0.2 = 0.30000000000000004`). Em pricing isso altera fronteiras de regra e gera diferenças de centavos. O decimal guarda dígitos em base 10, como `BigDecimal`/`NUMERIC`. O GoRules Zen faz o mesmo (todo número é `rust_decimal`, 28 dígitos). O tipo `money` da SRL do FICO é, conceitualmente, decimal mais regras de moeda.

**Biblioteca:** usaremos `github.com/cockroachdb/apd/v3` no compilador e no runtime gerado. Ela dá contexto de precisão e modo de arredondamento explícitos por operação. A alternativa `shopspring/decimal` tem API mais simples, mas controle de contexto menos explícito.

**Não haverá tipo `money`.** Valor em reais e taxa percentual exigem escalas diferentes. Por isso o tipo continua sendo `decimal`, e a semântica de moeda fica declarada por campo:

```yaml
rounding: half_up            # obrigatório na política: half_up | half_even | down
outputs:
  taxa:  { type: decimal, scale: 6 }
  iof:   { type: decimal, scale: 2, rounding: down }   # sobrescreve o da política
```

**Onde arredondar:**
1. **Cálculo intermediário:** precisão total, com contexto de 34 dígitos significativos (decimal128). Esse contexto só afeta divisões não exatas (ex.: 1/3), que são arredondadas no 34º dígito usando o `rounding` da política.
2. **Arredondamento explícito:** `round(x, n[, modo])` dentro da expressão, para quando a regra de negócio exige arredondar no meio do cálculo (ex.: parcela em centavos antes de multiplicar).
3. **Saída:** depois do `on_unresolved`, cada output decimal com `scale` é quantizado para `scale` casas com o modo do output ou da política. O trace registra o antes e o depois quando o valor muda.

**Por que `rounding` é obrigatório e sem default implícito:** half-up (padrão comercial no Brasil), half-even (bancário) e truncamento (comum em cálculo regulatório) dão resultados diferentes em centavos. O modo precisa reproduzir o comportamento do FICO, que ainda não foi confirmado, então nenhum default é seguro. Tornar o campo obrigatório força a decisão na hora de escrever a política.

**JSON:** a entrada é lida com `json.Decoder.UseNumber()`, e o texto do número vira decimal sem passar por `float64`. Na saída, o decimal é escrito como `json.Number` com exatamente `scale` casas (ex.: `0.1200`). Outputs sem `scale` saem com a representação exata do cálculo.
- O JSON é lido com `json.Decoder.UseNumber()`, e o texto do número vira decimal sem passar por `float64`.
- Na saída, o decimal é escrito como `json.Number` com a representação exata.

### D5. Modelo de execução gerado
O código gerado é uma função linear `Decide(in Input) (Output, Trace, error)`:
- **Structs tipadas:** `Input`, `Vars` e `Output`, com flags de "atribuído" para vars e outputs.
- **Nós:** cada nó vira um bloco em ordem. Rule vira `if/else`. Tabela vira uma sequência de `if` por linha, com cada célula já normalizada em comparação de intervalo ou pertencimento a conjunto. Expression vira atribuições.
- **Trace:** é acumulado num slice pré-alocado com capacidade igual ao número de nós.
- **Respostas:** o servidor HTTP (`net/http` da stdlib) faz decode → validação → `Decide` → encode e mapeia os erros para 400/422.

### D6. Análise de tabelas por intervalos
Cada célula é normalizada para um **conjunto de valores** da coluna:
- intervalo (aberto ou fechado) para numéricos;
- conjunto finito para enum, string e bool;
- universo para `-`.

Duas linhas se sobrepõem se, em toda coluna, os conjuntos se interceptam. Uma linha é inalcançável se, em toda coluna, ela está contida no conjunto da mesma coluna de uma única linha anterior. Cobrir a união de várias linhas fica fora da POC, porque exigiria decompor o espaço.

### D7. Atribuição definida e ordem
O flow é sequencial, então a análise é um passe único mantendo o conjunto de nomes definitivamente atribuídos:
- `expression` adiciona seus alvos;
- `rule` adiciona a interseção dos alvos de `then` e `else` (vazia se não houver `else`);
- `decision_table` adiciona seus outputs só se houver uma linha toda `-`.

Ler um nome fora desse conjunto e sem `default` é erro. Se o nome só é escrito por um nó posterior, o erro é específico, "dependência fora de ordem". É isso que vai pegar políticas FICO de modo inferência traduzidas sem reordenação.

**Evolução futura (fora da POC):** um modo `flow: auto`, em que o compilador ordena os nós topologicamente pelo grafo de leitura e escrita e rejeita ciclos. Seria o substituto, em tempo de compilação, do Rete do FICO.

### D8. Layout do repositório

```
cmd/vou/                 CLI (check, test, build, image)
internal/schema/         JSON Schema embutido + validação
internal/policy/         modelo do YAML (structs) + parse
internal/expr/           parse CEL (cel-go parser) + checker próprio
internal/analysis/       atribuição definida, tabelas
internal/ir/             IR + interpretador (oráculo)
internal/codegen/        templates Go + emissão determinística
runtime/                 pacote importado pelo código gerado (decimal, trace, http, validação)
schema/policy.v1.json    JSON Schema da política
schema/tests.v1.json     JSON Schema do arquivo de testes
examples/                políticas de exemplo (inclui a de benchmark)
bench/                   script de carga (ex.: vegeta) + relatório
```

O código gerado importa `runtime/` via `go.mod` com `replace` para o módulo local. Isso mantém o código gerado pequeno e a lógica comum testada uma vez só.

### D9. Imagem
Dockerfile multi-stage: build com `golang:<versão>` e runtime com `gcr.io/distroless/static:nonroot`. Tag `vou-<product>:<version>`, labels `vou.policy.digest=sha256:…` e `vou.tests.digest=sha256:…`. `vou image` invoca `docker build`. Push e deploy ficam fora da POC.

### D10. Decisões tomadas na implementação (não cobertas pelos specs)
- **Input opcional exige `default`:** `required: false` sem `default` é erro, porque o spec não define o que um input ausente significa. O `default` vale para leitura nas expressões.
- **Linhas de tabela numeradas a partir de 0**, no trace (`row`) e nas mensagens de erro.
- **Trace de finalização:** entradas `default` (`defaulted`) e `rounding` (`before`/`after`) usam o id `output.<nome>`, para não colidir com um nó de mesmo nome. Células de tabela retornam `outcome: row` + `row: <índice>`, ou `no_match`.
- **Namespace `var`:** `var` é palavra reservada do CEL, então o compilador reescreve `var.` para um alias antes do parse.
- **Ordem de atribuição:** dentro de `then`, `else` e `set` as atribuições são sequenciais (a seguinte enxerga a anterior). Numa linha de `decision_table`, todas as saídas são avaliadas antes de qualquer atribuição.
- **Vars e outputs com `default`** são inicializados com ele desde o início do flow (leitura permitida); a flag "atribuído" é separada e decide `unresolved`/`defaulted`.
- **Tipos numéricos:** `int` e `decimal` se misturam; `/` sempre produz `decimal`; internamente tudo é decimal (apd, 34 dígitos).
- **Células de tabela:** em colunas de texto/enum o literal pode vir sem aspas; `!=` é aceito em colunas numéricas, enum e bool (não em string); `min`/`max` de inputs são inclusivos.
- **Outras validações adicionais:** `values` só em enum; `min`/`max` só em numéricos; `round` aceita modo apenas como texto literal.
- **Verificação cruzada:** compara a resposta completa (status, output, erro e trace) do binário com a do interpretador, não só os outputs.
- **Artefatos de `vou build -o`:** `vou-<product>`, `src/` (código gerado) e `manifest.json`. O runtime é embutido no compilador e copiado para o módulo gerado; o Dockerfile é emitido junto do código gerado.
- **Códigos de saída da CLI:** 0 ok; 1 política/testes; 2 uso; 3 divergência interna; 4 ambiente.

## Risks / Trade-offs

- [O checker próprio diverge da semântica CEL esperada pelo autor] → Documentar o subconjunto e a semântica decimal. Rejeitar tudo que estiver fora do subconjunto em vez de tentar aproximar.
- [Divergência entre o interpretador (oráculo) e o codegen] → `vou build` roda os testes nos dois. Somar testes de propriedade gerando inputs aleatórios e comparando as saídas.
- [Políticas reais do FICO usam modo inferência] → A POC rejeita dependências fora de ordem com erro claro. O modo `flow: auto` (D7) é o caminho de evolução.
- [Detecção de sobreposição e cobertura é parcial (só por linha única)] → Aceitável na POC. `unique` com sobreposição é sempre detectado, porque a checagem par a par é completa para células de intervalo e conjunto.
- [Um container por produto aumenta o custo operacional] → É uma decisão consciente (isolamento, rollback e auditoria por produto). A imagem é pequena, com poucos MB.
- [Modo ou momento de arredondamento diferente do FICO gera divergência de centavos] → `rounding` é obrigatório e explícito por política e por output, o trace mostra o antes e o depois, e o shadow mode vai expor qualquer diferença.
- [Rejeitar campos de input não declarados quebra clientes que enviam campos extras] → Comportamento estrito na POC. Reavaliar quando houver integração real.

## Migration Plan

Não há migração nesta POC. O FICO segue em produção. Próximos passos depois da POC:
1. tradutor FICO → YAML do vou;
2. shadow mode com comparação de outputs sobre o tráfego ou log histórico;
3. cutover por produto, com rollback trocando a tag da imagem.

## Open Questions

- Algum ruleset das políticas atuais do FICO roda em modo inferência? É isso que decide se `flow: auto` entra no próximo ciclo.
- Qual modo de arredondamento as políticas atuais do FICO usam, com quantas casas por output, e se há arredondamento em etapas intermediárias? É necessário para a paridade em centavos.
- O shadow mode contra o FICO entra como próxima change?
- Os campos de input não declarados devem ser rejeitados (atual) ou ignorados, quando houver integração com clientes reais?
- (Vinda de `vou-aws-architecture`, adaptação A6) O schema da política deve permitir marcar inputs sensíveis (ex.: `sensitive: true`), para que o log de decisões os omita, mascare ou faça hash (LGPD)? Qual o comportamento padrão para inputs não marcados? Ver `docs/arquitetura/aws/adaptacoes-vou.md`.
