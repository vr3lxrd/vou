## Why

Hoje o vou só se explica pelo `README.md` e por documentos espalhados em `docs/`, `bench/` e `openspec/`. Quem chega ao repositório (time de políticas, plataforma, segurança, quem avalia a substituição do FICO DM) não tem um lugar único que mostre, em poucos minutos, o que o vou é, como ele vai para produção e como funciona por dentro. Já temos a peça mais forte para isso, a apresentação animada do editor feita com o stageshow (`editor/design/dashboard-v2/`), e o desenho de arquitetura AWS (`docs/arquitetura/aws/`), mas nenhum dos dois é visível sem clonar o repositório.

## What Changes

- **Novo site estático de documentação** publicado no GitHub Pages (`https://vr3lxrd.github.io/vou/`), em português, com três tópicos navegáveis numa página principal:
  1. **O que é:** proposta do vou em uma frase, a demo animada do stageshow (editor v2) como destaque, uma segunda animação do ciclo "política → testes → binário → imagem", e a lista de features (política declarativa YAML/JSON, análise estática, testes obrigatórios com verificação cruzada, decimal exato, sintaxe CEL, binário estático e imagem distroless, trace por decisão, editor com simulação e testes ao vivo em WebAssembly, p99 ≈ 1 ms a 300 RPS).
  2. **Arquitetura de deploy:** o fluxo GitHub → S3 → EventBridge → Step Functions → CodeBuild/ECR → ECS Fargate blue/green → DynamoDB, contado por uma animação do stageshow e detalhado por diagramas, os componentes por camada, o rollback por flag e os ADRs, a partir de `docs/arquitetura/aws/` (marcado como proposta, como lá).
  3. **Parte técnica:** pipeline do compilador (schema → nomes → tipos → atribuição definida → tabelas → IR → codegen Go), CEL com semântica decimal (cel-go + apd), interpretador como oráculo e verificação cruzada, runtime HTTP gerado (`/decide`, `/healthz`, `/policy`), Dockerfile multi-stage para `distroless/static:nonroot`, editor Angular + Web Worker + WASM, desempenho (relatório do bench) e estrutura do repositório.
- **Novas apresentações stageshow** para o site: o ciclo do compilador (terminal: `vou check` → `vou test` → `vou build` → `vou image`) e o release na AWS (merge → release.json → build → blue/green → `CURRENT`). A apresentação do editor v2 é reaproveitada como está.
- **Editor publicado junto** em `/vou/editor/`, para quem quiser experimentar no navegador (o mesmo build de produção do editor, com o WASM do motor).
- **Workflow do GitHub Actions** que monta o site (e o editor) a cada push na `main` que toque o site, a documentação ou o editor, e publica no Pages com `actions/deploy-pages`.
- Link para o site no topo do `README.md`.

## Capabilities

### New Capabilities
- `project-site`: conteúdo e estrutura do site de documentação: os três tópicos, a navegação, as demos animadas (incluindo o comportamento com `prefers-reduced-motion` e em telas estreitas), as features, a arquitetura de deploy e a parte técnica, a fonte dos dados (sem duplicar números que mudam) e a acessibilidade.
- `site-publishing`: build e publicação no GitHub Pages: o workflow, os gatilhos, o caminho base `/vou/`, a inclusão do editor em `/vou/editor/`, as verificações antes de publicar (build, links quebrados) e o que acontece quando o build falha.

### Modified Capabilities
<!-- Nenhuma: o compilador, o serviço de decisão, o schema e os testes não mudam. -->

## Impact

- **Novo diretório `site/`** na raiz (Vite + React + TypeScript), com uma cópia do kit do stageshow (MIT, com a licença mantida) e as cenas. Nenhum código do compilador, do runtime ou do editor muda.
- **Novo workflow** `.github/workflows/pages.yml` (o repositório ainda não tem `.github/`). Precisa do Pages habilitado com origem "GitHub Actions" nas configurações do repositório.
- **Editor:** só o build muda de lugar (o workflow roda `make wasm` e `ng build --base-href /vou/editor/`); o WASM tem ≈ 24 MB sem compressão, servido pelo Pages com gzip.
- **Dependências novas (só no `site/`):** `react`, `react-dom`, `lucide-react` (as mesmas do kit), `vite`, `@vitejs/plugin-react`, `typescript`. Sem fontes ou scripts de CDN.
- **Documentos de origem** (`README.md`, `docs/arquitetura/aws/`, `bench/report.md`, `editor/design/dashboard-v2/`) continuam a fonte da verdade; o site resume e aponta para eles.
- **Visibilidade:** o Pages de um repositório privado exige plano pago; se o repositório for privado, o site também fica restrito ou precisa de plano (ver Open Questions no design).
