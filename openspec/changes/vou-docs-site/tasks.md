## 1. Base do site

- [x] 1.1 Criar `site/` com Vite + React 18 + TypeScript (`base: '/vou/'`), `package.json` com `dev`, `build` e `preview`, e um alvo `make site` na raiz que monta o WASM, o editor e o site
- [x] 1.2 Copiar o kit do stageshow para `site/src/stageshow/kit/`, com `LICENSE`, `NOTICE.md` e um `README.md` que registra a origem e como atualizar
- [x] 1.3 Criar os tokens visuais (acento `#1a5fb4`, neutros frios, status) para os temas claro e escuro, com troca manual lembrada em `localStorage` e respeitando `prefers-color-scheme`
- [x] 1.4 Montar o esqueleto da página: barra fixa com os três tópicos, link para o GitHub e para o editor, indicação do tópico visível; seções com as âncoras `#o-que-e`, `#deploy`, `#tecnico`; rodapé; página 404
- [x] 1.5 Pré-renderizar o HTML das seções no build (SSG com `renderToStaticMarkup`) e montar só as ilhas interativas (demos, troca de tema, botão de copiar)

## 2. Dados e conteúdo gerado no build

- [x] 2.1 Escrever `site/scripts/data.mjs`, que gera `src/generated/data.json` com: as métricas de `bench/report.md`; as versões de Go, `cel-go`, `apd` e `jsonschema` do `go.mod`; os ADRs (título, status e decisão em uma linha); a tabela de `adaptacoes-vou.md`; e a política e os testes de `examples/credito-pessoal-yaml/`
- [x] 2.2 Renderizar os blocos Mermaid de `docs/arquitetura/aws/diagramas/arquitetura.md` para SVG com o `mermaid` no Chromium do Playwright, com cache por hash e estilos pelas variáveis do tema
- [x] 2.3 Fazer o destaque de sintaxe no build com `shiki` (YAML, JSON, HTTP, shell, Dockerfile), com um botão de copiar em cada bloco
- [x] 2.4 Criar o helper `repo(caminho)` e o verificador de links: os caminhos do repositório têm de existir e as âncoras internas têm de existir no HTML gerado; caso contrário o build falha citando o link

## 3. Cenas do stageshow

- [x] 3.1 Levar a cena `editor-v2` de `editor/design/dashboard-v2/stageshow/` para `site/src/scenes/editor-v2/`, ajustar o import do kit e conferir o pôster e o desenho compacto
- [x] 3.2 Criar a cena `compilador` na cópia de trabalho da skill, partindo de `hero-demo`: terminal com `vou check`, `vou test` (6/6, binário = interpretador) e `vou image` (que inclui o `build`), e o cartão satélite com o `POST /decide` em cerca de 1 ms; pôster e compacto; `film.mjs --gate` até `rehearsal passed`; copiar para o site
- [x] 3.3 Criar a cena `release-aws`, partindo de `payout-flow` e `subscriptions`: merge do PR → `release.json` no S3 → passos do Step Functions → testes no green 6/6 → `CURRENT` rola para a nova versão; pôster e compacto; `--gate` até `rehearsal passed`; copiar para o site
- [x] 3.4 Criar o componente `Demo` que embrulha as cenas: toca só quando está visível na tela; mostra o pôster parado com `prefers-reduced-motion`; usa o desenho compacto abaixo de 720 px; tem `role="img"` e uma descrição em texto; não tem controles de reprodução

## 4. Tópico "O que é"

- [x] 4.1 Abertura: nome, a frase de proposta, os botões "Ver no GitHub" e "Abrir o editor", e a demo `editor-v2` sangrando à direita; conferir que tudo cabe na primeira tela a 1440 × 900
- [x] 4.2 Ciclo de uso: política + testes → `check` → `test` → `build` → `image`, com a cena `compilador` e a tabela de comandos e códigos de saída
- [x] 4.3 Grade de features (as nove do spec), cada uma com título, uma ou duas frases e um link para a origem; a de desempenho lê o p99 de `data.json`

## 5. Tópico "Arquitetura de deploy"

- [x] 5.1 Aviso de status "proposta" com link para `docs/arquitetura/aws/README.md`, e a cena `release-aws`
- [x] 5.2 Diagrama de topologia (SVG de 2.2) e o fluxo de release em passos numerados, conforme `sequencias.md`
- [x] 5.3 Componentes por camada, consumidores (ALB interno, Route 53 privado) e o blue/green nativo do ECS, com o hook de testes e o bake time
- [x] 5.4 Registro de versões no DynamoDB e rollback por flag, com o exemplo do item `CURRENT`
- [x] 5.5 Lista de ADRs e mapa de adaptações do vou por prioridade, vindos de `data.json`, com links

## 6. Tópico "Parte técnica"

- [x] 6.1 Pipeline do compilador (schema → nomes → tipos → atribuição definida → tabelas → IR → codegen → `go build` → harness) como diagrama em passos, com os pacotes de `internal/` de cada etapa
- [x] 6.2 Expressões: CEL (`cel-go`, versão de `data.json`) com semântica decimal (apd, decimal128), o subconjunto aceito e o que é rejeitado, e o arredondamento em três níveis
- [x] 6.3 Oráculo e verificação cruzada: interpretador, harness, teste de propriedade e o código de saída 3
- [x] 6.4 Serviço gerado: `POST /decide` (200/400/422), `/healthz`, `/policy`, `digest` e trace, com exemplos copiáveis
- [x] 6.5 Containers: Dockerfile multi-stage para `distroless/static:nonroot`, labels de digest, tag e porta
- [x] 6.6 Editor: Angular, `yaml.Document`, Web Worker com o WASM (`check`/`decide`/`runTests`) e simulação e testes ao vivo, com link para o editor publicado
- [x] 6.7 Desempenho (metodologia e tabela do relatório, de `data.json`) e estrutura do repositório

## 7. Publicação

- [x] 7.1 Conferir que o editor funciona sob `--base-href /vou/editor/` (Web Worker, `wasm_exec.js`, `assets/wasm/`, ícones) e corrigir os caminhos se preciso
- [x] 7.2 Criar `.github/workflows/pages.yml` com:
  - filtros de `paths`, `workflow_dispatch`, `concurrency` e as permissões mínimas;
  - job `build`: setup-go pelo `go.mod`, setup-node 20, `make wasm`, build do editor, build do site com dados, SSG e links, teste de acessibilidade, `upload-pages-artifact`;
  - job `deploy` com `deploy-pages`;
  - em PR, só o `build`
- [x] 7.3 Teste de acessibilidade do site (Playwright + axe sobre o `vite preview`, nos temas claro e escuro), sem violações graves ou críticas
- [x] 7.4 Teste de fumaça do build: a 404 existe; os links de âncora funcionam; `/vou/editor/` abre e o motor chega a "pronto"; a 390 px não há rolagem horizontal
- [x] 7.5 Documentar no `README.md` da raiz o link do site e como rodar localmente (`make site`, `npm run dev` em `site/`), e pedir ao dono do repositório para habilitar o Pages com a origem "GitHub Actions"

## 8. Revisão final

- [x] 8.1 Revisar o texto em pt-BR (tom, termos técnicos no original, nada copiado que vá desatualizar) e conferir as respostas das Open Questions do design (visibilidade, FICO, domínio)
- [x] 8.2 Capturar as telas do site em 1440, 1024 e 390 px, nos temas claro e escuro, e conferir a hierarquia visual, as demos e os diagramas antes do primeiro deploy
