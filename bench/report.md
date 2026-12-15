# Relatório de carga

- Alvo: http://127.0.0.1:18099/decide
- Política: bench-pricing (9 nós, decision table de 50 linhas)
- Carga: 300 req/s constantes por 30s (após 3s de aquecimento), taxa aberta
- Máquina: darwin/arm64, 10 CPUs, go1.27.3
- Data: 2026-10-23 01:16:54 -03

| Métrica | Valor |
|---|---|
| Requisições medidas | 8999 |
| Taxa efetiva | 300.0 req/s |
| Erros (status != 200) | 0 |
| p50 | 659.656µs |
| p90 | 750.93µs |
| p99 | 1.05523ms |
| p99.9 | 1.434256ms |
| máx | 9.06114ms |

**Limite:** p99 < 10ms → **APROVADO**
