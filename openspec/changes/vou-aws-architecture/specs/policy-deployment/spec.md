## ADDED Requirements

### Requirement: Topologia de execução
Cada produto SHALL rodar como um serviço ECS Fargate próprio (`vou-<product>`), em subnets privadas de ao menos duas zonas de disponibilidade, com mínimo de 2 tasks. Todos os serviços ficam atrás de um ALB **interno** compartilhado. O roteamento é por host (`<product>.vou.<domínio-interno>`, Route 53 privado), para que o contrato `POST /decide` do serviço não mude.

#### Scenario: Chamada de um consumidor
- **WHEN** um sistema interno chama `POST https://credito-pessoal.vou.<domínio-interno>/decide`
- **THEN** o ALB encaminha para o target group ativo do serviço `vou-credito-pessoal`

#### Scenario: Isolamento entre produtos
- **WHEN** as tasks de `cartao` falham
- **THEN** as chamadas para `credito-pessoal` não são afetadas

### Requirement: Deploy blue/green nativo do ECS
Todo deploy de nova versão SHALL usar a estratégia blue/green nativa do ECS, com dois target groups por serviço, uma regra no listener de produção e uma regra no listener de teste. A sequência MUST ser:
1. subir o green com a nova task definition;
2. executar o hook de validação via listener de teste;
3. deslocar o tráfego de produção;
4. aguardar o bake time;
5. desligar o blue.

#### Scenario: Deploy sem indisponibilidade
- **WHEN** a versão `2026.10.2` substitui a `2026.10.1` sob tráfego constante
- **THEN** nenhuma requisição recebe erro por indisponibilidade durante a troca

### Requirement: Validação do green com os testes da política
Um lifecycle hook (Lambda) SHALL executar, no estágio pós-scale-up, todos os casos do arquivo de testes da release contra o green, pelo listener de teste. O hook também MUST confirmar que `GET /policy` do green retorna a `version` e o `digest` esperados. Qualquer falha MUST retornar `FAILED`, o que faz o ECS abortar o deploy e manter o blue.

#### Scenario: Green com versão errada
- **WHEN** o `GET /policy` do green retorna um digest diferente do registrado para a release
- **THEN** o hook retorna `FAILED`, o deploy é revertido e a versão fica `DEPLOY_FAILED`

#### Scenario: Casos passam no green
- **WHEN** todos os casos do arquivo de testes passam contra o green
- **THEN** o hook retorna `SUCCEEDED` e o deploy prossegue para o deslocamento de tráfego

### Requirement: Bake time e rollback automático por alarmes
Depois do deslocamento de tráfego, o deploy SHALL manter o blue disponível durante um bake time configurável (padrão 15 minutos), monitorando alarmes do CloudWatch do serviço:
- taxa de respostas 5xx;
- p99 de `TargetResponseTime` acima de 10ms;
- taxa de respostas 422 acima do baseline.

Um alarme disparado durante o bake time MUST reverter o tráfego para o blue automaticamente.

#### Scenario: Latência degradada
- **WHEN** o p99 do green passa de 10ms durante o bake time
- **THEN** o ECS reverte o tráfego para o blue e a versão fica `DEPLOY_FAILED` com o motivo `alarm`

### Requirement: Escalonamento
Cada serviço SHALL ter auto scaling por target tracking da métrica `RequestCountPerTarget`, com mínimo de 2 e máximo configurável por produto.

#### Scenario: Aumento de carga
- **WHEN** o tráfego de `credito-pessoal` dobra
- **THEN** o número de tasks aumenta até manter o alvo de requisições por task

### Requirement: Rede e acesso
Os serviços SHALL ser acessíveis apenas pela rede interna. O ALB MUST ser interno, com TLS e certificado do ACM, e as tasks MUST aceitar tráfego apenas do security group do ALB. O acesso a ECR, S3, DynamoDB, CloudWatch Logs e STS MUST ser feito por VPC endpoints, sem depender de NAT.

#### Scenario: Acesso externo
- **WHEN** uma requisição vem de fora da VPC ou das redes internas autorizadas
- **THEN** ela não alcança o ALB nem as tasks
