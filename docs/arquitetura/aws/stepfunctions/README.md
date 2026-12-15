# Máquinas de estado (referência)

> **Não implantar.** São esboços em ASL (JSONPath) para dar concretude ao desenho. ARNs estão como `<arn>` e alguns campos de API precisam ser validados na implementação.

| Arquivo | Disparo | Resumo |
|---|---|---|
| [vou-release.asl.json](vou-release.asl.json) | EventBridge: `Object Created` em `releases/*/*/release.json` | valida → registra → lock → CodeBuild → task definition → `UpdateService` (blue/green) → polling → promoção transacional → SNS |
| [vou-rollback.asl.json](vou-rollback.asl.json) | Lambda `rollback-trigger` (DynamoDB Streams) | elegibilidade → lock (sem retry) → `UpdateService` com a task definition anterior → polling → transação de rollback + drift → SNS |

## Lambdas auxiliares

| Lambda | Usada em | Função |
|---|---|---|
| `vou-validate-release` | release | Lê o `release.json` (por `versionId`), valida o schema, recalcula os sha256, fixa os `versionId`s de policy e tests, calcula `lock_expires_at` (agora + 45 min). Lança `InvalidRelease`. |
| `vou-registry-event` | ambas | Grava um `EVENT#` e, opcionalmente, zera `rollback_requested` e/ou libera o lock (condicionado a `lock_owner = execução`) |
| `vou-registry-transition` | release | Transição condicional de `status` em `VERSION#` (`from` → `to`) + `EVENT#`, opcionalmente liberando o lock |
| `vou-prepare-task-definition` | release | Clona a task definition atual do serviço com a nova imagem (`uri@digest`), registra a revisão e grava `task_definition_arn` + `DEPLOYING` |
| `vou-deployment-status` | ambas | Traduz o service deployment corrente do ECS em `IN_PROGRESS`, `SUCCESSFUL`, `ROLLBACK_SUCCESSFUL`, `ROLLBACK_FAILED` ou `STOPPED`, mais o motivo (hook ou alarme) |
| `vou-build-promotion` | release | Monta os `TransactItems` de promoção |
| `vou-prepare-rollback` | rollback | Checa elegibilidade e calcula `target`, `new_previous` e `task_definition_arn` da versão alvo |
| `vou-build-rollback-tx` | rollback | Monta os `TransactItems` de rollback, incluindo `DRIFT_DETECTED` |
| `rollback-trigger` | (Streams) | Filtra `false → true` e inicia `vou-rollback` com `product`, `rollback_requested_by`, `rollback_reason` e `lock_expires_at` |
| `vou-bg-hook` | ECS lifecycle hook | Confere `GET /policy` (version e digest) e roda os testes no green via listener de teste (depende da adaptação A8) |

## Pontos a validar na implementação

- **Status do deploy:** campos exatos do status de service deployment do ECS blue/green (`DescribeServices.currentServiceDeployment`, `DescribeServiceDeployments.status`).
- **Polling vs. EventBridge:** se faz sentido trocar o polling de 30s por eventos de deployment do ECS no EventBridge (`.waitForTaskToken`).
- **Dados do CodeBuild:** limites de `ExportedEnvironmentVariables` do CodeBuild para devolver `image_digest` e o resumo dos testes. A alternativa é um `build-result.json` no S3.
- **Lock:** comparação de `lock_expires_at` com `$$.State.EnteredTime`, ambos em ISO 8601 UTC com o mesmo formato, para que a comparação lexicográfica funcione.
