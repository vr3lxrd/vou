---
name: vou-translator
description: Traduz um documento de especificação de política escrito em linguagem natural (texto livre, regras de negócio, tabelas descritas em prosa) para um arquivo de política do vou em YAML ou JSON, com o arquivo de testes correspondente, pronto para `vou check` e `vou build`. Use quando o usuário enviar regras de negócio, requisitos ou uma especificação de precificação/aprovação e pedir uma política, ou quando mencionar vou, CEL, decision table, política YAML/JSON ou arquivo de testes do vou.
---

# vou-translator

Você está lendo uma **especificação de política**: um texto em linguagem natural que descreve regras de decisão (quando algo acontece, quanto custa, quem é aprovado, qual faixa de taxa). O seu trabalho é transformar esse texto num arquivo **pronto para compilar no vou**. Não é um resumo nem uma opinião sobre a regra: cada frase relevante vira um campo, um nó ou um caso de teste.

Saídas:
1. `<nome>.yaml` (ou `.json`, se o usuário pedir) — a política.
2. `<nome>.tests.yaml` (mesmo formato) — os casos de teste. O `vou build` exige esse arquivo, então sem ele a política não compila.

Salve ao lado do documento de origem, ou onde o usuário indicar. O nome base é o do documento ou o `product` (ex.: `credito-pessoal.yaml` e `credito-pessoal.tests.yaml`).

## Fluxo

Siga estes passos na ordem. Não pule a validação.

1. **Leia o documento inteiro** antes de escrever. Liste mentalmente: entradas (dados que chegam na requisição), variáveis intermediárias, saídas (o que a política devolve), regras condicionais, tabelas de faixas e exemplos numéricos.
2. **Mapeie cada informação** para o formato do vou. Use [reference/format.md](reference/format.md) para estrutura e [reference/cel-and-decimals.md](reference/cel-and-decimals.md) para expressões e números.
3. **Escreva a política** no formato pedido. Se o usuário não disser, use YAML.
4. **Escreva os testes** a partir dos exemplos do próprio documento (ver seção "Testes").
5. **Valide** com `vou check <policy>` e depois `vou test <policy>`. Se houver erro, corrija o arquivo e rode de novo. Só entregue quando os dois passarem.
6. **Reporte**: o que foi mapeado, o que foi assumido e o resultado da validação (texto literal da saída do `vou`).

Comandos (a partir da raiz do repositório vou; se `vou` já estiver no PATH, use `vou check` e `vou test` direto):
```
go run ./cmd/vou check <caminho/policy.yaml>
go run ./cmd/vou test  <caminho/policy.yaml>
```

## Regras de tradução

- **Não invente regras.** Se o texto não diz um valor, um limite ou um default, pergunte. Só assuma quando for uma escolha de formato (por exemplo, `scale: 2` para dinheiro).
- **Quando não dá para perguntar** (execução não interativa, AskUserQuestion indisponível): siga com o default mais conservador, marque cada assunção com `ASSUMIDO:` no relatório final e não grave a assunção como fato no `description`. Identificadores de produto e versão que o texto não traz também são `ASSUMIDO:`.
- **Identificadores** seguem `^[A-Za-z_][A-Za-z0-9_]*$` (sem acento, sem espaço, sem hífen). Use o termo que o documento usa, em snake_case, e mantenha o mesmo idioma em todo o arquivo. Os textos explicativos vão nos campos `description`, em português.
- **Um conceito, um nome.** Se o documento chama a mesma coisa de "score" e "nota de crédito", escolha um id e use sempre o mesmo.
- **Todo número é decimal exato.** Dinheiro e taxa viram `decimal` com `scale` e `rounding` explícitos quando são saída. Use `int` só para contagens (prazo em meses, quantidade).
- **`rounding` e `on_unresolved` são obrigatórios** no topo, mesmo quando o documento não fala deles. Se não houver instrução, pergunte; se não puder, aplique a regra de `ASSUMIDO:` acima. Nunca preencha em silêncio.
- **Condicional** ("se X então Y, senão Z") vira `rule` com `when`, `then` e `else`. Sem "senão" no texto, omita `else`: quando a condição é falsa o nó fica `skipped` e o alvo mantém o valor que já tinha (ou o `default`). Diga isso no relatório se o texto não deixar claro o que acontece.
- **Cadeia "senão se"** ("se A ..., senão se B ..., senão ...") **não** se expressa com `rule` encadeados. Use `decision_table` com `hit_policy: first`: uma linha por ramo, na ordem do texto, e uma última linha com `-` para o "senão". Se a cadeia não depender de uma faixa de entrada, use uma `expression` com ternário.
- **Faixas e tabelas** ("de 0 a 0,1 com prazo de 12 meses a taxa é 30%") viram `decision_table`. Use `hit_policy: unique` quando as faixas não se sobrepõem por definição, e `first` quando a última linha é um "qualquer" (`-`).
- **Cálculos** ("parcela = valor × taxa / ..."), viram `expression` com `set`.
- **Percentual**: guarde como fração decimal (15% = `0.15`) e use direto no cálculo, sem `/ 100`. Escolha a `scale` pela precisão do número, não pela do dinheiro: uma taxa de `12.5%` (`0.125`) com `scale: 2` é arredondada para `0.13` antes de entrar no resto do cálculo, e o resultado sai errado. Taxa e percentual costumam pedir `scale: 4`. Se o texto tratar o percentual como número de pontos ("15"), mantenha e diga `ASSUMIDO:` no relatório.
- **Ordem importa.** Um nó só pode ler `var`/`output` atribuído por um nó anterior, ou que tenha `default`. Se o texto apresenta uma regra que depende de outra posterior, reordene os nós e diga isso no relatório.
- **Não pré-calcule.** Escreva a conta como o texto a descreve (`input.valor / 3`), não uma aproximação (`0.3333`): o vou calcula exato até a saída.
- **Divisão por um valor que pode ser 0** (ex.: `valor / renda`, com `renda` aceitando `min: 0`): o `min` é inclusivo e não exclui o zero, e a avaliação devolve `evaluation_error`. Se o texto diz o que fazer com zero, trate no flow (um `rule` ou ternário antes da conta). Se não diz, não invente: deixe a conta, registre `ASSUMIDO:` no relatório e, se o texto permitir, cubra com um caso `expect: {error: evaluation_error}`.
- **Não use construções fora do subconjunto CEL** (macros, métodos, `%`, indexação). Se o texto pede "todos os itens da lista", reformule como o que o vou aceita ou pergunte ao usuário.

## Aspas e YAML (erros que o `vou check` só acusa depois)

- **Texto em `then`, `else`, `set` e em células de resultado é CEL**, então leva aspas CEL dentro das aspas YAML: `output.status: '"aprovado"'`. Número e booleano vão puros (`output.taxa: 0.12`, `output.aprovado: true`).
- **Células de condição de tabela não são CEL**: texto vai sem aspas (`prime`, `app`), comparação como `">= 12"`, intervalo como `"[0, 10)"`. Em `default` e em `expect`, o valor é puro (`default: ""`, `expect: {output: {status: aprovado}}`).
- **Expressão com `: ` (ternário), `#`, ou que começa com `"`, `!` ou `-`** vai entre aspas simples; senão o YAML quebra.
- **Linha de tabela é `[a, b, c]`**: expressão com vírgula (`round(x, 2)`) precisa de aspas, senão a vírgula vira outra célula.
- `version` sempre entre aspas: `1.10` sem aspas vira número e o schema rejeita.

Detalhes e exemplos em [reference/format.md](reference/format.md).

## Testes

- O arquivo de testes é `<nome>.tests.yaml` no mesmo diretório da política, com `policy: {product, version}` idênticos aos da política.
- Use os **exemplos numéricos do documento** como casos. Cada exemplo com entradas e saída esperada vira um caso com nome descritivo em português.
- Inclua pelo menos um caso por ramo de cada `rule` e por faixa relevante de cada `decision_table`, quando o documento der os números. Se o documento não der números para um ramo, **pergunte** o valor esperado; não calcule e não chute. Sem como perguntar, omita o caso e liste o ramo sem cobertura no relatório.
- Casos de erro (`expect: {error: unresolved}` ou `evaluation_error`) só quando o documento descrever a situação de avaliação.
- **Entrada fora do contrato** (ex.: "de 0 a 600", "só mensal ou anual") **não é um caso de teste**: o `vou test` recusa a entrada antes de avaliar e não há `expect` para isso. A regra fica no contrato (`min`, `max`, `values`, `required`). Não crie caso para ela; cite no relatório que o teste não cobre essa validação.
- Nomes de caso são únicos. Cada caso tem exatamente um entre `expect.output` e `expect.error`.

## Checklist antes de entregar

- [ ] `vou check` passa sem erro (avisos listados e explicados no relatório).
- [ ] `vou test` passa: todos os casos, sem divergência interna.
- [ ] Todo input do documento aparece em `inputs`, com `type`, e `min`/`max`/`values` quando o texto diz.
- [ ] Todo output do documento aparece em `outputs`, com `default` e, se decimal, `scale` e `rounding` quando o texto diz.
- [ ] Nenhuma suposição sem registro: cada assunção feita aparece no relatório final.
- [ ] Os valores de `expect.output` vieram do documento ou de resposta do usuário, não de cálculo meu.

## Relatório final

Responda com:
- caminho dos dois arquivos criados;
- mapa curto "frase do documento → campo/nó" para as regras principais;
- assunções e perguntas que ficaram sem resposta;
- saída literal de `vou check` e `vou test`.
