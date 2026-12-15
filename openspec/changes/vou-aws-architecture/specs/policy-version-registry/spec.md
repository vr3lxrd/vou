## ADDED Requirements

### Requirement: Tabela de registro de versões
O registro SHALL ser uma tabela DynamoDB `vou-policy-registry` com chave `PK` (`PRODUCT#<product>`) + `SK`, contendo três tipos de item:
- `VERSION#<version>`: um por versão. Guarda `status`, `policy_sha256`, `tests_sha256`, `image_uri`, `image_digest`, `compiler_version`, o resumo dos testes, os dados do git (`git_commit`, `pr_url`, `author`), as chaves e `versionId` do S3, `execution_arn` e os timestamps de cada transição.
- `CURRENT`: um por produto. Guarda `current_version`, `previous_version`, `activation_history` (versões na ordem de ativação, usada para calcular a nova anterior após um rollback), `rollback_requested`, `rollback_reason`, `rollback_requested_by`, `lock_owner`, `lock_expires_at` e `updated_at`.
- `EVENT#<timestamp>#<id>`: eventos de auditoria append-only.

A tabela MUST ter point-in-time recovery, deletion protection, criptografia KMS e Streams com `NEW_AND_OLD_IMAGES`.

#### Scenario: Consulta da versão atual
- **WHEN** um auditor consulta o item `CURRENT` de `credito-pessoal`
- **THEN** ele obtém a versão atual, a anterior e, pelo item `VERSION#` correspondente, o digest, a imagem, o commit e o PR

### Requirement: Estados de uma versão
Uma versão SHALL transitar apenas pelos estados:
- `RECEIVED` → `BUILDING` → `BUILT` → `DEPLOYING` → `ACTIVE`;
- de `ACTIVE`, para `SUPERSEDED` (substituída por uma nova versão) ou `ROLLED_BACK` (revertida por rollback);
- os estados de falha `INVALID_RELEASE`, `VERSION_CONFLICT`, `BUILD_FAILED` e `DEPLOY_FAILED`.

Toda transição MUST ser feita com escrita condicional sobre o estado anterior e gerar um item `EVENT#`.

#### Scenario: Promoção
- **WHEN** o deploy da `2026.10.2` termina com sucesso e a `2026.10.1` era a atual
- **THEN** numa mesma transação, `2026.10.2` vira `ACTIVE`, `2026.10.1` vira `SUPERSEDED`, e `CURRENT` passa a ter `current_version: 2026.10.2` e `previous_version: 2026.10.1`

#### Scenario: Transição inválida
- **WHEN** um processo tenta marcar como `ACTIVE` uma versão em `BUILD_FAILED`
- **THEN** a escrita condicional falha e o estado não muda

### Requirement: Rollback por flag
Gravar `rollback_requested = true` (com `rollback_reason`) no item `CURRENT` de um produto SHALL disparar, via DynamoDB Streams e uma Lambda, o workflow de rollback. O workflow reimplanta a imagem de `previous_version` já existente no ECR, pelo mesmo blue/green e com o mesmo hook de validação, sem rebuild. Ao concluir com sucesso, numa mesma transação:
- a versão revertida vira `ROLLED_BACK`;
- a versão anterior volta a `ACTIVE`;
- `current_version` passa a ser a versão anterior;
- `previous_version` passa a ser a última versão que esteve `ACTIVE` antes dela e não está `ROLLED_BACK`, ou vazio se não houver;
- `rollback_requested` volta a `false`.

#### Scenario: Rollback bem-sucedido
- **WHEN** `CURRENT` de `credito-pessoal` tem `current_version: 2026.10.2` e `previous_version: 2026.10.1`, e alguém grava `rollback_requested: true`
- **THEN** a imagem `2026.10.1` é reimplantada em blue/green, `current_version` vira `2026.10.1`, `2026.10.2` fica `ROLLED_BACK` e a flag volta a `false`

#### Scenario: Sem versão anterior
- **WHEN** a flag é gravada num produto sem `previous_version`
- **THEN** nenhum deploy ocorre, a flag volta a `false` e um evento `ROLLBACK_REJECTED` com o motivo é registrado

#### Scenario: Deploy em andamento
- **WHEN** a flag é gravada enquanto o lock do produto está ocupado por um deploy
- **THEN** o rollback é rejeitado com o evento `ROLLBACK_REJECTED` (motivo `deployment_in_progress`) e a flag volta a `false`. Falhas durante esse deploy são cobertas pelo rollback automático do ECS.

### Requirement: Controle de acesso à flag de rollback
Somente uma role IAM dedicada (`vou-rollback-operator`) SHALL poder alterar os atributos `rollback_requested`, `rollback_reason` e `rollback_requested_by` do item `CURRENT`, usando condições IAM de `dynamodb:Attributes`. Nenhuma outra identidade humana MUST ter escrita na tabela. As alterações MUST ficar registradas em CloudTrail (data events do DynamoDB) e num item `EVENT#` com `rollback_requested_by`.

#### Scenario: Usuário sem permissão
- **WHEN** um usuário sem a role `vou-rollback-operator` tenta gravar a flag
- **THEN** o DynamoDB nega a escrita

### Requirement: Trilha de auditoria
Todo evento relevante (release recebida, build, deploy, promoção, falhas, rollback solicitado, concluído ou rejeitado) SHALL gerar um item `EVENT#`, criado com `attribute_not_exists(SK)`, com produto, versão, tipo, autor ou origem, timestamp e link da execução.

Como o IAM do DynamoDB não restringe por prefixo de sort key, a imutabilidade MUST ser garantida por um arquivo de auditoria:
- todo `INSERT` de `EVENT#` é replicado (Streams → Firehose) para um bucket S3 com Object Lock em modo compliance;
- qualquer `MODIFY` ou `REMOVE` de item `EVENT#` MUST gerar alarme.

#### Scenario: Evento arquivado
- **WHEN** o evento `PROMOTED` de `credito-pessoal` `2026.10.2` é gravado na tabela
- **THEN** uma cópia do evento existe no bucket de auditoria e não pode ser removida antes do fim da retenção

#### Scenario: Tentativa de adulteração
- **WHEN** um item `EVENT#` é alterado na tabela
- **THEN** um alarme é disparado, e o arquivo no S3 mantém o conteúdo original

#### Scenario: Linha do tempo de um produto
- **WHEN** um auditor consulta os itens `EVENT#` de `credito-pessoal` em ordem
- **THEN** ele obtém a sequência completa de releases, deploys e rollbacks, com autores e horários
