## ADDED Requirements

### Requirement: Testes executados ao vivo
Com um arquivo de testes aberto, o editor SHALL executar `runTests` do WASM automaticamente sempre que a política ou o arquivo de testes mudarem, com o mesmo debounce do `check`. Se a política tiver erros de `check`, os testes MUST NOT rodar, e o status de testes MUST indicar que está bloqueado pelos erros. Execuções que ficarem desatualizadas por uma nova edição MUST ser descartadas: só o resultado mais recente é exibido.

#### Scenario: Edição quebra um caso
- **WHEN** o arquivo de testes tem 6 casos que passam e o usuário muda a célula da linha 2 de `grade_taxa` de `0.10` para `0.095`
- **THEN** sem nenhum clique, o status passa a 5 de 6, e o caso "prime na loja" aparece como reprovado

#### Scenario: Política com erro
- **WHEN** a política passa a ter um erro de `check`
- **THEN** os testes não rodam, e o status de testes indica que está bloqueado por erros de validação

### Requirement: Status de testes na barra superior
A barra superior SHALL exibir o status dos testes como `<aprovados>/<total> testes`: em tom de sucesso quando todos passam, em tom de erro quando algum falha, e neutro enquanto roda ou bloqueado. Clicar no status MUST abrir a seção Testes com o primeiro caso reprovado selecionado, se houver um.

#### Scenario: Ir para o caso reprovado
- **WHEN** o status mostra `5/6 testes` e o usuário clica nele
- **THEN** a seção Testes abre com "prime na loja" selecionado, mostrando o esperado, o obtido e o trace

### Requirement: Casos de teste por nó
No editor de cada nó do flow, o editor SHALL listar os casos de teste cujo trace passou por aquele nó, ou seja, os que têm uma entrada para o `id` do nó com outcome diferente de `skipped`. Cada caso mostra:
- o nome;
- um ícone e um texto de aprovado ou reprovado;
- em decision tables, a linha casada (1-based);
- quando reprovado, o esperado e o obtido dos outputs divergentes.

Clicar num caso MUST abrir esse caso na seção Testes. Quando nenhum caso passa pelo nó, a lista MUST dizer isso e oferecer criar um caso a partir da simulação atual.

#### Scenario: Casos de grade_taxa
- **WHEN** o usuário abre o nó `grade_taxa` com o arquivo de testes de `credito-pessoal`
- **THEN** a lista mostra "prime no app" (linha 1), "prime na loja" (linha 2) e os demais casos que casaram alguma linha, todos aprovados

#### Scenario: Caso reprovado no nó
- **WHEN** "prime na loja" falha porque `taxa` saiu `0.095` em vez de `0.10`
- **THEN** a linha do caso fica com ícone e texto de reprovado e mostra "esperado 0.10 · obtido 0.095"

#### Scenario: Nó sem cobertura
- **WHEN** nenhum caso tem trace no nó `teto_taxa` com outcome diferente de `skipped`
- **THEN** a lista diz que nenhum caso de teste passa por este nó e oferece "Salvar simulação como caso"
