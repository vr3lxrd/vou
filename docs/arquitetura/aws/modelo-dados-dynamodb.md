# Modelo de dados: `vou-policy-registry`

Tabela única (single-table), on-demand, com PITR, deletion protection, SSE-KMS (chave dedicada) e Streams `NEW_AND_OLD_IMAGES`.

| Atributo de chave | Tipo | Formato |
|---|---|---|
| `PK` | S | `PRODUCT#<product>` |
| `SK` | S | `CURRENT` \| `VERSION#<version>` \| `EVENT#<iso8601>#<uuid8>` |

## Itens

### `CURRENT` (um por produto)

| Atributo | Tipo | Descrição |
|---|---|---|
| `current_version` | S | Versão `ACTIVE` servindo tráfego |
| `previous_version` | S | Alvo de um rollback. Vazio ou ausente se não houver. |
| `activation_history` | L(S) | Versões na ordem de ativação, da mais recente para a mais antiga (máx. 20). Usado para calcular a nova `previous_version` depois de um rollback. |
| `rollback_requested` | BOOL | **Flag de rollback.** Só a role `vou-rollback-operator` grava `true`. |
| `rollback_reason` | S | Obrigatório junto com a flag |
| `rollback_requested_by` | S | Identidade de quem pediu (ARN da sessão ou e-mail SSO) |
| `lock_owner` | S | `execution_arn` da execução que detém o lock |
| `lock_expires_at` | S | ISO 8601. Lock expirado pode ser tomado por outra execução. |
| `updated_at` | S | ISO 8601 |

### `VERSION#<version>` (um por versão)

| Atributo | Tipo | Descrição |
|---|---|---|
| `status` | S | Ver estados abaixo |
| `policy_sha256`, `tests_sha256` | S | Do `release.json`, já conferidos |
| `s3_policy_key`, `s3_policy_version_id`, `s3_tests_key`, `s3_tests_version_id`, `s3_release_version_id` | S | Ponteiros imutáveis para o conteúdo usado |
| `git_commit`, `git_ref`, `pr_url`, `author`, `approvers`, `publisher_run_url` | S/L | Do `release.json` |
| `image_uri`, `image_digest` | S | Preenchidos em `BUILT` |
| `task_definition_arn` | S | Preenchido em `DEPLOYING`. Reutilizado no rollback. |
| `compiler_version`, `tests_passed`, `tests_failed` | S/N | Saída do build (depende da adaptação A5) |
| `execution_arn` | S | Execução do Step Functions que processou a versão |
| `failure_reason` | S | Preenchido nos estados de falha |
| `received_at`, `built_at`, `deploy_started_at`, `active_at`, `superseded_at`, `rolled_back_at` | S | Timestamps das transições |

### `EVENT#<iso8601>#<uuid8>` (append-only)

| Atributo | Tipo | Descrição |
|---|---|---|
| `type` | S | `RELEASE_RECEIVED`, `INVALID_RELEASE`, `VERSION_CONFLICT`, `BUILD_STARTED`, `BUILD_FAILED`, `BUILT`, `DEPLOY_STARTED`, `DEPLOY_FAILED`, `PROMOTED`, `ROLLBACK_REQUESTED`, `ROLLBACK_REJECTED`, `ROLLBACK_COMPLETED`, `ROLLBACK_FAILED`, `DRIFT_DETECTED`, `LOCK_TIMEOUT` |
| `version` | S | Versão afetada |
| `actor` | S | `release.author`, `rollback_requested_by` ou `system` |
| `detail` | M | Dados específicos do evento |
| `execution_arn` | S | Execução relacionada |

Os itens `EVENT#` são criados com `attribute_not_exists(SK)`, e nenhum código os atualiza.

**Limitação do IAM:** as condições de IAM do DynamoDB cobrem a chave de partição (`dynamodb:LeadingKeys`) e os nomes de atributos (`dynamodb:Attributes`), mas **não o prefixo da sort key**. Uma role com `UpdateItem` na tabela poderia, tecnicamente, alterar um `EVENT#`. Por isso, a garantia de imutabilidade vem do **arquivo de auditoria**:

```
DynamoDB Streams (INSERT com SK begins_with EVENT#)
  → Lambda audit-archiver (ou EventBridge Pipes) → Firehose
  → S3 vou-audit-<ambiente> com Object Lock (modo compliance, retenção conforme regulatório)
```

- **Fonte oficial:** o arquivo no S3 é a fonte oficial para auditoria.
- **Uso dos `EVENT#` na tabela:** consulta operacional rápida.
- **Detecção de adulteração:** o arquivo também recebe os `MODIFY`/`REMOVE` de itens `EVENT#`, que não deveriam existir e geram alarme.

Ver [iam.md](iam.md).

## Estados de uma versão

```mermaid
stateDiagram-v2
  [*] --> RECEIVED
  [*] --> INVALID_RELEASE: digest divergente
  [*] --> VERSION_CONFLICT: mesma versão, outro conteúdo
  RECEIVED --> BUILDING
  BUILDING --> BUILT
  BUILDING --> BUILD_FAILED
  BUILT --> DEPLOYING
  DEPLOYING --> ACTIVE
  DEPLOYING --> DEPLOY_FAILED: hook FAILED / alarme no bake
  ACTIVE --> SUPERSEDED: nova versão promovida
  ACTIVE --> ROLLED_BACK: rollback por flag
  SUPERSEDED --> ACTIVE: alvo de rollback
  BUILD_FAILED --> BUILDING: reexecução idempotente
  DEPLOY_FAILED --> DEPLOYING: reexecução idempotente
```

`INVALID_RELEASE` e `VERSION_CONFLICT` são registrados **como eventos**, sem criar ou alterar o item `VERSION#`. No caso de conflito, o item legítimo continua intacto.

## Transações

### Promoção (`v_new` substitui `v_old`)

```json
{
  "TransactItems": [
    { "Update": {
        "TableName": "vou-policy-registry",
        "Key": { "PK": {"S": "PRODUCT#credito-pessoal"}, "SK": {"S": "VERSION#2026.10.2"} },
        "UpdateExpression": "SET #s = :active, active_at = :now",
        "ConditionExpression": "#s = :deploying",
        "ExpressionAttributeNames": { "#s": "status" },
        "ExpressionAttributeValues": { ":active": {"S": "ACTIVE"}, ":deploying": {"S": "DEPLOYING"}, ":now": {"S": "2026-11-03T14:21:40Z"} } } },
    { "Update": {
        "TableName": "vou-policy-registry",
        "Key": { "PK": {"S": "PRODUCT#credito-pessoal"}, "SK": {"S": "VERSION#2026.10.1"} },
        "UpdateExpression": "SET #s = :superseded, superseded_at = :now",
        "ConditionExpression": "#s = :active",
        "ExpressionAttributeNames": { "#s": "status" },
        "ExpressionAttributeValues": { ":superseded": {"S": "SUPERSEDED"}, ":active": {"S": "ACTIVE"}, ":now": {"S": "2026-11-03T14:21:40Z"} } } },
    { "Update": {
        "TableName": "vou-policy-registry",
        "Key": { "PK": {"S": "PRODUCT#credito-pessoal"}, "SK": {"S": "CURRENT"} },
        "UpdateExpression": "SET current_version = :new, previous_version = :old, activation_history = list_append(:newl, activation_history), updated_at = :now REMOVE lock_owner, lock_expires_at",
        "ConditionExpression": "current_version = :old AND lock_owner = :me",
        "ExpressionAttributeValues": { ":new": {"S": "2026.10.2"}, ":old": {"S": "2026.10.1"}, ":newl": {"L": [{"S": "2026.10.2"}]}, ":me": {"S": "<execution_arn>"}, ":now": {"S": "2026-11-03T14:21:40Z"} } } },
    { "Put": {
        "TableName": "vou-policy-registry",
        "Item": { "PK": {"S": "PRODUCT#credito-pessoal"}, "SK": {"S": "EVENT#2026-11-03T14:21:40Z#a1b2c3d4"}, "type": {"S": "PROMOTED"}, "version": {"S": "2026.10.2"}, "actor": {"S": "system"}, "execution_arn": {"S": "<execution_arn>"} },
        "ConditionExpression": "attribute_not_exists(SK)" } }
  ]
}
```

Na **primeira ativação** de um produto não há `v_old`: o segundo `Update` sai, e o `CURRENT` é criado com `attribute_not_exists(current_version)`.

### Rollback (`v_cur` → `v_prev`)

```
Update VERSION#v_cur   SET status=ROLLED_BACK, rolled_back_at        IF status = ACTIVE
Update VERSION#v_prev  SET status=ACTIVE, active_at                  IF status = SUPERSEDED
Update CURRENT         SET current_version=v_prev,
                           previous_version=<próxima de activation_history após v_prev
                                             que não esteja ROLLED_BACK, ou REMOVE>,
                           rollback_requested=false, updated_at
                       REMOVE lock_owner, lock_expires_at, rollback_reason
                       IF current_version = v_cur AND lock_owner = :me
Put    EVENT#…         type=ROLLBACK_COMPLETED, actor=rollback_requested_by
```

O cálculo da nova `previous_version` é feito pela Lambda `prepare-rollback`, que lê o `activation_history` e o status de cada versão antes da transação.

### Lock por produto

```
UpdateItem CURRENT
  SET lock_owner = :me, lock_expires_at = :now_plus_45m
  IF attribute_not_exists(lock_owner) OR lock_expires_at < :now
```

- **Falha condicional:** o Step Functions tenta de novo a cada 30s, por até 30 minutos, e depois registra `LOCK_TIMEOUT`.
- **Expiração:** são 45 minutos, mais que build + hook + bake time (cerca de 25 minutos).
- **Liberação:** a promoção e o rollback liberam o lock na mesma transação. Os caminhos de falha liberam com `REMOVE lock_owner` condicionado a `lock_owner = :me`.

## Padrões de acesso

| Pergunta | Operação |
|---|---|
| Qual a versão ativa do produto X? | `GetItem PK=PRODUCT#X, SK=CURRENT` |
| Detalhes de uma versão (digest, imagem, PR) | `GetItem PK=PRODUCT#X, SK=VERSION#v` |
| Histórico de versões do produto | `Query PK=PRODUCT#X, SK begins_with VERSION#` |
| Linha do tempo de auditoria | `Query PK=PRODUCT#X, SK begins_with EVENT#` (ordem cronológica) |
| Versão ativa de todos os produtos (dashboard) | `Scan` com filtro `SK = CURRENT`, que é barato porque há um item por produto. Se crescer, usar um GSI esparso `GSI1PK=CURRENT`. |
| Rollback pendente | DynamoDB Streams + filtro de evento da Lambda (`rollback_requested` mudou de `false` para `true`) |

## Filtro do Streams para a Lambda `rollback-trigger`

```json
{
  "Filters": [{
    "Pattern": "{\"eventName\":[\"MODIFY\"],\"dynamodb\":{\"Keys\":{\"SK\":{\"S\":[\"CURRENT\"]}},\"NewImage\":{\"rollback_requested\":{\"BOOL\":[true]}},\"OldImage\":{\"rollback_requested\":{\"BOOL\":[false]}}}}"
  }]
}
```

O `OldImage` tem `rollback_requested=false` porque o item `CURRENT` é sempre criado com `rollback_requested=false`. Com isso, só a transição `false → true` dispara.
