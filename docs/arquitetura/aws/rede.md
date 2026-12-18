# Rede

Uma VPC dedicada por conta de ambiente. Os blocos CIDR abaixo são exemplos e precisam ser alinhados com o IPAM da empresa.

## VPC e subnets

| Elemento | Exemplo | Uso |
|---|---|---|
| VPC | `10.40.0.0/16` | VPC do vou no ambiente |
| Subnets privadas de aplicação | `10.40.0.0/20` (AZ a), `10.40.16.0/20` (AZ b), opcionalmente `10.40.32.0/20` (AZ c) | Tasks ECS, ALB interno, Lambda hook, endpoints de interface |
| Subnets públicas | **nenhuma** | Não há entrada pública nem NAT no caminho de execução |

O CodeBuild **não** precisa ficar na VPC: ele acessa S3 e ECR pelos endpoints públicos da AWS, com IAM. Se a política da empresa exigir builds dentro da VPC, ele vai para as subnets privadas e usa os mesmos endpoints, mais `codebuild` e `logs`.

## Security groups

| SG | Entrada | Saída |
|---|---|---|
| `sg-vou-alb` | 443 a partir dos SGs dos consumidores autorizados (na POC, `sg-<consumidor-java>`); 8443 **somente** a partir de `sg-vou-hook` (e, opcionalmente, de uma rede de operação) | 8080 para `sg-vou-task` |
| `sg-<consumidor-java>` (do time da API Java) | — | 443 para `sg-vou-alb` (além das regras próprias da API) |
| `sg-vou-task` | 8080 **somente** de `sg-vou-alb` | 443 para `sg-vou-endpoints` e para a prefix list do S3 (gateway) |
| `sg-vou-hook` | — | 8443 para `sg-vou-alb`; 443 para `sg-vou-endpoints` e prefix lists de S3/DynamoDB |
| `sg-vou-endpoints` | 443 de `sg-vou-task` e `sg-vou-hook` | — |

A listener de teste (:8443) não deve ficar exposta aos consumidores. Em produção, a entrada do :8443 é restrita a `sg-vou-hook` e, opcionalmente, a uma rede de operação.

## ALB interno

| Item | Configuração |
|---|---|
| Esquema | `internal`, nas subnets privadas de aplicação (≥ 2 AZs) |
| Listener :443 (produção) | TLS (certificado ACM do domínio interno), política TLS 1.2+. Uma regra por produto: `host-header = <product>.vou.<domínio-interno>` → TG ativo. Ação padrão: 404 fixo. |
| Listener :8443 (teste) | Mesmo certificado. Uma regra por produto apontando para o TG green durante o deploy. |
| Target groups | Dois por produto (`vou-<p>-a`, `vou-<p>-b`), tipo `ip`, porta 8080, health check `GET /healthz`, intervalo de 10s, 2 sucessos, deregistration delay de 30s |
| Atributos | `idle_timeout` de 60s; `routing.http.drop_invalid_header_fields` ligado; logs de acesso em S3 (opcional, custo) |

**Limites:** um listener comporta até 100 regras por padrão (ajustável), o que é suficiente para dezenas de produtos.

## DNS

- **Hosted zone privada:** `vou.<domínio-interno>`, associada à VPC do vou e às VPCs consumidoras.
- **Registros:** `<product>.vou.<domínio-interno>` como alias A para o ALB interno, um por produto.

## VPC endpoints

| Endpoint | Tipo | Quem usa |
|---|---|---|
| `com.amazonaws.<região>.s3` | Gateway | Pull de camadas do ECR (as camadas ficam no S3) e o hook (leitura dos testes) |
| `com.amazonaws.<região>.dynamodb` | Gateway | Hook |
| `ecr.api`, `ecr.dkr` | Interface | Tasks (pull da imagem) |
| `logs` | Interface | Tasks (awslogs) e hook |
| `sts` | Interface | Hook |
| `monitoring` | Interface | Opcional, se o vou publicar métricas por API (com EMF não é necessário) |

## Conectividade dos consumidores

**POC (decidido, D13):** o consumidor é uma API Java no mesmo cluster ECS e na mesma VPC do vou. Ela chama `https://<product>.vou.<domínio-interno>/decide` pelo ALB interno, com o SG da API autorizado em `sg-vou-alb` na porta 443. Não há NLB, não se chama as tasks direto e a :8443 fica fechada para ela. Caminho, contrato e configuração do cliente Java estão em [consumidores.md](consumidores.md).

Cenários fora da POC (evolução):

| Cenário | Solução |
|---|---|
| Outras VPCs da mesma organização | Transit Gateway (preferido) ou VPC peering. A hosted zone privada é associada às VPCs consumidoras. |
| Contas ou redes com isolamento forte | PrivateLink: NLB na frente do ALB (target type `alb`) e endpoint service. Adiciona um salto, mas a latência continua em ~1ms. |
| On-premises | Direct Connect / VPN até o TGW, com DNS via Route 53 Resolver inbound endpoint |

## Latência

O orçamento de p99 < 10ms é medido no ALB (`TargetResponseTime`), sem incluir a rede do consumidor:
- o ALB adiciona tipicamente menos de 1ms;
- a avaliação do vou leva microssegundos;
- o restante é a serialização JSON e a rede intra-AZ.

O cross-zone load balancing pode adicionar alguma fração de ms. Se o p99 apertar, avaliar desligar o cross-zone e aumentar o número de tasks por AZ.
