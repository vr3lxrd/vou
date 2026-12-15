# ADR 0002: EventBridge + Step Functions como orquestrador

- **Status:** proposto
- **Data:** 2026-10-23
- **Change:** `vou-aws-architecture` (design D3)

## Contexto
Entre o evento do S3 e a versão ativa existem passos com estado:
- validação de digests;
- imutabilidade da versão;
- lock por produto, com espera e expiração;
- build longo;
- deploy blue/green com bake time de cerca de 15 minutos;
- transação de promoção;
- caminhos de falha que precisam atualizar o registro e liberar o lock.

O rollback por flag reaproveita boa parte desses passos.

## Decisão
Usar o EventBridge como roteador de eventos e o **AWS Step Functions (Standard)** como orquestrador, com duas máquinas: `vou-release` e `vou-rollback` ([stepfunctions/](../stepfunctions/)). As integrações são nativas (`codebuild:startBuild.sync`, `dynamodb:*`, `aws-sdk:ecs:*`, `sns:publish`), com Lambdas pequenas para as regras de domínio.

## Alternativas
| Alternativa | Por que não |
|---|---|
| CodePipeline (fonte S3 + CodeBuild + deploy ECS) | O deploy blue/green do CodePipeline usa o CodeDeploy (modelo anterior ao blue/green nativo do ECS). Lock, imutabilidade, registro no DynamoDB e rollback por flag ficariam em Lambdas externas, e o pipeline viraria só um invólucro. |
| Lambda única | O limite de 15 minutos não cobre build + bake time, e o estado intermediário ficaria implícito |
| Orquestração no GitHub Actions | Exigiria dar ao GitHub permissões de ECR e ECS (ver ADR 0003) |

## Consequências
- ➕ Cada release e rollback é uma execução visual e auditável (o `execution_arn` fica no registro).
- ➕ Retry, catch e espera são declarativos.
- ➖ ASL é verboso, e a lógica de domínio fica dividida entre a ASL e as Lambdas.
- ➖ O polling do status de deploy (30s) custa transições. O custo é desprezível no volume esperado, e a evolução é usar eventos de deployment do ECS.
