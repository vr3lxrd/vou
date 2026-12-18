## Context

O conhecimento sobre o vou já existe, mas está espalhado:
- `README.md`: formato, CLI, serviço, desempenho, estrutura;
- `docs/arquitetura/aws/`: desenho de deploy, ADRs, diagramas Mermaid, adaptações;
- `bench/report.md`: números de carga;
- `editor/README.md`: o editor;
- `editor/design/dashboard-v2/`: análise de UX e a apresentação animada do editor v2.

A apresentação é um componente React do kit do stageshow. Hoje ela mora em `editor/.agents/skills/stageshow/examples/vou-editor-v2/`, que é a cópia de trabalho da skill, com `node_modules` fora do git. Há uma cópia em `editor/design/dashboard-v2/stageshow/`.

O repositório é `github.com/vr3lxrd/vou`. Ainda não há `.github/` nem nenhum site publicado.

Restrições:
- o site é estático (GitHub Pages);
- todo o texto em pt-BR;
- nada de CDN em tempo de execução, mesma regra do editor;
- o kit do stageshow é React 18 + `lucide-react`, MIT.

## Goals / Non-Goals

**Goals:**
- Uma página bonita e rápida que explique o vou em três tópicos: o que é (com a demo e as features), arquitetura de deploy, parte técnica.
- Reaproveitar a apresentação do editor v2 sem reescrevê-la e criar duas novas no mesmo padrão (compilador e release na AWS).
- Publicar o editor real junto, em `/vou/editor/`, para quem quiser experimentar.
- Publicação automática e verificada (build, links, acessibilidade), com dados lidos dos arquivos de origem.

**Non-Goals:**
- Substituir os documentos de origem: o site resume e aponta, e `docs/` continua a fonte da verdade.
- Gerador de documentação multipágina (Docusaurus, VitePress) com busca e versões.
- Internacionalização (só pt-BR).
- Documentação de referência completa do schema campo a campo (fica no `README.md` e nos JSON Schemas, com link).
- Implementar qualquer parte da arquitetura AWS.

## Decisions

### D1. Vite + React + TypeScript em `site/`, uma página principal
O kit do stageshow é React, então as demos rodam nativamente; um gerador de Markdown (VitePress, Docusaurus) exigiria embutir React numa ilha ou exportar as demos como vídeo.

- **Estrutura:** uma página longa com âncoras (`#o-que-e`, `#deploy`, `#tecnico`) atende o pedido dos três tópicos, permite links diretos e funciona como apresentação. Cada tópico é um componente.
- **Pré-renderização:** o HTML do conteúdo é gerado no build (`vite build` com um script de SSG simples, via `renderToStaticMarkup` dos componentes de seção, em `scripts/prerender.mjs`), para o texto aparecer sem JavaScript e para os buscadores. O único JavaScript do cliente é `entry-client.ts` (tema, tópico visível, copiar e as demos).
- **Demos:** o HTML traz o pôster; a cena viva é montada como ilha (`createRoot`) só quando se aproxima da tela, e o pôster sai quando ela pinta.
- **Alternativas consideradas:**
  - *VitePress + ilha React:* duas pilhas de UI e configuração de SSR para o kit;
  - *Vídeos (MP4/WebM) das demos:* perdem a nitidez vetorial, pesam mais e não têm o desenho compacto;
  - *Astro:* boa opção para ilhas, mas é mais uma ferramenta para um site de uma página.

### D2. O kit do stageshow é copiado para `site/src/stageshow/kit/`
A skill instrui a copiar `kit/` para o projeto. A cópia de trabalho em `editor/.agents/` não é versionada com as dependências e pode mudar com a skill.

O site leva:
- uma cópia fixa do kit, com `LICENSE` e `NOTICE.md` do stageshow;
- as cenas em `site/src/scenes/`: a do editor v2 vem de `editor/design/dashboard-v2/stageshow/`, só com o import do kit ajustado.

Um `README` na pasta diz de onde veio e como atualizar.

**Alternativa:** importar direto de `editor/.agents/skills/stageshow/kit`. Foi descartada: o caminho fica acoplado a uma ferramenta de agente e quebra se a skill for atualizada.

### D3. Três cenas
As três cenas seguem as regras da skill: um pôster que conta a história sozinho, um desenho compacto de 358 px e a verificação `--gate` antes de entrar.

| Cena | Onde | História (10–16 s) | Exemplo de partida (gold) |
|---|---|---|---|
| `editor-v2` (existe) | O que é, destaque | canal app→loja, linha casada desliza, 0.10→0.095, teste reprova (5/6), ⌘Z | — |
| `compilador` (nova) | O que é, ciclo de uso | terminal com `vou check` (✓ análise), `vou test` (6/6, binário = interpretador), `vou build`, `vou image` (tag `vou-credito-pessoal:2026.10.1`); um cartão satélite com o `POST /decide` respondendo em ~1 ms | `hero-demo` (terminal satélite) |
| `release-aws` (nova) | Arquitetura de deploy, abertura | merge de PR → `release.json` chega ao S3 → passos do Step Functions acendem em sequência (registrar, CodeBuild, ECR, blue/green com "testes no green 6/6", promover) → item `CURRENT` no DynamoDB rola de `2026.10.1` para `2026.11.0` | `payout-flow` (coreografia sem cursor) e `subscriptions` (valor que rola) |

Detalhes de reprodução:
- **Sem foco:** os controles de reprodução do kit ficam ocultos, e a cena toca quando está visível na tela (`IntersectionObserver`).
- **Movimento reduzido:** com `prefers-reduced-motion`, a cena mostra o pôster.
- **Acessibilidade:** cada cena tem `role="img"` e uma descrição (`aria-describedby`) com a história em texto.

### D4. Diagramas de topologia como SVG gerado no build
Os diagramas da topologia e dos fluxos vêm dos blocos Mermaid de `docs/arquitetura/aws/diagramas/arquitetura.md`. Eles são renderizados para SVG no build, num script de prebuild (`scripts/diagrams.mjs`) que roda o `mermaid` no Chromium do Playwright, o mesmo dos testes; assim não entra um segundo navegador (o puppeteer do mermaid-cli).

O SVG é estilizado com as variáveis de tema do site (claro e escuro) e entra inline. Assim não há `mermaid` de 1–2 MB no navegador, e o diagrama continua vindo do documento de origem.

A animação `release-aws` é a visão narrativa; o diagrama é a visão de referência.

**Alternativas consideradas:**
- *Mermaid no cliente:* pesado e com "piscada" na renderização;
- *Diagrama redesenhado à mão em SVG:* bonito, mas diverge do documento.

### D5. Dados lidos dos arquivos de origem no build
Um módulo `site/scripts/data.mjs` roda no build e gera `site/src/generated/data.json` com:
- de `bench/report.md`: p50, p90, p99, p99.9, a taxa e a data;
- de `go.mod`: as versões do Go, do `cel-go`, do `apd` e do `jsonschema`;
- de `docs/arquitetura/aws/adr/*.md`: título, status e a decisão em uma linha (o primeiro parágrafo da seção de decisão);
- de `docs/arquitetura/aws/adaptacoes-vou.md`: a tabela de adaptações (id, prioridade, lacuna, change sugerida);
- de `examples/credito-pessoal-yaml/`: a política e os testes usados como exemplos de código.

Os textos explicativos (features, parte técnica) são escritos à mão em componentes TSX. São prosa, não dados, e é nela que o site agrega valor em relação aos documentos.

### D6. Links para o repositório e verificação de links
Os links para arquivos usam um helper `repo('docs/arquitetura/aws/README.md')`, que gera `https://github.com/vr3lxrd/vou/blob/main/<caminho>`.

No build, um script confere duas coisas:
- todo caminho passado a `repo()` existe no checkout;
- toda âncora interna existe no HTML gerado.

Sem chamadas de rede, a verificação é estável no CI.

### D7. Editor publicado em `/vou/editor/`
O workflow faz o seguinte:
1. roda `make wasm` com o Go do `go.mod` (`actions/setup-go` com `go-version-file`);
2. roda `npm ci && npx ng build --base-href /vou/editor/` em `editor/`;
3. copia `editor/dist/editor/browser/` para `site/dist/editor/`.

O editor já carrega `assets/wasm/` por caminho relativo e usa um Web Worker; é preciso conferir que o worker e o `wasm_exec.js` respeitam o `base-href` (tarefa própria). O Pages serve com gzip (≈ 5 MB para o WASM).

**Alternativa:** só um link para o README do editor. Descartada: perde o "experimente agora", que é o argumento mais forte do tópico "O que é".

### D8. Workflow `pages.yml`
O workflow tem dois jobs:
- **`build`:**
  1. setup-go e setup-node 20;
  2. `make wasm` e o build do editor;
  3. `npm ci && npm run build` no `site/`, que inclui prebuild de dados, SSG e verificação de links;
  4. o teste de acessibilidade do site com Playwright e axe sobre o `vite preview`;
  5. `upload-pages-artifact`.
- **`deploy`:** `deploy-pages` no ambiente `github-pages`.

O workflow tem filtro `paths` (spec `site-publishing`), `workflow_dispatch` e `concurrency: { group: pages, cancel-in-progress: true }`. Em `pull_request` roda só o `build`, sem publicar, como check.

**Alternativa:** a branch `gh-pages` com `peaceiris/actions-gh-pages`. Descartada: ação de terceiro, branch extra, e a publicação por artifact já é o caminho oficial.

### D9. Visual
O visual parte do mesmo sistema do editor v2:
- acento `#1a5fb4`, neutros frios e os mesmos tokens de status;
- tipografia de sistema (`system-ui`) e mono de sistema;
- tema escuro com as mesmas superfícies em passos (o kit já tem look escuro).

A abertura tem fundo claro com uma grade sutil e a demo do editor sangrando para a direita (regra de enquadramento do stageshow: sem "prato" atrás da janela).

O conteúdo usa uma coluna de leitura de 720 px. Cartões de feature ficam numa grade de 3 colunas, que vira 1 coluna no celular.

O destaque de sintaxe de YAML, JSON, HTTP, shell e Dockerfile é feito no build com `shiki` (só HTML gerado, sem JS no cliente).

## Risks / Trade-offs

- **[O WASM tem 24 MB e o build do editor fica mais lento no CI]** → O editor só é montado quando o workflow roda. O Pages serve com compressão, e o build usa cache de módulos Go e npm. Se o tempo de CI incomodar, o editor pode ir para um job separado em paralelo.
- **[A cópia do kit fica desatualizada em relação à skill]** → É intencional (o site precisa de estabilidade). O README da pasta diz como atualizar, e a versão copiada fica registrada.
- **[As cenas novas podem não passar no `--gate` do stageshow de primeira]** → Cada cena só entra no site depois de `rehearsal passed`. Se uma cena atrasar, o tópico usa o diagrama (D4) sozinho, sem bloquear o resto.
- **[A renderização do Mermaid precisa de um navegador no CI]** → O Playwright já instala o Chromium para o teste de acessibilidade, e o script de diagramas usa o mesmo navegador. Os SVGs ficam em cache pelo hash do bloco Mermaid.
- **[Repositório privado]** → O Pages de repositório privado precisa de plano pago, e o site fica público mesmo assim, salvo no Enterprise. Ver Open Questions.
- **[O site promete uma arquitetura que ainda é proposta]** → Há um aviso de status no início do tópico (spec), e o mapa de adaptações mostra o que falta no código.

## Migration Plan

1. **Primeiro build sem publicar:** criar `site/` com o kit, a cena do editor v2 e o texto dos três tópicos, e validar localmente com `make site`.
2. **Cenas novas:** criar `compilador` e `release-aws` na cópia de trabalho do stageshow, passar no `--gate` e copiar para o site.
3. **Workflow:** adicionar `pages.yml` e rodar em PR (só build).
4. **Habilitar o Pages:** nas configurações do repositório, origem "GitHub Actions". Este passo é manual e o dono do repositório precisa fazê-lo.
5. **Publicar e linkar:** fazer merge na `main`, conferir o site publicado e adicionar o link no `README.md`.

**Rollback:** reexecutar o workflow num commit anterior, ou desabilitar o Pages. Nada fora de `site/` e `.github/` depende do site.

## Open Questions

Respondidas durante a implementação:

- **Visibilidade:** o repositório `vr3lxrd/vou` passou a ser público, então o Pages funciona no plano gratuito. O tópico de deploy fica como está, com os nomes do desenho (`vou-policies`, `vou-release`), que já estão públicos em `docs/arquitetura/aws/`.
- **"FICO DM":** o site cita o FICO DM só como o sistema que a POC substitui, como o `README.md` público já faz.

Em aberto:

- **Domínio:** por ora, `vr3lxrd.github.io/vou`. Um domínio próprio é só um `CNAME` em `site/public/` e mudar `base` e a URL canônica.
- **Política de exemplo no editor publicado:** o link "Abrir o editor" abre a tela inicial do editor. Abrir já com o `credito-pessoal` carregado exige um parâmetro de URL no editor, fora deste escopo.
