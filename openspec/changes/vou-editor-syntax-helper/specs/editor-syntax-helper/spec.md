## ADDED Requirements

### Requirement: Seção Syntax helper na navegação
O editor SHALL oferecer uma seção "Syntax helper" na navegação principal, ao lado de Metadados, Contratos, Flow, Testes e Fonte. A seção MUST estar disponível mesmo sem política aberta, e MUST NOT alterar a política nem os testes.

#### Scenario: Abrir a seção sem política
- **WHEN** o usuário abre o editor sem nenhum arquivo carregado e seleciona "Syntax helper"
- **THEN** o dicionário é exibido e nenhum arquivo é marcado como alterado

#### Scenario: Seção não altera o documento
- **WHEN** o usuário navega pelo dicionário, usa a busca e os filtros
- **THEN** o indicador de alterações não salvas permanece como estava antes da navegação

### Requirement: Dicionário cobre a sintaxe do cel-go v0.32.0
O dicionário SHALL conter uma entrada para cada literal, operador, função built-in e macro do cel-go v0.32.0, com sintaxe, descrição em português e pelo menos um exemplo. A versão do cel-go documentada MUST ser a mesma do `go.mod`.

#### Scenario: Função built-in presente
- **WHEN** o usuário busca `min`
- **THEN** a entrada da função `min` aparece com sintaxe `min(a, b)` e pelo menos um exemplo

#### Scenario: Macro presente com status de rejeição
- **WHEN** o usuário busca `exists`
- **THEN** a entrada da macro `exists` aparece com status "rejeitado pelo vou" e a mensagem de "construção não suportada"

#### Scenario: Cobertura verificada no build
- **WHEN** o teste de cobertura roda e uma função ou macro de `cel.StdLib()` ou `parser.AllMacros` não tem entrada no dicionário
- **THEN** o teste falha indicando o nome que falta

### Requirement: Indicação do que o vou aceita
Cada entrada SHALL indicar se o vou aceita a construção ("aceito pelo vou" ou "rejeitado pelo vou"). Quando o vou se comporta diferente do cel-go, a entrada MUST trazer uma observação explicando a diferença.

#### Scenario: Operador rejeitado
- **WHEN** o usuário consulta o operador `%`
- **THEN** a entrada indica "rejeitado pelo vou" com a mensagem "construção não suportada: operador %" e a observação de que o vou não tem módulo em expressões

#### Scenario: Divergência do cel-go com observação
- **WHEN** o usuário consulta `/` entre dois `int`
- **THEN** a entrada indica que o resultado é `decimal` no vou, com observação de que o cel-go faria divisão inteira

### Requirement: Status dos exemplos vem do compilador
O status "aceito" ou "rejeitado" de cada exemplo SHALL ser igual ao resultado de `expr.Compile` do compilador, verificado por teste automatizado. A aba MUST exibir o valor declarado no dicionário, sem recalculá-lo no navegador.

#### Scenario: Exemplo aceito confere
- **WHEN** o teste de exemplos roda sobre um exemplo declarado como `aceita` que compila sem erro
- **THEN** o teste passa

#### Scenario: Declaração divergente falha o teste
- **WHEN** um exemplo está declarado como `aceita` mas `expr.Compile` retorna erro
- **THEN** o teste falha indicando a entrada e a mensagem do compilador

### Requirement: Seção de decimais
O dicionário SHALL conter uma seção de decimais que explique: o tipo `decimal` com precisão decimal128; que `/` produz `decimal`; que operações mistas de `int` e `decimal` produzem `decimal`; que literais são preservados como texto exato; o papel de `round(x, n[, modo])` e do modo padrão da política; e como `scale` e `rounding` de output definem o valor serializado.

#### Scenario: Literal decimal exato
- **WHEN** o usuário consulta a entrada sobre literais decimais
- **THEN** a aba mostra que `0.1` é tratado como texto exato e não como `double` binário, com exemplo `0.1 + 0.2 == 0.3` marcado como verdadeiro

#### Scenario: Arredondamento com modo explícito
- **WHEN** o usuário consulta `round`
- **THEN** a aba mostra `round(x, 2, "half_even")` como aceito e explica que sem o terceiro argumento vale o modo da política

#### Scenario: Escala do output
- **WHEN** o usuário consulta a entrada sobre `scale`
- **THEN** a aba explica que um output com `scale: 2` é serializado com exatamente duas casas decimais depois do arredondamento

### Requirement: Busca e filtros
A seção SHALL permitir busca por texto livre sobre título, sintaxe e descrição, e filtros por categoria e por status (aceito pelo vou, rejeitado pelo vou). Os filtros MUST combinar entre si e a busca MUST ser sem distinção de maiúsculas e acentos.

#### Scenario: Busca sem acento
- **WHEN** o usuário digita `arredondamento` ou `ARREDONDAMENTO`
- **THEN** as entradas que contêm a palavra são listadas

#### Scenario: Filtros combinados
- **WHEN** o usuário seleciona a categoria "Operadores" e o status "rejeitado pelo vou"
- **THEN** só as entradas de operadores rejeitados pelo vou são listadas

#### Scenario: Nenhum resultado
- **WHEN** a busca não encontra nenhuma entrada
- **THEN** a aba mostra a mensagem "nenhuma entrada encontrada" e mantém os filtros visíveis

### Requirement: Exemplos copiáveis e somente leitura
Cada exemplo SHALL ser exibido com destaque de sintaxe CEL e ter um botão para copiar o texto. Os exemplos MUST NOT ser editáveis na aba nem inseridos automaticamente em uma expressão.

#### Scenario: Copiar exemplo
- **WHEN** o usuário clica em copiar num exemplo
- **THEN** o texto exato do exemplo vai para a área de transferência e nenhum campo do documento muda

#### Scenario: Exemplo não editável
- **WHEN** o usuário clica dentro de um exemplo
- **THEN** o texto não pode ser alterado na aba
