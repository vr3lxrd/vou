# Matriz de IAM

Princípio: cada role tem só as ações e os recursos do seu passo. Os ARNs abaixo usam `<conta>`, `<região>` e `<amb>` (dev/hml/prd).

## Roles

| Role | Assumida por | Permissões (resumo) | Restrições principais |
|---|---|---|---|
| `vou-policy-publisher` | GitHub Actions (OIDC), workflow de publish | `s3:PutObject` em `vou-releases-<amb>/releases/*`; `kms:GenerateDataKey`/`Encrypt` na chave do bucket | Trust: `token.actions.githubusercontent.com`, `aud = sts.amazonaws.com`, `sub = repo:<org>/vou-policies:environment:<amb>` |
| `vou-policy-pr-reader` | GitHub Actions (OIDC), workflow de PR | `s3:ListBucket` com `s3:prefix = releases/*` | Trust: `sub = repo:<org>/vou-policies:pull_request`. Sem leitura de objetos. |
| `vou-release-sfn` | Step Functions `vou-release` | `lambda:InvokeFunction` (Lambdas `vou-*`); `codebuild:StartBuild`, `BatchGetBuilds`; `events:PutTargets`/`PutRule`/`DescribeRule` na regra gerenciada do `.sync`; `ecs:UpdateService` nos serviços `vou-*`; `dynamodb:PutItem`, `GetItem`, `UpdateItem` na tabela; `sns:Publish` | `dynamodb:LeadingKeys` = `PRODUCT#*`. Sem `DeleteItem`. |
| `vou-rollback-sfn` | Step Functions `vou-rollback` | Igual a `vou-release-sfn`, **sem** CodeBuild | Idem |
| `vou-lambda-registry` | Lambdas `vou-registry-*`, `vou-build-*`, `vou-prepare-rollback`, `vou-validate-release` | `dynamodb:GetItem`, `Query`, `PutItem`, `UpdateItem`, `ConditionCheckItem` na tabela; `s3:GetObject`/`GetObjectVersion` em `releases/*`; `ecr:DescribeImages` em `vou/*`; `kms:Decrypt` | Sem `DeleteItem`. A transação de promoção/rollback é executada pela role da SFN. |
| `vou-lambda-deploy` | `vou-prepare-task-definition`, `vou-deployment-status` | `ecs:DescribeServices`, `DescribeTaskDefinition`, `RegisterTaskDefinition`, `ListServiceDeployments`, `DescribeServiceDeployments`; `iam:PassRole` **apenas** para `vou-task-execution` e `vou-task` | `iam:PassedToService = ecs-tasks.amazonaws.com` |
| `vou-codebuild` | CodeBuild `vou-policy-build` | `s3:GetObject`/`GetObjectVersion` em `releases/*`; `ecr:GetAuthorizationToken`; push (`ecr:BatchCheckLayerAvailability`, `InitiateLayerUpload`, `UploadLayerPart`, `CompleteLayerUpload`, `PutImage`) em `vou/*`; pull no pull-through cache; `logs:*` no log group do projeto; `kms:Decrypt` | Sem acesso a ECS e DynamoDB |
| `vou-task-execution` | ECS (agente) | `ecr:GetAuthorizationToken`, pull em `vou/*`; `logs:CreateLogStream`/`PutLogEvents` em `/vou/<product>` | Padrão de task execution role |
| `vou-task` | Container `vou-<product>` | **Nenhuma** permissão AWS hoje (o vou não chama AWS) | Se o log de decisões usar SDK no futuro, conceder só `firehose:PutRecordBatch` |
| `vou-bg-hook` | Lambda hook do ECS (em VPC) | `dynamodb:GetItem` (para ler a versão esperada e as chaves dos testes); `s3:GetObject`/`GetObjectVersion` em `releases/*`; ENIs na VPC (`AWSLambdaVPCAccessExecutionRole`) | Chamada pelo ECS via a role de infraestrutura do blue/green |
| `vou-ecs-bg-infrastructure` | ECS (blue/green nativo) | Gerenciar listeners, regras e target groups do ALB do vou; `lambda:InvokeFunction` em `vou-bg-hook` | Escopo nos ARNs do ALB e dos TGs do vou |
| `vou-rollback-trigger` | Lambda (Streams) | `dynamodb:GetRecords`, `GetShardIterator`, `DescribeStream`, `ListStreams` no stream; `states:StartExecution` em `vou-rollback` | — |
| `vou-audit-archiver` | Lambda/Pipes (Streams → Firehose) | Leitura do stream; `firehose:PutRecordBatch` | — |
| **`vou-rollback-operator`** | Humanos via SSO (grupo restrito) | `dynamodb:GetItem`, `Query` na tabela; `dynamodb:UpdateItem` **apenas** nos atributos de rollback (ver abaixo) | MFA obrigatório; sessão curta |
| `vou-readonly` | Auditores e times | `dynamodb:GetItem`, `Query`; `states:Describe*`, `List*`; leitura de logs e do bucket de auditoria | — |

## Política da `vou-rollback-operator`

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "ReadRegistry",
      "Effect": "Allow",
      "Action": ["dynamodb:GetItem", "dynamodb:Query"],
      "Resource": "arn:aws:dynamodb:<região>:<conta>:table/vou-policy-registry"
    },
    {
      "Sid": "SetRollbackFlagOnly",
      "Effect": "Allow",
      "Action": "dynamodb:UpdateItem",
      "Resource": "arn:aws:dynamodb:<região>:<conta>:table/vou-policy-registry",
      "Condition": {
        "ForAllValues:StringEquals": {
          "dynamodb:Attributes": ["PK", "SK", "rollback_requested", "rollback_reason", "rollback_requested_by"]
        },
        "StringEqualsIfExists": { "dynamodb:ReturnValues": ["NONE", "UPDATED_NEW"] },
        "Bool": { "aws:MultiFactorAuthPresent": "true" }
      }
    }
  ]
}
```

Notas:
- **Escopo da condição:** `dynamodb:Attributes` limita **quais atributos** podem ser escritos, mas não **em qual item**, porque o IAM não filtra pela sort key. Escrever `rollback_requested` num item `VERSION#` não tem efeito: o filtro do Streams só aceita `SK = CURRENT`. Mesmo assim, a escrita aparece no CloudTrail.
- **Valor da flag:** o operador só deve gravar `true`. Gravar `false` não dispara nada. Quem zera a flag é sempre o workflow.
- **Rastreabilidade:** `rollback_requested_by` é preenchido pelo operador, mas a fonte confiável de identidade é o **CloudTrail** (data events da tabela). A Lambda `rollback-trigger` pode cruzar os dois.

## Proteções transversais

| Recurso | Proteção |
|---|---|
| S3 `vou-releases-<amb>` | Bucket policy: nega `PutObject` para qualquer principal ≠ `vou-policy-publisher`; nega `DeleteObject`/`DeleteObjectVersion` ≠ role de administração; nega requisições sem TLS; Block Public Access |
| S3 `vou-audit-<amb>` | Object Lock em modo compliance; só o Firehose escreve |
| DynamoDB | Deletion protection; nenhuma role da aplicação tem `DeleteItem` nem `DeleteTable` |
| ECR `vou/*` | Tags imutáveis; o lifecycle **não** expira imagens de `current`/`previous` (job de limpeza consulta o registro antes de remover) |
| KMS | Uma chave por domínio (releases, registry, logs, auditoria), com key policy listando só as roles acima |
| CloudTrail | Trail da organização + **data events** de `vou-policy-registry` e de `vou-releases-<amb>` |
| SCP (Organizations) | Negar a desativação do CloudTrail e a remoção do Object Lock nas contas do vou |
