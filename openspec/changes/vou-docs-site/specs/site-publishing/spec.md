## ADDED Requirements

### Requirement: Publicação automática no GitHub Pages
Um workflow do GitHub Actions SHALL montar e publicar o site no GitHub Pages a cada push na `main` que altere `site/`, `editor/`, `docs/`, `bench/report.md`, `README.md`, `go.mod`, `cmd/vou-wasm/`, `internal/`, `runtime/` ou o próprio workflow. Ele MUST também poder ser disparado manualmente. A publicação MUST usar `actions/upload-pages-artifact` e `actions/deploy-pages`, com permissões mínimas (`pages: write`, `id-token: write`, `contents: read`). Duas publicações MUST NOT correr ao mesmo tempo: a mais nova cancela a que ainda espera.

#### Scenario: Push que muda a documentação de arquitetura
- **WHEN** um commit na `main` altera `docs/arquitetura/aws/adr/0004-ecs-fargate-blue-green-nativo.md`
- **THEN** o workflow roda, e o site publicado mostra o ADR atualizado

#### Scenario: Push sem relação com o site
- **WHEN** um commit na `main` altera só `examples/bench-pricing.yaml`
- **THEN** o workflow não roda

### Requirement: Caminho base e rotas
O site SHALL funcionar sob o caminho base `/vou/` (`https://vr3lxrd.github.io/vou/`), com todos os recursos referenciados de forma relativa a esse caminho. O editor MUST ficar em `/vou/editor/`, montado com `--base-href /vou/editor/`, e MUST carregar o próprio WASM a partir desse caminho. Um endereço inexistente MUST mostrar uma página 404 com link para o início.

#### Scenario: Abrir o editor publicado
- **WHEN** o visitante clica em "Abrir o editor"
- **THEN** `https://vr3lxrd.github.io/vou/editor/` abre, o status do motor chega a "pronto", e é possível criar uma política nova e simular

#### Scenario: Endereço errado
- **WHEN** alguém abre `https://vr3lxrd.github.io/vou/nao-existe`
- **THEN** vê a página 404 do site, com link para a página principal

### Requirement: Verificações antes de publicar
O workflow SHALL, antes de publicar:
- compilar o WASM do motor com a versão do Go do `go.mod`;
- montar o editor e o site em modo de produção;
- verificar que todos os links internos do site e os links para arquivos do repositório apontam para destinos existentes;
- rodar o teste de acessibilidade do site.

Se qualquer passo falhar, o workflow MUST falhar sem publicar, e a versão publicada anterior MUST continuar no ar.

#### Scenario: Link quebrado
- **WHEN** um documento referenciado pelo site é renomeado e o link fica quebrado
- **THEN** o workflow falha na verificação de links, citando o link e a página, e o site publicado continua o anterior

### Requirement: Build local reproduzível
O site SHALL poder ser montado e visualizado localmente com um comando documentado (por exemplo, `make site` e `npm run dev` em `site/`), com o mesmo resultado do workflow, inclusive o editor em `/vou/editor/` quando o WASM e o editor estiverem montados.

#### Scenario: Pré-visualização local
- **WHEN** um desenvolvedor roda o comando de pré-visualização documentado
- **THEN** o site abre num endereço local com o caminho base `/vou/`, com as demos animadas e os dados lidos do repositório
