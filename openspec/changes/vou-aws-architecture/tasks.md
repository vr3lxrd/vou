## 1. Documento de arquitetura

- [x] 1.1 Criar `docs/arquitetura/aws/README.md` com contexto, visão geral (diagrama do D1), componentes por camada (origem, publicação, orquestração, build, execução, registro, observabilidade) e links para os specs desta change
- [x] 1.2 Desenhar o diagrama de arquitetura formal (draw.io ou Mermaid versionado em `docs/arquitetura/aws/diagramas/`) com contas, VPC, subnets, endpoints e fluxos numerados
- [x] 1.3 Documentar o contrato do `release.json`: campos, exemplo e JSON Schema em `docs/arquitetura/aws/release.schema.json`
- [x] 1.4 Documentar o modelo do DynamoDB: itens, atributos, estados e transições, exemplos de `TransactWriteItems` para promoção e rollback, e padrões de acesso

## 2. Fluxos e sequências

- [x] 2.1 Diagrama de sequência da release feliz: merge → S3 → EventBridge → Step Functions → CodeBuild → ECR → ECS blue/green (hook, shift, bake) → promoção → SNS
- [x] 2.2 Diagramas dos caminhos de falha: digest divergente, `VERSION_CONFLICT`, `BUILD_FAILED`, hook `FAILED`, alarme no bake time e `LOCK_TIMEOUT`
- [x] 2.3 Diagrama de sequência do rollback por flag, incluindo os casos rejeitados (sem anterior, deploy em andamento) e o alerta de drift com o GitHub
- [x] 2.4 Esboçar a máquina de estados do Step Functions (ASL de referência, sem deploy) para `vou-release` e `vou-rollback`

## 3. Decisões (ADRs)

- [x] 3.1 ADR: `release.json` como gatilho único (D2)
- [x] 3.2 ADR: EventBridge + Step Functions contra CodePipeline (D3)
- [x] 3.3 ADR: build na AWS (CodeBuild) contra GitHub Actions (D4)
- [x] 3.4 ADR: ECS Fargate com blue/green nativo, com a tabela de alternativas (D5)
- [x] 3.5 ADR: rollback por flag no DynamoDB, semântica de "versão anterior" e tratamento de drift (D6/D7)

## 4. Segurança, rede e operação

- [x] 4.1 Documentar a matriz de IAM: roles (publicação OIDC, Step Functions, CodeBuild, task execution, task, hook Lambda, rollback-trigger, `vou-rollback-operator`) com o mínimo de permissões de cada uma
- [x] 4.2 Documentar a rede: VPC, subnets, security groups, ALB interno com listeners de produção e teste, Route 53 privado e VPC endpoints
- [x] 4.3 Documentar alarmes e dashboards por produto (métricas, limiares, janelas, M de N) e quais alarmes participam do bake time
- [x] 4.4 Escrever o runbook operacional: como acionar o rollback por flag, como verificar a versão ativa, como liberar lock órfão e como realinhar o GitHub após rollback
- [x] 4.5 Documentar a conectividade do consumidor da POC (API Java na mesma VPC e cluster ECS, D13): caminho, security groups e contrato do cliente em `docs/arquitetura/aws/consumidores.md`, e atualizar `rede.md`, o diagrama e o README

## 5. Mapa de adaptações do vou

- [x] 5.1 Consolidar o mapa A1–A12 em `docs/arquitetura/aws/adaptacoes-vou.md`, com prioridade (pré-requisito do pipeline ou evolução) e a change futura sugerida para cada item
- [x] 5.2 Registrar a mudança de schema proposta em A6 (inputs sensíveis) como questão para a change do motor

## 6. Validação do desenho

- [ ] 6.1 Revisar com o time de plataforma/cloud (IaC, contas, rede) e registrar as respostas das questões em aberto do design
- [ ] 6.2 Revisar com segurança (OIDC, IAM, KMS, CloudTrail, LGPD dos logs de decisão)
- [ ] 6.3 Revisar com o time de políticas (fluxo de PR, versão, rollback e drift)
- [ ] 6.4 Atualizar o `design.md` desta change com as decisões tomadas nas revisões
