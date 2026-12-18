## ADDED Requirements

### Requirement: Estrutura da página
O site SHALL ter uma página principal com três tópicos, nesta ordem e com âncoras estáveis:
- **O que é** (`#o-que-e`);
- **Arquitetura de deploy** (`#deploy`);
- **Parte técnica** (`#tecnico`).

Uma barra de navegação fixa no topo MUST levar a cada tópico e indicar o tópico visível. A barra MUST ter links para o repositório no GitHub e para o editor publicado. Todo o texto MUST estar em português do Brasil; nomes de comandos, campos e serviços (`vou check`, `release.json`, Step Functions) ficam no original, em fonte monoespaçada.

#### Scenario: Navegar até um tópico
- **WHEN** o visitante clica em "Arquitetura de deploy" na barra
- **THEN** a página rola até `#deploy`, o endereço passa a terminar em `#deploy`, e o item fica marcado como atual

#### Scenario: Link direto
- **WHEN** alguém abre `https://vr3lxrd.github.io/vou/#tecnico`
- **THEN** a página abre já posicionada na Parte técnica

### Requirement: Tópico "O que é"
O tópico SHALL abrir com o nome do produto, uma frase que diga o que o vou é (motor de decisão declarativo que compila uma política YAML/JSON testada num binário Go estático com `POST /decide`) e a demo do editor v2 feita com o stageshow como destaque visual. Abaixo, o tópico MUST apresentar:
- o ciclo de uso (escrever a política e os testes, `vou check`, `vou test`, `vou build`, `vou image`), com uma animação do stageshow em terminal;
- a lista de features, cada uma com título, uma ou duas frases e, quando houver, um link para a documentação de origem.

As features MUST incluir, no mínimo:
- política declarativa em YAML ou JSON, validada por JSON Schema;
- análise estática (tipos, atribuição definida, dependência fora de ordem, tabelas `unique`/`first`);
- testes obrigatórios e verificação cruzada entre o binário gerado e o interpretador;
- números decimais exatos;
- expressões com sintaxe CEL;
- binário estático e imagem `distroless`;
- trace de cada decisão;
- editor no navegador com validação, simulação e testes ao vivo rodando o próprio compilador em WebAssembly;
- desempenho medido (p99 a 300 RPS, com o valor do relatório de carga).

#### Scenario: Primeira tela
- **WHEN** o visitante abre o site numa tela de 1440 × 900
- **THEN** vê, sem rolar, o nome, a frase de proposta, os botões "Ver no GitHub" e "Abrir o editor" e a demo do editor v2 em movimento

#### Scenario: Feature com origem
- **WHEN** o visitante lê a feature "Decimal exato"
- **THEN** ela explica que `0.1 + 0.2` é `0.3` e não há `float64`, e aponta para a seção do `README.md` sobre expressões

### Requirement: Tópico "Arquitetura de deploy"
O tópico SHALL explicar o caminho de uma política do GitHub até a produção na AWS, a partir de `docs/arquitetura/aws/`. Ele MUST deixar claro que o desenho é uma proposta (mesmo status do documento de origem) e que a POC termina na imagem. O tópico MUST conter:
- uma animação do stageshow do release: merge no repositório de políticas, `release.json` no S3, workflow do Step Functions, build e testes no CodeBuild, imagem no ECR, blue/green no ECS com os testes no green e a versão promovida a `CURRENT` no DynamoDB;
- um diagrama da topologia (contas, VPC, ALB interno, ECS Fargate, endpoints);
- os componentes por camada (origem, publicação, orquestração, build, execução, registro, observabilidade);
- o rollback por flag no DynamoDB;
- os ADRs, com uma linha de decisão cada e link para o arquivo;
- o mapa de adaptações do vou (o que falta no código para esse fluxo), com prioridade.

#### Scenario: Entender o rollback
- **WHEN** o visitante procura como voltar uma versão
- **THEN** encontra que basta gravar `rollback_requested = true` no item `CURRENT` do produto, que o DynamoDB Streams dispara o workflow de rollback e que a imagem anterior é reimplantada pelo mesmo blue/green, sem rebuild

#### Scenario: Status de proposta
- **WHEN** o visitante lê o tópico
- **THEN** um aviso no início diz que a arquitetura é uma proposta pendente de revisão e aponta para `docs/arquitetura/aws/README.md`

### Requirement: Tópico "Parte técnica"
O tópico SHALL explicar como o vou funciona por dentro, em subseções:
- pipeline do compilador: schema → nomes → tipos → atribuição definida → tabelas → IR tipado → codegen Go → `go build` → harness;
- expressões: parser do `cel-go` com semântica decimal própria (apd, decimal128 de 34 dígitos), o subconjunto aceito e o que é rejeitado;
- arredondamento: intermediário, `round()` e de saída;
- interpretador como oráculo, verificação cruzada e teste de propriedade;
- serviço gerado: `POST /decide` com os códigos 200, 400 e 422, `GET /healthz`, `GET /policy`, `digest` e trace;
- containers: o Dockerfile multi-stage (golang → `distroless/static:nonroot`), as labels de digest e os códigos de saída da CLI;
- editor: Angular, `yaml.Document` como fonte, Web Worker com o WASM do compilador (`check`, `decide`, `runTests`);
- desempenho: a metodologia e os números do relatório de carga;
- estrutura do repositório.

Exemplos de código (política, teste, chamada HTTP) MUST vir com destaque de sintaxe e um botão de copiar.

#### Scenario: Exemplo de chamada
- **WHEN** o visitante lê a subseção do serviço gerado
- **THEN** vê um `POST /decide` com o corpo de entrada e a resposta 200 com `output`, `trace` e `policy`, e pode copiar o exemplo

### Requirement: Demos animadas
As demos do stageshow SHALL tocar em loop só quando estiverem visíveis na tela e MUST pausar fora dela. Com `prefers-reduced-motion: reduce`, cada demo MUST mostrar o quadro de pôster parado, sem animação. Em telas com menos de 720 px de largura, MUST ser usado o desenho compacto da demo. Cada demo MUST ter uma descrição em texto do que ela mostra, para leitores de tela.

#### Scenario: Movimento reduzido
- **WHEN** o sistema do visitante pede movimento reduzido
- **THEN** a demo do editor mostra o pôster (teste reprovado, `5/6 testes`) parado, e a descrição em texto continua disponível

#### Scenario: Celular
- **WHEN** o site é aberto numa tela de 390 px
- **THEN** as demos usam o desenho compacto, sem rolagem horizontal da página

### Requirement: Dados sem duplicação
Números e fatos que mudam com o código (resultado do benchmark, versão do Go e do `cel-go`, lista de ADRs) SHALL ser lidos dos arquivos de origem no build (`bench/report.md`, `go.mod`, `docs/arquitetura/aws/adr/`), e não copiados à mão no site.

#### Scenario: Novo relatório de carga
- **WHEN** `bench/report.md` passa a dizer p99 de 0,98 ms e o site é publicado de novo
- **THEN** a feature de desempenho e a subseção de desempenho mostram 0,98 ms

### Requirement: Qualidade visual e acessibilidade
O site SHALL ter tema claro e escuro (segue o sistema, com troca manual lembrada), usar a mesma família visual do editor (acento `#1a5fb4`, neutros frios) e não carregar fontes, scripts ou imagens de terceiros em tempo de execução. Ele MUST ter contraste AA, foco visível, ordem de títulos correta e textos alternativos, e MUST NOT ter violações graves ou críticas no axe.

#### Scenario: Verificação automática
- **WHEN** o teste de acessibilidade roda sobre a página nos temas claro e escuro
- **THEN** não há violações de impacto grave ou crítico
