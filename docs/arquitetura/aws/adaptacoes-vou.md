# Mapa de adaptações do vou para a AWS

> **Apenas mapeamento.** Nenhuma destas mudanças foi feita na change `vou-aws-architecture`. Cada item deve virar uma change própria (ou ser agrupado), com proposal, specs e tasks.
>
> As referências de código são do estado do repositório em 2026-10-23.

## Prioridade

- **P0, pré-requisito do pipeline:** sem isso o fluxo da arquitetura não funciona.
- **P1, necessário para produção:** o pipeline funciona, mas a operação fica insegura ou cega.
- **P2, evolução:** melhora, mas não bloqueia.

## Itens

| # | Prio | Lacuna (código atual) | Necessidade na AWS | Proposta | Change futura sugerida |
|---|---|---|---|---|---|
| A1 | **P0** | `vou image` monta a tag fixa `vou-<product>:<version>` e só faz `docker build` local (`cmd/vou/exec.go:160`, `:166`) | Publicar em `<conta>.dkr.ecr.<região>.amazonaws.com/vou/<product>:<version>` | Flag `--tag` (ou `--registry`) e, opcionalmente, `--push`. Alternativa mínima: o buildspec faz `docker tag` + `docker push`, e o vou só aceita a tag. | `vou-image-publish` |
| A2 | **P0** | O Dockerfile gerado usa `FROM golang:1.24` e `FROM gcr.io/distroless/static:nonroot` fixos (`internal/codegen/templates.go:150`, `:157`) | Imagens base pelo ECR pull-through cache (rate limit do Docker Hub, cadeia de suprimentos, builds sem internet) | Imagens base configuráveis via `ARG` no Dockerfile e flags do `vou image` (`--build-image`, `--runtime-image`), mantendo os valores atuais como padrão | `vou-image-publish` |
| A5 | **P0** | O `manifest.json` do build tem só `product`, `version`, `policy_digest` e `tests_digest` (`cmd/vou/exec.go:132`) | O registro (`VERSION#`) precisa de `tests_passed/failed`, `compiler_version` e, depois do `image`, `image_uri`/`image_digest` | Ampliar o manifesto ou adicionar `--report <arquivo>` em JSON. O CodeBuild exporta esses campos para o Step Functions. | `vou-build-report` |
| A8 | **P0** | O arquivo de testes só roda contra o binário local, via harness (`internal/runner`) | O hook do blue/green precisa rodar os testes **contra o green via HTTP** (listener de teste), com a mesma regra de comparação de `policy-tests` | `vou test --target <url>`: valida a política e os testes, envia cada caso para `<url>/decide` e compara com as mesmas regras (decimal por valor, outputs não listados ignorados, `expect.error`). Também confere `GET <url>/policy` (version e digest). A Lambda `vou-bg-hook` empacota a CLI (Lambda com imagem de container). | `vou-remote-test` |
| A4 | **P1** | `Serve` usa `srv.ListenAndServe()` sem tratar SIGTERM e sem timeouts (`runtime/service.go:134–140`) | O ECS envia SIGTERM ao fim do blue/green (desligamento do blue) e no scale-in. Sem drenagem, há requisições cortadas. Sem timeouts, conexões lentas ocupam recursos. | Tratar SIGTERM com `Server.Shutdown(ctx)` e prazo menor que o `stopTimeout` da task (ex.: 20s contra 30s). Adicionar `ReadHeaderTimeout`, `ReadTimeout`, `WriteTimeout` e `IdleTimeout` (este acima do idle timeout do ALB, 60s) configuráveis por variável de ambiente. | `vou-service-hardening` |
| A6 | **P1** | O serviço não emite nenhum log | Auditoria de cada decisão (design D10) e diagnóstico | Log JSON por decisão em stdout: `ts`, `request_id`, `product`, `version`, `digest`, `status`, `latency_us`, `output`, `error` e, opcionalmente, `trace` (por variável de ambiente). **Mudança no schema da política:** marcar inputs sensíveis (ex.: `sensitive: true`) para serem omitidos, mascarados ou hasheados no log (LGPD). | `vou-decision-log` (toca o `policy-schema`) |
| A9 | **P1** | Sem correlação de requisição | Rastrear do consumidor até o log de decisão | Aceitar `X-Request-Id` (ou gerar um UUID), devolver no header da resposta e registrar no log de A6 | `vou-decision-log` |
| A3 | **P2** | Sem escolha de arquitetura no build da imagem | Graviton (ARM64) no Fargate, cerca de 20% mais barato | `--platform linux/arm64` (buildx) ou `GOARCH` no estágio de build do Dockerfile gerado | `vou-image-publish` |
| A7 | **P2** | Sem métricas próprias | Alarme de 422 por motivo (`unresolved`/`evaluation_error`) e dashboard de negócio | Métricas no formato EMF dentro do próprio log de A6 (sem SDK e sem chamada de rede): `Decisions{Status}`, `Unresolved`, `EvaluationError`, `DecideLatencyMicros` | `vou-decision-log` |
| A10 | — | `/healthz` responde 200 assim que o processo sobe (`runtime/service.go:77`) | Health check do target group e da task | **Sem mudança.** Não há dependências externas, então "processo de pé" significa "pronto". Documentar como health check do ALB e do ECS. | — |
| A11 | — | `vou build` exige a toolchain Go e Docker no ambiente; o código de saída 4 indica falha de ambiente (`cmd/vou/main.go:17`) | Executar no CodeBuild | **Sem mudança de código.** Imagem de build com Go na versão esperada pelo compilador, Docker (modo privilegiado) e a CLI `vou`. O buildspec mapeia os códigos de saída: 1 para `failure_reason=tests`, 3 para `compiler_divergence` e 4 para `environment`. | (IaC) |
| A12 | **P2** | O editor (`vou-policy-editor`) trabalha com arquivos locais | Autoria direto no repositório `vou-policies` | **Sem mudança obrigatória.** Evolução: abrir e salvar num branch e PR do GitHub (GitHub App/OAuth). | `vou-editor-github` |

## Agrupamento sugerido em changes

| Change sugerida | Itens | Observação |
|---|---|---|
| `vou-image-publish` | A1, A2, A3 | Tudo em `vou image` e no Dockerfile gerado |
| `vou-build-report` | A5 | Pequena e isolada |
| `vou-remote-test` | A8 | Reaproveita a comparação de `internal/runner`. É a mais importante para o blue/green. |
| `vou-service-hardening` | A4 | Afeta o `runtime/` e, portanto, todo binário gerado |
| `vou-decision-log` | A6, A7, A9 | Inclui mudança no `policy-schema` (inputs sensíveis), por isso também afeta o editor |
| `vou-editor-github` | A12 | Depois da POC do editor |

## Ordem recomendada

1. `vou-remote-test` (A8) e `vou-image-publish` (A1, A2), que destravam o pipeline.
2. `vou-build-report` (A5), que completa o registro.
3. `vou-service-hardening` (A4), antes do primeiro deploy blue/green real.
4. `vou-decision-log` (A6, A7, A9), antes de receber tráfego de produção (auditoria e LGPD).
5. A3 e A12 conforme custo e demanda.
