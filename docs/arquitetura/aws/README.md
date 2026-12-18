# vou na AWS: desenho de solução

> Status: **proposta**, pendente de revisão com plataforma, segurança e time de políticas.
> Change OpenSpec: [`vou-aws-architecture`](../../../openspec/changes/vou-aws-architecture/).
> Este documento descreve a arquitetura e não altera o código do vou. As adaptações necessárias estão em [adaptacoes-vou.md](adaptacoes-vou.md).

## Contexto

O vou compila uma política (YAML/JSON) e seu arquivo de testes obrigatório num binário Go estático. O binário expõe `POST /decide`, `GET /healthz` e `GET /policy`. O desenho leva esse ciclo para a AWS com pontos de controle:

| Requisito | Como é atendido |
|---|---|
| Políticas criadas e alteradas no GitHub | Repositório `vou-policies`, com PR obrigatório e `vou test` como check |
| GitHub Actions publica no S3 | Workflow de publish via OIDC, gravando em `releases/<product>/<version>/` |
| Gatilho por arquivo novo ou alterado no S3 | EventBridge captura `Object Created` de `*/release.json` |
| Imagem Docker com o código compilado e deploy blue/green | CodeBuild (`vou build` + `vou image`) → ECR → ECS Fargate com blue/green nativo |
| Versão atual registrada no DynamoDB para auditoria | Tabela `vou-policy-registry` (`CURRENT`, `VERSION#`, `EVENT#`) |
| Rollback para a versão anterior por flag | `rollback_requested=true` no item `CURRENT` → Streams → workflow de rollback |

Requisitos não funcionais herdados: p99 < 10ms, cerca de 50 TPS por produto e 300 TPS no agregado (em crescimento), mudanças no máximo quinzenais.

## Visão geral

```
 GitHub vou-policies ──PR: vou test──▶ merge ──publish (OIDC)──▶ S3 vou-releases
                                                                   │ */release.json
                                                                   ▼
                                                              EventBridge
                                                                   │
                                                                   ▼
 DynamoDB vou-policy-registry ◀──────────────── Step Functions vou-release
   │ Streams (rollback_requested)                 ├─ CodeBuild ──▶ ECR vou/<product>
   ▼                                              ├─ ECS blue/green (hook: testes no green)
 Lambda rollback-trigger ──▶ Step Functions        └─ SNS
                             vou-rollback

 consumidores ──▶ Route 53 privado <product>.vou.interno ──▶ ALB interno ──▶ ECS Fargate vou-<product>
```

O diagrama detalhado, com contas, VPC e fluxos numerados, está em [diagramas/arquitetura.md](diagramas/arquitetura.md).

## Componentes por camada

| Camada | Componentes | Responsabilidade |
|---|---|---|
| **Origem** | GitHub `vou-policies`, branch protection, GitHub Actions | Autoria, revisão (PR), `vou test` no PR, checagem de versão nova |
| **Publicação** | GitHub Actions (OIDC) → S3 `vou-releases` (versionado, SSE-KMS) | Gravar política, testes e, por último, o [`release.json`](contratos.md) |
| **Orquestração** | EventBridge, Step Functions (`vou-release`, `vou-rollback`), Lambdas auxiliares, SNS | Validar a release, garantir imutabilidade e idempotência, travar por produto, coordenar build e deploy, notificar |
| **Build** | CodeBuild (modo privilegiado), ECR (tags imutáveis, scan, pull-through cache) | `vou build` (testes no binário e verificação cruzada), `vou image` e push |
| **Execução** | ECS Fargate (1 serviço por produto, ≥ 2 tasks em ≥ 2 AZs), ALB interno, Route 53 privado, ACM | Servir `POST /decide` e fazer o blue/green nativo com hook de testes e bake time |
| **Registro** | DynamoDB `vou-policy-registry` (PITR, Streams, KMS) | Versão atual e anterior, histórico de versões, trilha de auditoria e flag de rollback |
| **Observabilidade** | CloudWatch (logs, métricas, alarmes, dashboards), CloudTrail | Alarmes do bake time, autoscaling, auditoria de acesso |
| **Auditoria de decisões** (sugestão) | CloudWatch Logs → Firehose → S3 → Glue/Athena | Uma linha por decisão: versão, digest, output, trace |

## Documentos

| Documento | Conteúdo |
|---|---|
| [diagramas/arquitetura.md](diagramas/arquitetura.md) | Diagrama de contas, rede e fluxos (Mermaid) |
| [contratos.md](contratos.md) + [release.schema.json](release.schema.json) | Contrato do `release.json` e layout do bucket |
| [modelo-dados-dynamodb.md](modelo-dados-dynamodb.md) | Itens, estados, transações e padrões de acesso |
| [sequencias.md](sequencias.md) | Release, caminhos de falha e rollback |
| [stepfunctions/](stepfunctions/) | ASL de referência de `vou-release` e `vou-rollback` |
| [adr/](adr/) | Decisões de arquitetura (ADRs 0001–0005) |
| [iam.md](iam.md) | Matriz de roles e permissões |
| [rede.md](rede.md) | VPC, subnets, security groups, ALB, DNS, endpoints |
| [consumidores.md](consumidores.md) | Como a API Java (POC) chama o vou: caminho, contrato e configuração do cliente |
| [observabilidade.md](observabilidade.md) | Métricas, alarmes, dashboards |
| [runbook.md](runbook.md) | Rollback, versão ativa, lock órfão, realinhamento com o GitHub |
| [adaptacoes-vou.md](adaptacoes-vou.md) | O que o vou precisa mudar (A1–A12) |

## Specs desta arquitetura

- [policy-release-publishing](../../../openspec/changes/vou-aws-architecture/specs/policy-release-publishing/spec.md)
- [policy-release-orchestration](../../../openspec/changes/vou-aws-architecture/specs/policy-release-orchestration/spec.md)
- [policy-deployment](../../../openspec/changes/vou-aws-architecture/specs/policy-deployment/spec.md)
- [policy-version-registry](../../../openspec/changes/vou-aws-architecture/specs/policy-version-registry/spec.md)

## Questões em aberto

Estão no [design da change](../../../openspec/changes/vou-aws-architecture/design.md#open-questions): IaC padrão (Terraform ou CDK), uso de EKS na empresa, região e residência de dados, conectividade de consumidores fora da VPC (a da POC está decidida no D13: API Java na mesma VPC, via ALB interno), aprovação dupla para rollback, inputs com dados pessoais e retenção dos logs de decisão.
