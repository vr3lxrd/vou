# ADR 0004: ECS Fargate com blue/green nativo do ECS

- **Status:** proposto
- **Data:** 2026-10-23
- **Change:** `vou-aws-architecture` (design D5)

## Contexto
Cada produto é um binário HTTP stateless e imutável (uma imagem por versão), com p99 < 10ms, cerca de 50 TPS por produto e trocas quinzenais. O requisito pede deploy, de preferência blue/green.

## Decisão
- **Execução:** um serviço **ECS Fargate** por produto (`vou-<product>`), com ≥ 2 tasks em ≥ 2 AZs, atrás de um **ALB interno** compartilhado com roteamento por host (`<product>.vou.interno`).
- **Deploy:** **blue/green nativo do ECS** (disponível desde jul/2025, sem CodeDeploy), com:
  - dois target groups por serviço;
  - listener de produção (:443) e listener de teste (:8443);
  - lifecycle hook `POST_SCALE_UP` (Lambda) que confere `GET /policy` e roda o **arquivo de testes da política** contra o green;
  - bake time de 15 minutos com alarmes (5xx, p99 > 10ms, 422 acima do baseline) que revertem o tráfego automaticamente.

## Alternativas
| Opção | Avaliação |
|---|---|
| ECS + CodeDeploy (blue/green "clássico") | Funciona, mas exige AppSpec e deployment group. O nativo cobre o mesmo com menos peças. |
| Lambda (imagem) + alias + CodeDeploy | Cold start e o front HTTP (API Gateway ou Function URL) ameaçam o p99 < 10ms. Provisioned concurrency resolve, mas encarece e complica. |
| EKS + Argo Rollouts | Canary e análise automática são excelentes, mas o custo operacional só se justifica se a empresa já opera EKS (questão em aberto) |
| App Runner | Sem controle de blue/green nem de hooks |
| NLB no lugar do ALB | Adiciona 10 minutos aos estágios de deslocamento no blue/green nativo e não roteia por host |

## Consequências
- ➕ Processo sempre quente: a latência fica dominada pelo vou mais cerca de 1ms do ALB.
- ➕ A mesma evidência (arquivo de testes) valida o PR, o build e o ambiente real antes do tráfego.
- ➕ Rollback automático durante o bake time, sem intervenção.
- ➖ Durante o deploy há o dobro de tasks (custo transitório).
- ➖ O ALB interno exige conectividade de rede dos consumidores (questão em aberto).
- ➖ Depende da adaptação A4 (shutdown gracioso) para não cortar requisições ao desligar o blue, e da A8 (`vou test --target`) para o hook.
