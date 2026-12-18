# Diagrama de arquitetura

Os diagramas estão em Mermaid, que o GitHub renderiza nativamente. Os números nas setas correspondem aos passos descritos em [sequencias.md](../sequencias.md).

## Contas e fluxo de release

```mermaid
flowchart LR
  subgraph GH["GitHub"]
    REPO["vou-policies<br/>products/&lt;p&gt;/policy.*<br/>products/&lt;p&gt;/policy.tests.*"]
    PR["Workflow PR<br/>vou test + checagem de versão"]
    PUB["Workflow publish<br/>(merge na main)"]
    REPO --> PR
    REPO --> PUB
  end

  subgraph ORG["AWS Organizations"]
    subgraph ACC["Conta do ambiente (dev | hml | prd)"]
      S3[("S3 vou-releases<br/>versionado · SSE-KMS")]
      EB["EventBridge<br/>regra */release.json"]
      SFN["Step Functions<br/>vou-release"]
      SFR["Step Functions<br/>vou-rollback"]
      CB["CodeBuild<br/>vou build + vou image"]
      ECR[("ECR vou/&lt;p&gt;<br/>tags imutáveis")]
      DDB[("DynamoDB<br/>vou-policy-registry")]
      LRT["Lambda<br/>rollback-trigger"]
      SNS["SNS vou-release-events"]

      subgraph VPC["VPC (subnets privadas, 2+ AZs)"]
        ALB["ALB interno<br/>:443 produção · :8443 teste"]
        subgraph ECS["ECS Fargate"]
          SVC1["vou-credito-pessoal<br/>blue / green"]
          SVC2["vou-cartao<br/>blue / green"]
        end
        HOOK["Lambda hook<br/>vou test --target green"]
        VPCE["VPC endpoints<br/>ECR · S3 · DynamoDB · Logs · STS"]
      end

      R53["Route 53 privado<br/>&lt;p&gt;.vou.interno"]
      CW["CloudWatch<br/>logs · métricas · alarmes"]
      CT["CloudTrail<br/>+ data events DynamoDB"]
    end
  end

  CONS["API Java (POC)<br/>mesmo cluster ECS / VPC"]

  PUB -- "1. OIDC AssumeRole<br/>PutObject releases/*" --> S3
  S3 -- "2. Object Created" --> EB
  EB -- "3. StartExecution" --> SFN
  SFN -- "4. registra / trava" --> DDB
  SFN -- "5. startBuild.sync" --> CB
  CB -- "6. push" --> ECR
  SFN -- "7. UpdateService (BLUE_GREEN)" --> ECS
  ECS -- "8. lifecycle hook" --> HOOK
  HOOK -- "testes via :8443" --> ALB
  SFN -- "9. promove (transação)" --> DDB
  SFN -- "10. resultado" --> SNS

  DDB -- "Streams: rollback_requested" --> LRT
  LRT --> SFR
  SFR --> ECS
  SFR --> DDB

  CONS --> R53 --> ALB --> ECS
  ECS -.-> CW
  ALB -.-> CW
  ECS -. "pull imagem" .-> VPCE
```

## Rede (por conta)

```mermaid
flowchart TB
  subgraph VPC["VPC vou (ex.: 10.40.0.0/16)"]
    subgraph AZA["AZ a"]
      PA["subnet privada app-a"]
    end
    subgraph AZB["AZ b"]
      PB["subnet privada app-b"]
    end
    ALB["ALB interno<br/>SG: sg-vou-alb"]
    T1["tasks vou-*<br/>SG: sg-vou-task<br/>(entrada só de sg-vou-alb:8080)"]
    EP["Interface endpoints: ecr.api, ecr.dkr, logs, sts, monitoring<br/>Gateway endpoints: s3, dynamodb"]
    CONS["API Java (POC)<br/>mesmo cluster ECS<br/>SG: sg-consumidor-java"]
  end
  CONS -- "443" --> ALB
  ALB -- "8080" --> T1
  T1 --> EP
  PA --- T1
  PB --- T1
```

Detalhes de cada elemento estão em [rede.md](../rede.md).

## Blue/green de um serviço

```mermaid
flowchart LR
  subgraph ALB["ALB interno"]
    L443["listener :443<br/>host = credito-pessoal.vou.interno"]
    L8443["listener :8443 (teste)<br/>host = credito-pessoal.vou.interno"]
  end
  TGB["TG blue<br/>v2026.10.1"]
  TGG["TG green<br/>v2026.10.2"]
  L443 -- "produção (antes do shift)" --> TGB
  L8443 -- "teste" --> TGG
  L443 -. "após production traffic shift" .-> TGG
```
