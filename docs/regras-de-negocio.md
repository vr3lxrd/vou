# Regras de negócio cobertas pelo vou

## Política
- Arquivo `.yaml`/`.yml`/`.json` (a extensão define o formato); campos desconhecidos são rejeitados; todos os erros estruturais saem de uma vez.
- Obrigatórios: `apiVersion: vou/v1`, `kind: Policy`, `metadata.product`/`version`, ao menos 1 input, 1 output e 1 nó, `on_unresolved` e `rounding`.
- Ids de nós são únicos; nomes não declarados são erro; `input.*` é somente leitura.
- Tipos: `bool`, `int`, `decimal`, `string`, `enum` (exige `values`; `values` só em enum).
- `default` deve ser compatível com o tipo (e pertencer a `values` no enum).
- Input: `required` (padrão `true`); `required: false` exige `default`; `min`/`max` inclusivos e só em numéricos.

## Fluxo e nós
- Nós rodam uma vez, em ordem; o último a atribuir um alvo vence.
- `rule`: `when` bool; aplica `then`, ou `else` se houver; sem `else` fica `skipped`.
- `expression`: aplica todas as atribuições.
- `decision_table`: `first` aplica a 1ª linha que casa, `unique` exige linhas sem sobreposição; sem linha que case, nada é atribuído (`no_match`).
- Células: `-`, comparação (`> >= < <= == !=`), literal, intervalo `[a,b)`, `in [..]`.
- Atribuições em `then`/`else`/`set` são sequenciais; saídas de uma linha de tabela são avaliadas antes de atribuir.

## Análise estática (build)
- Tipos: atribuição ou operação incompatível, `when` não bool, valor fora do enum.
- Ler `var`/`output` possivelmente não atribuído e sem `default` é erro; se só um nó posterior atribui, o erro é "dependência fora de ordem".
- Atribuem definitivamente: `expression`; `rule` com o alvo em `then` e `else`; tabela com linha toda `-`.
- Tabela `unique` com sobreposição: erro. Tabela `first` com linha coberta por uma linha anterior: aviso.
- Só o subconjunto CEL é aceito (sem macros, métodos, `%`, indexação).

## Números e arredondamento
- Todo número é decimal exato (34 dígitos), nunca `float`; `0.1 + 0.2 = 0.3`; `int` e `decimal` se misturam; `/` gera `decimal`; divisão por zero é `evaluation_error`.
- `rounding` obrigatório: `half_up`, `half_even` ou `down`, sem default implícito.
- Output decimal pode ter `scale` (e `rounding` próprio, que exige `scale`); só em decimais.
- Cálculo intermediário sem arredondar, salvo `round(x, n[, modo])`.
- Na saída (após `on_unresolved`, incluindo defaults) o valor é quantizado para exatamente `scale` casas; o trace guarda antes/depois quando muda.

## Outputs não resolvidos
- `on_unresolved: default`: preenche com `default` (todo output precisa declarar) e marca `defaulted`.
- `on_unresolved: error`: `422 unresolved` com a lista e o trace.
- Vars/outputs com `default` já valem esse valor para leitura durante o flow.

## Testes
- Arquivo obrigatório e separado (`--tests` ou `<nome>.tests.(yaml|yml|json)`); ausente ou ambíguo = erro.
- Vinculado por `product` e `version`; nomes de caso únicos; ao menos 1 caso; exatamente um entre `expect.output` e `expect.error`.
- Casos são validados contra o contrato (input válido, outputs declarados e do tipo certo).
- Decimais comparados por valor (`0.12 = 0.1200`); outputs não listados são ignorados.
- Rodam no binário gerado e no interpretador; falha de caso ≠ divergência interna (resposta completa diferente, exit 3).
- Qualquer falha impede a publicação do binário/imagem.

## Serviço
- `POST /decide`: `200` com `output`, `trace` e `policy` (`product`, `version`, `digest` = sha256 do arquivo).
- `400`: todas as violações juntas (ausente, tipo, fora de `min`/`max`/`values`, campo não declarado).
- `422`: `unresolved` ou `evaluation_error` (com id do nó e trace até a falha).
- Mesma entrada, mesma resposta; código gerado é byte a byte determinístico.
- `GET /healthz`, `GET /policy`; porta em `PORT` (padrão 8080).
- Imagem `vou-<product>:<version>` em distroless não-root, com labels `vou.policy.digest` e `vou.tests.digest`.
- Meta de desempenho: p99 < 10 ms a 300 RPS (medido ≈ 1 ms).
