## Why

Na POC do motor (`vou-policy-engine-poc`), as políticas e seus arquivos de testes são escritos à mão em YAML/JSON, com apoio apenas do JSON Schema no editor de código. Para o time de políticas trabalhar sem depender de devs, como faz hoje no FICO, é preciso um editor visual simples, no estilo do `jdm-editor` do GoRules.

Avaliamos reaproveitar o `jdm-editor` diretamente e descartamos:
- ele edita outro formato (JDM);
- usa outra linguagem de expressão (Zen expression, não a sintaxe CEL do vou);
- simula com o engine do Zen, o que mostraria resultados diferentes dos que o binário do vou calcula.

Esta change cria um editor próprio. A UX segue a do `jdm-editor`, e o simulador roda **o próprio interpretador do vou compilado para WebAssembly**. Assim, o que o time vê no editor é exatamente o que o binário vai calcular.

## What Changes

- Novo **módulo WASM do vou**: o front-end do compilador (`check`) e o interpretador do IR (oráculo do D2 da change do motor), compilados com `GOOS=js GOARCH=wasm` e expostos ao navegador por uma API estável. As funções são `check`, `decide` e `runTests`.
- Nova **aplicação Angular** (SPA estática, sem backend) para:
  - **criar** uma política nova a partir de um modelo mínimo válido, ou **abrir** um arquivo `.yaml`/`.yml`/`.json` existente;
  - editar metadados, `rounding`, `on_unresolved` e os contratos de `inputs`/`vars`/`outputs` (com `scale`/`rounding` por output);
  - editar o `flow` como uma **lista ordenada de nós**, com reordenação por arrastar, e os editores de `rule`, `decision_table` e `expression`;
  - editar decision tables numa **grade inspirada no `jdm-editor`**: colunas de condição e de resultado, linhas reordenáveis e `hit_policy`;
  - escrever expressões num editor com destaque de sintaxe e autocomplete dos nomes declarados (`input.*`, `var.*`, `output.*`);
  - ver a **validação ao vivo**: erros e avisos vindos do `check` em WASM, ligados ao nó, linha ou campo;
  - usar o **simulador**: formulário de input gerado a partir do contrato, com output, trace e destaque dos nós e linhas da tabela que casaram;
  - gerenciar o **arquivo de testes**: criar ou abrir `<nome>.tests.(yaml|json)`, editar casos, rodar todos no WASM e transformar uma simulação em caso de teste;
  - **salvar** a política e os testes mantendo o formato de origem (YAML continua YAML, JSON continua JSON).

Fora de escopo:
- autenticação, multiusuário e colaboração em tempo real;
- integração com git ou com repositório de políticas;
- disparo de build e deploy;
- import/export de Excel;
- canvas de grafo livre (o flow do vou é sequencial);
- histórico e diff de versões.

## Capabilities

### New Capabilities
- `vou-wasm`: o módulo WebAssembly do vou. Cobre build, API exposta (`check`, `decide`, `runTests`), formato das respostas e garantia de mesma semântica do compilador e do interpretador.
- `policy-editor`: a aplicação de edição. Cobre criar e abrir arquivos, editar contratos, flow e nós, a grade de decision table, o editor de expressões, a validação ao vivo e o salvamento preservando o formato.
- `editor-simulator`: simulação e testes no editor. Cobre o formulário de input, a execução via WASM, a exibição de output e trace, o destaque visual, o arquivo de testes e a criação de caso a partir de uma simulação.

### Modified Capabilities
<!-- Nenhuma. As capacidades da change vou-policy-engine-poc ainda não foram arquivadas em openspec/specs/; esta change depende delas, mas não altera seus requisitos. -->

## Impact

- **Depende de `vou-policy-engine-poc`**: JSON Schemas `schema/policy.v1.json` e `schema/tests.v1.json`, os pacotes `internal/policy`, `internal/expr`, `internal/analysis` e `internal/ir` (interpretador) e o `runtime/`. Esses pacotes precisam compilar para `js/wasm`, ou seja, sem CGO e sem chamadas de sistema incompatíveis.
- Novos diretórios: `cmd/vou-wasm/` (entrypoint WASM) e `editor/` (projeto Angular).
- Novas dependências de frontend: Angular, Angular CDK/Material, CodeMirror 6, e a lib `yaml` (eemeli) para preservar comentários em YAML. Não haverá validador de JSON Schema próprio no frontend: toda validação vem do WASM, para existir uma única fonte de verdade.
- Nenhum impacto em runtime de produção. O editor é uma ferramenta de autoria estática.
