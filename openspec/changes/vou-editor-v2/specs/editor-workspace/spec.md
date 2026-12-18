## ADDED Requirements

### Requirement: Estrutura da tela com política aberta
Com uma política aberta, o editor SHALL organizar a tela em três colunas sob uma barra superior:
- uma **sidebar** com o produto e a versão da política, as seções (Contrato, Flow, Testes, Código, Syntax helper) e, na seção Flow, o pipeline;
- a **área do conteúdo** da seção ativa (na seção Flow, o editor do nó selecionado);
- o **inspector de simulação**, à direita.

O inspector MUST estar visível em todas as seções que editam a política e MUST poder ser recolhido pelo usuário. A escolha de recolher MUST ser lembrada entre sessões. O editor MUST NOT reservar altura fixa para painéis sem conteúdo. A tela MUST funcionar sem rolagem horizontal da página em 1024px de largura.

#### Scenario: Tela do Flow
- **WHEN** o usuário abre `credito-pessoal` e seleciona o nó `grade_taxa`
- **THEN** a sidebar mostra `credito-pessoal`, `v2026.10.1` e o pipeline com 6 nós, o centro mostra a grade de `grade_taxa` e o inspector mostra o formulário de simulação

#### Scenario: Recolher o inspector
- **WHEN** o usuário recolhe o inspector e recarrega a página
- **THEN** o inspector continua recolhido e a área do nó ocupa a largura liberada

#### Scenario: Largura mínima
- **WHEN** a janela tem 1024px de largura
- **THEN** a página não rola na horizontal, e só a grade da tabela rola dentro do seu container quando as colunas não cabem

### Requirement: Barra superior
A barra superior SHALL mostrar, da esquerda para a direita:
- o nome do arquivo da política com um ponto de "não salvo" quando há alterações;
- o breadcrumb da seção ou do nó selecionado;
- o badge de problemas;
- o badge de testes (quando há arquivo de testes aberto);
- o botão **Salvar** como ação primária.

Ações de arquivo menos frequentes (nova política, abrir, abrir/criar/salvar testes) MUST ficar num menu de arquivo, e cada ação MUST aparecer em um único lugar da tela. Os atalhos ⌘S/Ctrl+S (salvar), ⌘O/Ctrl+O (abrir) e ⌘N/Ctrl+N (nova) MUST funcionar.

#### Scenario: Ação única
- **WHEN** a política e o arquivo de testes estão abertos
- **THEN** "Salvar testes" aparece só no menu de arquivo, e não também na barra ou na seção Testes

#### Scenario: Salvar por atalho
- **WHEN** há alterações não salvas e o usuário pressiona ⌘S
- **THEN** a política é salva como pelo botão Salvar, e o ponto de "não salvo" some

### Requirement: Badge e painel de problemas
O badge de problemas SHALL mostrar "Sem problemas" (tom de sucesso, com ícone) quando o `check` não tem diagnósticos. Quando há diagnósticos, ele MUST mostrar a contagem de erros e de avisos no tom correspondente. Clicar no badge, ou usar ⌘J/Ctrl+J, MUST abrir um painel recolhível com a lista de diagnósticos. O painel:
- MUST NOT ocupar espaço quando fechado;
- MUST abrir com a altura do seu conteúdo, até um máximo;
- MUST poder ser redimensionado.

Contagens iguais a zero MUST NOT ser exibidas em cor de erro ou de aviso.

#### Scenario: Sem diagnósticos
- **WHEN** a política não tem erros nem avisos
- **THEN** a barra mostra "Sem problemas" em verde, e nenhum painel de problemas ocupa a tela

#### Scenario: Erro aparece
- **WHEN** uma edição produz 1 erro
- **THEN** o badge passa a "1 erro" em vermelho, e clicar nele abre o painel com o diagnóstico, que continua levando ao nó, à célula ou ao campo

### Requirement: Menu de arquivo
O editor SHALL oferecer um menu de arquivo com: nova política, abrir política, abrir arquivo de testes, novo arquivo de testes e salvar testes. O menu também MUST mostrar o nome e o formato (YAML/JSON) de cada arquivo aberto, e indicar alterações não salvas no arquivo de testes.

#### Scenario: Testes com alterações
- **WHEN** o usuário salva uma simulação como caso de teste
- **THEN** o menu de arquivo indica alterações não salvas em `policy.tests.yaml`, e "Salvar testes" fica habilitado

### Requirement: Seção Contrato
A seção Contrato SHALL reunir:
- os metadados (`product`, `version`, `description`, `rounding`, `on_unresolved`), no topo;
- as tabelas de `inputs`, `vars` e `outputs`, abaixo.

Não existe mais uma seção Metadados separada.

#### Scenario: Metadados no Contrato
- **WHEN** o usuário abre a seção Contrato
- **THEN** os campos de metadados aparecem acima da tabela de inputs

### Requirement: Sistema visual único
O editor SHALL usar:
- um único conjunto de ícones (em vez de glifos Unicode) para ações, tipos de nó e status;
- uma única família de tokens de cor: um acento e cores de status usadas só para status;
- texto de interface com no mínimo 12px;
- fonte monoespaçada só para identificadores, expressões e valores.

Os rótulos da interface MUST estar em português. Termos que são chaves do documento (`when`, `then`, `hit_policy`) podem aparecer como dica, mas não como o rótulo principal.

#### Scenario: Ações de um nó
- **WHEN** o usuário passa o cursor sobre um nó do pipeline
- **THEN** as ações de duplicar e remover aparecem como ícones do mesmo conjunto, com o mesmo tamanho e traço

### Requirement: Acessibilidade dos controles
Todo botão que mostra só um ícone SHALL ter `aria-label` descritivo. Todo estado comunicado por cor (sucesso, erro, aviso, linha casada, passo executado) MUST também ser comunicado por texto ou ícone. Todo controle interativo MUST ser alcançável pelo teclado e mostrar foco visível.

#### Scenario: Linha casada sem cor
- **WHEN** a simulação casa a linha 2 de uma tabela
- **THEN** além do fundo verde, a linha 2 exibe o texto "casou"

#### Scenario: Botão-ícone rotulado
- **WHEN** um leitor de tela alcança o botão de remover do nó `iof`
- **THEN** o botão é anunciado como "Remover nó iof"
