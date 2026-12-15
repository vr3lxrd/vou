## ADDED Requirements

### Requirement: Repositório de políticas no GitHub
As políticas SHALL ser mantidas num repositório GitHub dedicado, com a estrutura `products/<product>/policy.(yaml|json)` e `products/<product>/policy.tests.(yaml|json)`. O nome do diretório MUST ser igual a `metadata.product` da política. A branch `main` MUST ser protegida: alterações só entram por pull request aprovado e com os checks obrigatórios aprovados.

#### Scenario: Diretório divergente do produto
- **WHEN** um PR adiciona `products/cartao/policy.yaml` com `metadata.product: credito-pessoal`
- **THEN** o check do PR falha indicando a divergência entre diretório e produto

#### Scenario: Push direto bloqueado
- **WHEN** alguém tenta fazer push direto na `main`
- **THEN** o GitHub rejeita o push por causa da proteção de branch

### Requirement: Validação em pull request
Todo PR que altere arquivos em `products/` SHALL disparar um workflow do GitHub Actions que, para cada produto alterado:
- executa `vou test` (que inclui o `check`);
- verifica que `metadata.version` foi alterada em relação à `main`;
- verifica que essa versão ainda não existe no bucket de releases.

O workflow MUST publicar o resumo dos testes como comentário ou summary do PR.

#### Scenario: Testes reprovados
- **WHEN** um PR altera a política de `credito-pessoal` e um caso de teste falha
- **THEN** o check falha e o PR não pode ser mergeado

#### Scenario: Versão não incrementada
- **WHEN** um PR altera regras de `credito-pessoal` sem mudar `metadata.version`
- **THEN** o check falha indicando que a versão precisa mudar

### Requirement: Publicação no S3 após merge
No merge na `main`, um workflow do GitHub Actions SHALL publicar cada produto alterado no bucket de releases. A autenticação MUST ser feita via OIDC (assume role), sem credenciais AWS de longa duração no GitHub. A role MUST ter permissão apenas de escrita no prefixo `releases/` do bucket.

#### Scenario: Publicação autenticada por OIDC
- **WHEN** o PR de `credito-pessoal` versão `2026.10.2` é mergeado
- **THEN** o workflow assume a role de publicação via OIDC e grava os arquivos em `releases/credito-pessoal/2026.10.2/`

### Requirement: Layout do bucket e release.json como gatilho
Cada release SHALL ser gravada em `releases/<product>/<version>/` com:
- `policy.<ext>` e `policy.tests.<ext>`;
- **por último**, `release.json` contendo: `product`, `version`, `policy_file`, `tests_file`, `policy_sha256`, `tests_sha256`, `git_commit`, `git_ref`, `pr_url`, `author`, `published_at` e `publisher_run_url`.

O `release.json` MUST ser o único objeto que dispara o processamento. Uma release sem `release.json` MUST ser ignorada.

#### Scenario: Gatilho único por release
- **WHEN** o workflow grava a política, os testes e o `release.json`
- **THEN** apenas a gravação do `release.json` gera evento de processamento

#### Scenario: Release incompleta
- **WHEN** a publicação falha depois de gravar a política e antes do `release.json`
- **THEN** nenhum processamento é disparado

### Requirement: Configuração do bucket
O bucket de releases SHALL ter:
- versionamento habilitado;
- criptografia SSE-KMS com chave dedicada;
- bloqueio de acesso público;
- notificações para o EventBridge habilitadas;
- política que negue `DeleteObject` e `PutObject` para qualquer principal exceto a role de publicação (escrita) e a de administração (exclusão).

#### Scenario: Sobrescrita preservada
- **WHEN** um objeto em `releases/` é sobrescrito
- **THEN** a versão anterior do objeto continua recuperável pelo versionamento do S3
