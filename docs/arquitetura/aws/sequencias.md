# Sequências

Os nomes de estado dos diagramas correspondem aos estados das máquinas de referência em [stepfunctions/](stepfunctions/).

## 1. Release (caminho feliz)

```mermaid
sequenceDiagram
  autonumber
  actor Dev as Time de políticas
  participant GH as GitHub (vou-policies)
  participant GA as GitHub Actions
  participant S3 as S3 vou-releases
  participant EB as EventBridge
  participant SF as Step Functions vou-release
  participant DB as DynamoDB registry
  participant CB as CodeBuild
  participant ECR as ECR vou/<p>
  participant ECS as ECS (serviço vou-<p>)
  participant HK as Lambda hook
  participant ALB as ALB interno
  participant SNS as SNS

  Dev->>GH: PR alterando products/credito-pessoal
  GH->>GA: workflow PR
  GA->>GA: vou test + versão alterada + prefixo inexistente no S3
  GA-->>GH: check verde + resumo dos testes
  Dev->>GH: merge na main
  GH->>GA: workflow publish
  GA->>S3: PutObject policy.yaml, policy.tests.yaml (OIDC)
  GA->>S3: PutObject release.json (por último)
  S3->>EB: Object Created releases/credito-pessoal/2026.10.2/release.json
  EB->>SF: StartExecution {bucket, key, versionId}
  SF->>SF: ValidateRelease (Lambda: lê release.json, recalcula sha256, fixa versionIds)
  SF->>DB: Put VERSION#2026.10.2 status=RECEIVED (attribute_not_exists) + EVENT
  SF->>DB: lock CURRENT (lock_owner = execução)
  SF->>DB: status=BUILDING
  SF->>CB: startBuild.sync (versionIds, product, version)
  CB->>S3: GetObject (por versionId)
  CB->>CB: vou build (testes no binário + verificação cruzada) + vou image
  CB->>ECR: push vou/credito-pessoal:2026.10.2
  CB-->>SF: image_digest, tests_passed, compiler_version
  SF->>DB: status=BUILT (image_uri, image_digest, ...)
  SF->>SF: PrepareTaskDefinition (Lambda: clona a task def atual com a nova imagem)
  SF->>DB: status=DEPLOYING (task_definition_arn)
  SF->>ECS: UpdateService (task def nova, estratégia BLUE_GREEN)
  ECS->>ECS: scale-up do green (TG-green)
  ECS->>HK: hook POST_SCALE_UP
  HK->>ALB: GET /policy via :8443 (version + digest)
  HK->>ALB: vou test --target https://credito-pessoal.vou.interno:8443
  HK-->>ECS: SUCCEEDED
  ECS->>ALB: production traffic shift (:443 → TG-green)
  ECS->>ECS: bake time 15 min (alarmes OK)
  ECS->>ECS: desliga o blue
  loop a cada 30s até concluir
    SF->>ECS: DescribeServiceDeployments
  end
  SF->>DB: TransactWrite: 2026.10.2 ACTIVE, 2026.10.1 SUPERSEDED, CURRENT atualizado, lock liberado, EVENT PROMOTED
  SF->>SNS: credito-pessoal 2026.10.2 ACTIVE
```

## 2. Caminhos de falha

Em todos os caminhos de falha a execução: (a) registra o status de falha e o `failure_reason` no `VERSION#` (quando ele existe); (b) grava um `EVENT#`; (c) libera o lock, se o tiver; (d) publica no SNS. O tráfego de produção **nunca** sai do blue.

### 2.1 Digest divergente (`INVALID_RELEASE`)

```mermaid
sequenceDiagram
  participant SF as vou-release
  participant S3 as S3
  participant DB as DynamoDB
  participant SNS as SNS
  SF->>S3: GetObject release.json, policy.*, policy.tests.*
  SF->>SF: sha256(policy) ≠ release.policy_sha256
  SF->>DB: Put EVENT INVALID_RELEASE {esperado, obtido}
  SF->>SNS: INVALID_RELEASE credito-pessoal 2026.10.2
  Note over SF: termina com falha, sem lock, sem build
```

### 2.2 Mesma versão, conteúdo diferente (`VERSION_CONFLICT`) e evento duplicado

```mermaid
sequenceDiagram
  participant SF as vou-release
  participant DB as DynamoDB
  participant SNS as SNS
  SF->>DB: Put VERSION#2026.10.2 IF attribute_not_exists
  DB-->>SF: ConditionalCheckFailed
  SF->>DB: Get VERSION#2026.10.2
  alt policy_sha256 diferente
    SF->>DB: Put EVENT VERSION_CONFLICT
    SF->>SNS: VERSION_CONFLICT
    Note over SF: falha, nada é implantado
  else mesmo sha e status ACTIVE / DEPLOYING / BUILDING
    Note over SF: evento duplicado ou já em processamento → termina com sucesso, sem efeito
  else mesmo sha e status BUILD_FAILED / DEPLOY_FAILED
    Note over SF: reexecução idempotente → segue para o lock e o build
  end
```

### 2.3 Build ou testes reprovados (`BUILD_FAILED`)

```mermaid
sequenceDiagram
  participant SF as vou-release
  participant CB as CodeBuild
  participant DB as DynamoDB
  participant SNS as SNS
  SF->>CB: startBuild.sync
  CB->>CB: vou build → caso "score alto" falhou (exit 1)
  CB-->>SF: FAILED (logs no CloudWatch)
  SF->>DB: status=BUILD_FAILED, failure_reason=tests, logs_url
  SF->>DB: libera o lock + EVENT BUILD_FAILED
  SF->>SNS: BUILD_FAILED + link dos logs
  Note over CB: nenhuma imagem publicada no ECR
```

O exit code 3 da CLI (divergência interna do compilador) também resulta em `BUILD_FAILED`, com `failure_reason=compiler_divergence`. Esse caso deve ser tratado como bug do vou, não da política.

### 2.4 Hook reprovado no green (`DEPLOY_FAILED`)

```mermaid
sequenceDiagram
  participant SF as vou-release
  participant ECS as ECS
  participant HK as Lambda hook
  participant DB as DynamoDB
  participant SNS as SNS
  SF->>ECS: UpdateService (BLUE_GREEN)
  ECS->>HK: POST_SCALE_UP
  HK->>HK: GET /policy → digest diferente, ou caso de teste falhou
  HK-->>ECS: FAILED
  ECS->>ECS: rollback do deployment (green removido, blue intacto)
  SF->>ECS: DescribeServiceDeployments → ROLLBACK_SUCCESSFUL
  SF->>DB: status=DEPLOY_FAILED, failure_reason=hook + EVENT + libera o lock
  SF->>SNS: DEPLOY_FAILED (hook)
```

### 2.5 Alarme durante o bake time (`DEPLOY_FAILED`)

```mermaid
sequenceDiagram
  participant ECS as ECS
  participant CW as CloudWatch
  participant SF as vou-release
  participant DB as DynamoDB
  participant SNS as SNS
  ECS->>ECS: tráfego de produção no green, bake time em curso
  CW-->>ECS: alarme vou-credito-pessoal-p99 em ALARM
  ECS->>ECS: tráfego volta ao blue, green é removido
  SF->>ECS: DescribeServiceDeployments → ROLLBACK_SUCCESSFUL
  SF->>DB: status=DEPLOY_FAILED, failure_reason=alarm:<nome> + EVENT + libera o lock
  SF->>SNS: DEPLOY_FAILED (alarme)
```

### 2.6 Lock ocupado (`LOCK_TIMEOUT`)

```mermaid
sequenceDiagram
  participant SF2 as vou-release (2026.10.3)
  participant DB as DynamoDB
  participant SNS as SNS
  loop a cada 30s, até 30 min
    SF2->>DB: UpdateItem CURRENT SET lock_owner IF livre ou expirado
    DB-->>SF2: ConditionalCheckFailed (2026.10.2 em deploy)
  end
  SF2->>DB: EVENT LOCK_TIMEOUT (VERSION# fica RECEIVED)
  SF2->>SNS: LOCK_TIMEOUT
  Note over SF2: reprocessar = regravar o mesmo release.json (idempotente)
```

## 3. Rollback por flag

```mermaid
sequenceDiagram
  autonumber
  actor Op as Operador (vou-rollback-operator)
  participant DB as DynamoDB registry
  participant LT as Lambda rollback-trigger
  participant SR as Step Functions vou-rollback
  participant ECS as ECS
  participant HK as Lambda hook
  participant SNS as SNS

  Op->>DB: UpdateItem CURRENT SET rollback_requested=true, rollback_reason, rollback_requested_by
  DB->>LT: Stream MODIFY (false → true)
  LT->>SR: StartExecution {product}
  SR->>DB: Put EVENT ROLLBACK_REQUESTED
  SR->>SR: PrepareRollback (Lambda: lê CURRENT, VERSION# de current e previous)
  alt sem previous_version, ou a imagem anterior não existe no ECR
    SR->>DB: rollback_requested=false + EVENT ROLLBACK_REJECTED (no_previous / image_missing)
    SR->>SNS: ROLLBACK_REJECTED
  else lock ocupado (deploy em andamento)
    SR->>DB: rollback_requested=false + EVENT ROLLBACK_REJECTED (deployment_in_progress)
    SR->>SNS: ROLLBACK_REJECTED. Falhas do deploy em curso são cobertas pelo rollback automático do ECS.
  else elegível
    SR->>DB: adquire o lock (sem retry)
    SR->>ECS: UpdateService (task_definition_arn da previous_version, BLUE_GREEN)
    ECS->>HK: POST_SCALE_UP → testes da versão anterior contra o green
    HK-->>ECS: SUCCEEDED
    ECS->>ECS: shift + bake time (pode ser menor no rollback)
    SR->>ECS: DescribeServiceDeployments → SUCCESSFUL
    SR->>DB: TransactWrite: atual ROLLED_BACK, anterior ACTIVE, CURRENT (current, previous, flag=false), lock liberado, EVENT ROLLBACK_COMPLETED
    SR->>DB: Put EVENT DRIFT_DETECTED {main ainda em <versão revertida>}
    SR->>SNS: ROLLBACK_COMPLETED + alerta de drift: abrir PR de revert no vou-policies
  end
```

Observações:
- **O hook usa o arquivo de testes da versão alvo.** Ele lê `s3_tests_key` e `s3_tests_version_id` do `VERSION#` da versão anterior.
- **Se o rollback falhar** (hook ou alarme), o ECS mantém a versão atual. O workflow registra `ROLLBACK_FAILED`, zera a flag e notifica.
- **Drift:** depois de um rollback, a `main` do GitHub ainda descreve a versão revertida. O realinhamento está no [runbook](runbook.md#realinhar-o-github-após-um-rollback).
