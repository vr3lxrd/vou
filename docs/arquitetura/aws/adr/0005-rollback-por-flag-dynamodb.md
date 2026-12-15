# ADR 0005: Rollback por flag no DynamoDB

- **Status:** proposto
- **Data:** 2026-10-23
- **Change:** `vou-aws-architecture` (design D6/D7)

## Contexto
O requisito pede rollback "à versão imediatamente anterior por meio de algum switch/flag do DynamoDB", com o versionamento apresentado na auditoria vindo do DynamoDB.

## Decisão
- **Gatilho:** o item `PRODUCT#<p> / CURRENT` tem `rollback_requested` (BOOL). A role `vou-rollback-operator` grava `true` junto com `rollback_reason`.
- **Disparo:** DynamoDB Streams com filtro `false → true` → Lambda `rollback-trigger` → Step Functions `vou-rollback`.
- **Execução:** o workflow reimplanta a **task definition já registrada** da `previous_version` (a imagem continua no ECR, sem rebuild), pelo mesmo blue/green com hook e bake time. Depois, numa transação:
  - a versão atual vira `ROLLED_BACK`;
  - a anterior vira `ACTIVE`;
  - `CURRENT` é atualizado;
  - a flag volta a `false`.
- **"Anterior":** definida pela **ordem de ativação** (`activation_history`), não pela ordenação do rótulo de versão. Rollbacks consecutivos voltam um passo de cada vez, pulando versões `ROLLED_BACK`.
- **Rejeições:** o rollback é rejeitado, com evento `ROLLBACK_REJECTED` e a flag zerada, quando não há versão anterior, a imagem não existe ou há um deploy em andamento. Neste último caso, falhas do deploy em curso já são cobertas pelo rollback automático do ECS.
- **Drift:** todo rollback concluído gera `DRIFT_DETECTED` e um alerta. O realinhamento é feito por PR de revert no GitHub, com versão nova ([runbook](../runbook.md#realinhar-o-github-após-um-rollback)).

## Alternativas
| Alternativa | Por que não |
|---|---|
| Só trocar o tráfego de volta para o blue | Depois do bake time o blue já foi desligado. Só funciona dentro da janela, e ali o rollback por alarme já é automático. |
| Rollback via revert no GitHub (fluxo normal de release) | Mais lento (PR, build, deploy) e não atende o "switch" pedido. Continua sendo o caminho para realinhar depois. |
| API ou CLI própria de rollback | Possível no futuro como interface sobre a mesma flag. A flag no DynamoDB é auditável (CloudTrail + `EVENT#`) e não exige novo serviço. |

## Consequências
- ➕ Rollback em minutos (subir tasks + hook), sem rebuild e com a mesma validação de um deploy normal.
- ➕ Trilha completa: quem pediu, por quê, quando e o resultado.
- ➖ Cria divergência temporária entre o GitHub e a produção, que precisa de processo (alerta + PR de revert).
- ➖ A escrita na flag precisa de IAM fino (condição em `dynamodb:Attributes`) e de CloudTrail com data events.
- ➖ A política de lifecycle do ECR precisa proteger as imagens de `current` e `previous` (ver [iam.md](../iam.md) e [runbook](../runbook.md)).
