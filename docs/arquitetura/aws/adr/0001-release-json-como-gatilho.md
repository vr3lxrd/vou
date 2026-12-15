# ADR 0001: `release.json` como gatilho único da release

- **Status:** proposto
- **Data:** 2026-10-23
- **Change:** `vou-aws-architecture` (design D2)

## Contexto
O requisito é que o vou seja acionado por "um arquivo novo ou alterado no S3". Cada release tem dois arquivos obrigatórios (política e testes), e o S3 emite **um evento por objeto**. Se cada arquivo fosse gatilho:
- uma release dispararia duas execuções;
- a primeira poderia combinar a política nova com os testes antigos, ou o contrário;
- uma publicação interrompida no meio deixaria um estado parcial que seria processado.

## Decisão
O GitHub Actions grava a política e os testes e, **por último**, um `release.json` com os sha256 dos dois arquivos e os metadados do git ([contratos.md](../contratos.md)). A regra do EventBridge só casa chaves `releases/*/*/release.json`. O workflow recalcula os sha256 e fixa os `versionId`s dos arquivos lidos.

## Alternativas
| Alternativa | Por que não |
|---|---|
| Gatilho em qualquer objeto, com debounce | Exige estado e janela de tempo arbitrária, e continua sujeito a corrida |
| Um único `.zip` por release | Atômico, mas impede inspecionar a política no S3 e perde a rastreabilidade por arquivo |
| S3 → SQS → Lambda | Funciona, mas o EventBridge filtra por sufixo de forma nativa e permite outros consumidores (auditoria, métricas) sem acoplamento |

## Consequências
- ➕ Atomicidade lógica: release incompleta não dispara nada.
- ➕ O `release.json` liga a versão ativa ao commit, PR, autor e run do Actions.
- ➖ O publish precisa respeitar a ordem de gravação, o que é responsabilidade do workflow do GitHub.
- ➖ Mais um contrato versionado (`release.schema.json`).
