# Observabilidade: métricas, alarmes e dashboards

## Fontes de métricas

| Fonte | Métricas | Disponível |
|---|---|---|
| ALB (`AWS/ApplicationELB`, dimensões `LoadBalancer` + `TargetGroup`) | `TargetResponseTime` (p50/p99), `RequestCount`, `RequestCountPerTarget`, `HTTPCode_Target_2XX/4XX/5XX_Count`, `HTTPCode_ELB_5XX_Count`, `UnHealthyHostCount` | Já, sem mudança no vou |
| ECS (`AWS/ECS`, Container Insights) | CPU, memória, tasks em execução | Já |
| vou via EMF (namespace `Vou`, dimensões `Product`, `Version`) | `Decisions` por `Status` (200/400/422), `Unresolved`, `EvaluationError`, `DecideLatencyMicros` (interna) | Depende das adaptações A6/A7 |
| Step Functions (`AWS/States`) | `ExecutionsFailed`, `ExecutionTime` de `vou-release` e `vou-rollback` | Já |
| DynamoDB Streams / Lambdas | `IteratorAge` do `rollback-trigger` e do `audit-archiver`, erros | Já |

O 422 é o sinal de negócio mais importante: um aumento de `unresolved` indica que a política nova não cobre inputs reais.

## Alarmes por produto

Os alarmes de target group existem para **os dois TGs** do produto (`a` e `b`), porque o green alterna entre eles.

| Alarme | Métrica | Limiar | Avaliação | Participa do bake time? | Ação |
|---|---|---|---|---|---|
| `vou-<p>-<tg>-p99` | `TargetResponseTime` p99 | > 0,010 s | 3 de 5 períodos de 1 min, **mínimo de 100 requisições no período** (metric math: `IF(RequestCount >= 100, p99, 0)`) | **Sim** | Rollback automático no bake; fora dele, SNS |
| `vou-<p>-<tg>-5xx` | `HTTPCode_Target_5XX_Count / RequestCount` | > 0,5% | 2 de 3 períodos de 1 min | **Sim** | Idem |
| `vou-<p>-<tg>-422` | `HTTPCode_Target_4XX_Count / RequestCount` (ou `Vou.Decisions{Status=422}` com A7) | > baseline + 2 p.p. (baseline: média dos últimos 7 dias via anomaly detection) | 3 de 5 períodos de 1 min | **Sim** | Idem |
| `vou-<p>-unhealthy` | `UnHealthyHostCount` | ≥ 1 | 2 de 2 períodos de 1 min | Não (o ECS já trata) | SNS |
| `vou-<p>-tasks-min` | `RunningTaskCount` (Container Insights) | < 2 | 2 de 2 períodos de 1 min | Não | SNS |
| `vou-release-failed` | `ExecutionsFailed` de `vou-release` | ≥ 1 | 1 período de 5 min | Não | SNS + ticket |
| `vou-rollback-executed` | `ExecutionsSucceeded` de `vou-rollback` | ≥ 1 | 1 período de 5 min | Não | SNS: alerta de **drift** com o GitHub |
| `vou-execution-stuck` | Execuções de `vou-release` em `RUNNING` há mais de 60 min (métrica customizada por Lambda agendada, ou `ExecutionTime` p100) | > 3600 s | — | Não | SNS: possível lock órfão |
| `vou-audit-tamper` | `MODIFY`/`REMOVE` em itens `EVENT#` detectados pelo `audit-archiver` | ≥ 1 | 1 período | Não | SNS segurança |
| `vou-streams-lag` | `IteratorAge` de `rollback-trigger` | > 60 s | 3 de 3 períodos | Não | SNS: rollback pode estar atrasado |

**Observações:**
- **Tráfego baixo:** com cerca de 50 TPS são aproximadamente 3.000 requisições por minuto, então o p99 por minuto é estatisticamente estável. O mínimo de 100 requisições protege produtos com tráfego muito baixo ou janelas noturnas.
- **Alarmes do bake time:** os três alarmes marcados como "Sim" são os declarados na configuração de deploy do serviço ECS. Durante o bake time, qualquer um em `ALARM` reverte o tráfego para o blue.

## Dashboards

### `vou-overview` (um por ambiente)
- Tabela de produtos com versão ativa, anterior e data de ativação, alimentada por uma Lambda que lê os itens `CURRENT` (widget customizado).
- p99 e RPS agregados e por produto.
- Execuções de `vou-release` e `vou-rollback` nos últimos 30 dias (sucesso e falha).
- Alarmes em `ALARM`.

### `vou-<product>` (um por produto)
- p50/p99 do `TargetResponseTime`, por TG (mostra o blue e o green durante o deploy).
- RPS e distribuição 2xx/4xx/5xx, e 422 por motivo (`unresolved` × `evaluation_error`, com A7).
- Tasks em execução, CPU e memória.
- Anotações verticais nos momentos de deploy e rollback, vindas dos `EVENT#` (`PROMOTED`, `ROLLBACK_COMPLETED`).
- Link para a consulta do Athena com as decisões recentes do produto (com D10/A6).

## Logs

| Log group | Origem | Retenção sugerida |
|---|---|---|
| `/vou/<product>` | Tasks (stdout). Com A6, uma linha JSON por decisão | 30 dias no CloudWatch; arquivo longo via Firehose → S3 (decisões) |
| `/aws/codebuild/vou-policy-build` | Build | 90 dias |
| `/aws/lambda/vou-*` | Lambdas | 30 dias |
| `/aws/vendedlogs/states/vou-*` | Step Functions (nível `ERROR` + execution data) | 90 dias |
