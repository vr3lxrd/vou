# Consumidores: como chamar o vou

Decisão registrada no [D13 do design](../../../openspec/changes/vou-aws-architecture/design.md#d13-conectividade-dos-consumidores-escopo-da-poc).

## Escopo da POC

O consumidor é **uma API Java que roda no mesmo cluster ECS e na mesma VPC do vou**. O cluster ECS é só um agrupamento lógico. O que define o caminho de rede é estar na mesma VPC.

## Caminho

```
task Java
  │ 1. resolve credito-pessoal.vou.<domínio-interno>
  │    (Route 53 privado, associado à VPC → IPs do ALB interno)
  ▼
ALB interno :443          ← sg-vou-alb aceita 443 a partir de sg-<consumidor-java>
  │ 2. termina o TLS, regra host-header=credito-pessoal.vou.<domínio-interno>
  ▼
target group ativo (a|b, decidido pelo blue/green)
  │ 3. HTTP
  ▼
task vou-credito-pessoal :8080   ← sg-vou-task aceita só sg-vou-alb
```

| Item | Configuração |
|---|---|
| Endpoint | `https://<product>.vou.<domínio-interno>/decide`, um por produto, vindo da configuração da API Java |
| Security groups | Saída 443 de `sg-<consumidor-java>` para `sg-vou-alb`. Entrada 443 em `sg-vou-alb` a partir de `sg-<consumidor-java>`. A :8443 (listener de teste) **não** é liberada para o consumidor. |
| DNS | Nada a fazer: a hosted zone privada já está associada à VPC do vou |
| NLB | **Não usado.** Não roteia por host, atrasa o blue/green nativo, não tem métricas HTTP para os alarmes do bake time e balanceia por conexão. Só entra no cenário de PrivateLink (outras contas), na frente do ALB. |

**O consumidor não chama as tasks diretamente** (IP da task, Cloud Map). O blue/green troca o tráfego no listener do ALB, e quem contorna o ALB fica preso no blue ou falha quando ele é desligado.

## Contrato da chamada

```http
POST https://credito-pessoal.vou.<domínio-interno>/decide
Content-Type: application/json

{"score": 0.9, "pa": 10000, "canal": "app", "valor": 1000}
```

O corpo é um objeto JSON com exatamente os inputs declarados na política. O contrato da versão ativa pode ser consultado em `GET /policy` (`inputs`, `outputs`, `version`, `digest`).

| Status | Corpo | O consumidor deve |
|---|---|---|
| `200` | `{"output": {...}, "trace": [...], "policy": {"product", "version", "digest"}}` | Usar `output`. Registrar `policy.version` e `policy.digest` para auditoria. |
| `400` | `{"error": {"code": "invalid_input", "violations": [{"field", "message"}]}}` | Tratar como bug do chamador. **Sem retry.** |
| `422` | `{"error": {"code": "unresolved" \| "evaluation_error", ...}, "trace": [...]}` | Tratar como erro de negócio (a política não cobre o caso). **Sem retry.** |
| `5xx` / falha de conexão | — | **Uma** nova tentativa. É segura porque `/decide` é puro e sem estado. |

### Regras impostas pelo vou

1. **Decimais vão como número JSON**, nunca como string: `"0.9"` entre aspas dá `400` (`esperado decimal, recebido string`). No Java, use `BigDecimal`, nunca `double`. O vou é decimal exato, e um `double` já chega com erro de representação.
2. **Campo não declarado na política dá `400`.** Não reaproveite um DTO maior que o contrato. `null` é tratado como campo ausente.
3. **Na leitura**, preserve os decimais (`USE_BIGDECIMAL_FOR_FLOATS`) e ignore campos desconhecidos. O `trace` e outputs novos não devem quebrar o cliente.

## Exemplo em Java (`java.net.http` + Jackson)

```java
// Um cliente por aplicação (pool de conexões com keep-alive)
HttpClient http = HttpClient.newBuilder()
    .connectTimeout(Duration.ofMillis(200))
    .build();

ObjectMapper json = JsonMapper.builder()
    .enable(DeserializationFeature.USE_BIGDECIMAL_FOR_FLOATS)
    .disable(DeserializationFeature.FAIL_ON_UNKNOWN_PROPERTIES)
    .enable(JsonGenerator.Feature.WRITE_BIGDECIMAL_AS_PLAIN)
    .serializationInclusion(JsonInclude.Include.NON_NULL)
    .build();

record CreditoInput(BigDecimal score, BigDecimal pa, String canal, BigDecimal valor) {}

HttpRequest req = HttpRequest.newBuilder(URI.create(baseUrl + "/decide"))
    .timeout(Duration.ofMillis(100))
    .header("Content-Type", "application/json")
    .POST(HttpRequest.BodyPublishers.ofByteArray(json.writeValueAsBytes(input)))
    .build();

HttpResponse<byte[]> resp = http.send(req, HttpResponse.BodyHandlers.ofByteArray());
JsonNode body = json.readTree(resp.body());
switch (resp.statusCode()) {
  case 200 -> { /* body.get("output"); logar body.get("policy") */ }
  case 400, 422 -> { /* body.get("error"): code, violations / unresolved / node */ }
  default -> { /* 5xx: uma nova tentativa, depois falha */ }
}
```

## Configuração do cliente

| Item | Valor | Motivo |
|---|---|---|
| Keep-alive | `-Djdk.httpclient.keepalive.timeout=30` (menor que 60s) | O ALB fecha conexões ociosas em 60s. O padrão do JDK (1200s) causa `connection reset` esporádico. |
| Timeout por tentativa | cerca de 100ms | Folga sobre o p99 < 10ms do vou. Ajustar ao SLA da API Java. |
| Cache de DNS | Não fixar `networkaddress.cache.ttl` em infinito (o padrão do JDK, 30s, serve) | Os IPs do ALB mudam |
| Truststore | Incluir a CA do certificado do domínio interno, se for uma CA privada (AWS Private CA) | TLS termina no ALB |
| Retry em 5xx | Uma vez | Até a adaptação A4 (shutdown gracioso), a troca do blue/green pode cortar algumas requisições |

## Fora da POC

| Cenário | Solução |
|---|---|
| Outras VPCs da mesma organização | Transit Gateway (preferido) ou VPC peering, com a hosted zone privada associada às VPCs consumidoras |
| Contas ou redes com isolamento forte | PrivateLink: NLB (target type `alb`) na frente do ALB e endpoint service |
| On-premises | Direct Connect / VPN até o TGW, com DNS via Route 53 Resolver inbound endpoint |
