import { ArrowRight, CircleCheck, CircleX } from 'lucide-react'
import { BlockHead, CodeBlock, RepoLink, SectionHead } from '../components/ui'
import { code, data, ms } from '../lib/data'
import { EDITOR_URL, repo } from '../lib/repo'

const v = data.versions
const b = data.bench

const PIPELINE: { kind: 'check' | 'build'; name: string; pkg: string; body: string }[] = [
  { kind: 'check', name: 'Schema', pkg: 'internal/schema', body: 'Carrega YAML ou JSON e valida contra policy.v1.json.' },
  { kind: 'check', name: 'Nomes', pkg: 'internal/policy', body: 'Todo input, var e output usado precisa estar declarado.' },
  { kind: 'check', name: 'Tipos', pkg: 'internal/expr', body: 'Parse CEL de cada expressão e checagem de tipos.' },
  { kind: 'check', name: 'Atribuição', pkg: 'internal/analysis', body: 'Nada é lido antes de ser atribuído em todos os caminhos.' },
  { kind: 'check', name: 'Tabelas', pkg: 'internal/analysis', body: 'Sobreposição em unique, linhas inalcançáveis em first.' },
  { kind: 'build', name: 'IR tipado', pkg: 'internal/ir', body: 'Representação única, também executada pelo interpretador.' },
  { kind: 'build', name: 'Codegen', pkg: 'internal/codegen', body: 'Templates Go determinísticos e o Dockerfile.' },
  { kind: 'build', name: 'go build', pkg: 'internal/runner', body: 'Binário estático, com o runtime copiado para o módulo.' },
  { kind: 'build', name: 'Harness', pkg: 'internal/runner', body: 'Roda cada caso no binário e no interpretador e compara.' },
]

const TREE: { path: string; body: string }[] = [
  { path: 'cmd/vou/', body: 'CLI: check, test, build, image' },
  { path: 'cmd/vou-wasm/', body: 'O compilador em WebAssembly, para o editor' },
  { path: 'internal/schema/', body: 'Carga YAML/JSON e validação por JSON Schema' },
  { path: 'internal/policy/', body: 'Modelo da política e validações simples' },
  { path: 'internal/expr/', body: 'Parse CEL, type-checker e células de tabela' },
  { path: 'internal/ir/', body: 'IR tipado e interpretador (oráculo)' },
  { path: 'internal/analysis/', body: 'Atribuição definida e análise de tabelas' },
  { path: 'internal/codegen/', body: 'Templates Go e Dockerfile' },
  { path: 'internal/runner/', body: 'go build do código gerado e execução dos testes' },
  { path: 'runtime/', body: 'Decimal, trace e HTTP, copiados para o binário gerado' },
  { path: 'schema/', body: 'JSON Schemas da política e dos testes' },
  { path: 'examples/', body: 'Políticas de exemplo e de benchmark' },
  { path: 'bench/', body: 'Script de carga e relatório' },
  { path: 'editor/', body: 'Editor de políticas (Angular + WASM)' },
  { path: 'docs/', body: 'Arquitetura AWS, ADRs e contratos' },
  { path: 'site/', body: 'Este site' },
]

function Metric({ label, value, keyMetric }: { label: string; value: number; keyMetric?: boolean }) {
  const pct = Math.min(100, (value / b.limit) * 100)
  return (
    <div className={`metric${keyMetric ? ' metric--key' : ''}`}>
      <dt>{label}</dt>
      <dd>
        {ms(value)}
        <small>ms</small>
      </dd>
      <div className="bar" aria-hidden>
        <span style={{ width: `${Math.max(pct, 1.5)}%` }} />
      </div>
    </div>
  )
}

export function Technical() {
  return (
    <section className="section" id="tecnico" aria-labelledby="tecnico-title">
      <div className="wrap">
        <SectionHead n="03" eyebrow="Parte técnica" title={<span id="tecnico-title">Como o vou funciona por dentro.</span>}>
          Um compilador em Go {v.go} que usa o parser do <code>cel-go</code>, a aritmética decimal do <code>apd</code> e geração de
          código determinística. O mesmo código roda na CLI, dentro do binário gerado e, em WebAssembly, no editor.
        </SectionHead>

        <div className="block">
          <BlockHead id="pipeline" title="O pipeline do compilador">
            <code>vou check</code> faz as cinco primeiras etapas; <code>test</code>, <code>build</code> e <code>image</code>{' '}
            seguem até o harness. Um erro em qualquer etapa para tudo e aponta o nó, a linha e a coluna.
          </BlockHead>
          {(['check', 'build'] as const).map((kind) => (
            <div className="pipeline-row" key={kind}>
              <p className="pipeline-row__label">
                {kind === 'check' ? (
                  <>
                    <code>vou check</code> analisa
                  </>
                ) : (
                  <>
                    <code>test</code> · <code>build</code> · <code>image</code> geram e testam
                  </>
                )}
              </p>
              <ol className="pipeline" data-kind={kind} start={kind === 'check' ? 1 : 6}>
                {PIPELINE.map((p, i) => ({ p, i }))
                  .filter(({ p }) => p.kind === kind)
                  .map(({ p, i }) => (
                    <li key={p.name} data-kind={p.kind}>
                      <span className="stage-n">{String(i + 1).padStart(2, '0')}</span>
                      <strong>{p.name}</strong>
                      <p>{p.body}</p>
                      <p>
                        <code>{p.pkg}</code>
                      </p>
                    </li>
                  ))}
              </ol>
            </div>
          ))}
        </div>

        <div className="block">
          <div className="split">
            <div className="prose">
              <h3 id="politica">A política</h3>
              <p>
                Um contrato de entrada e saída e um flow de nós executados uma vez, em ordem. Vale a última atribuição de cada
                alvo, e dentro de um nó as atribuições são sequenciais.
              </p>
              <div className="table-wrap">
                <table>
                  <caption className="sr-only">Tipos de nó</caption>
                  <thead>
                    <tr>
                      <th>Nó</th>
                      <th>O que faz</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <th scope="row">
                        <code>rule</code>
                      </th>
                      <td>
                        <code>when</code> booleano, <code>then</code> e <code>else</code> opcional.
                      </td>
                    </tr>
                    <tr>
                      <th scope="row">
                        <code>expression</code>
                      </th>
                      <td>
                        Aplica todas as atribuições de <code>set</code>.
                      </td>
                    </tr>
                    <tr>
                      <th scope="row">
                        <code>decision_table</code>
                      </th>
                      <td>
                        Uma célula por input e uma expressão por output; acerto <code>first</code> ou <code>unique</code>.
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
              <p>
                Células de condição aceitam <code>"-"</code>, comparações (<code>"&gt; 0.6"</code>), literais, intervalos{' '}
                <code>"[a, b)"</code> e <code>"in [a, b]"</code>. Referência completa no{' '}
                <RepoLink path="README.md#formato-da-política">README</RepoLink> e no{' '}
                <RepoLink path="schema/policy.v1.json">JSON Schema</RepoLink>.
              </p>
            </div>
            <CodeBlock s={code.policy} max={620} />
          </div>
        </div>

        <div className="block">
          <div className="split">
            <div className="prose">
              <h3 id="expressoes">Expressões: sintaxe CEL, semântica decimal</h3>
              <p>
                O parse é feito pelo <code>cel-go</code> ({v.celGo}), mas a semântica numérica é do vou: o CEL não tem decimal e
                proíbe misturar <code>int</code> e <code>double</code>.
              </p>
              <ul>
                <li>
                  Todo número é <strong>decimal exato</strong> no contexto decimal128 do <code>apd</code> ({v.apd}), com 34 dígitos.
                  Nunca há <code>float64</code>.
                </li>
                <li>
                  Literais são lidos pelo texto; <code>int</code> e <code>decimal</code> se misturam, e <code>/</code> sempre produz
                  decimal. Divisão por zero é <code>evaluation_error</code>.
                </li>
                <li>
                  O JSON de entrada é lido com <code>UseNumber</code>, e a saída é escrita com a representação exata.
                </li>
                <li>
                  <code>var</code> é palavra reservada no CEL; o vou reescreve <code>var.</code> antes do parse.
                </li>
              </ul>
            </div>
            <CodeBlock s={code.cel} />
          </div>
          <div className="verdicts" style={{ marginTop: 24 }}>
            <div className="verdict verdict--yes">
              <h4>
                <CircleCheck size={17} aria-hidden /> Aceito
              </h4>
              <ul>
                <li>
                  literais e <code>input.x</code>, <code>var.x</code>, <code>output.x</code>
                </li>
                <li>
                  <code>+ - * /</code>, <code>== != &lt; &lt;= &gt; &gt;=</code>, <code>&amp;&amp; || !</code>
                </li>
                <li>
                  ternário <code>c ? a : b</code> e <code>x in [literais]</code>
                </li>
                <li>
                  <code>min</code>, <code>max</code>, <code>abs</code>, <code>round(x, casas[, modo])</code>
                </li>
              </ul>
            </div>
            <div className="verdict verdict--no">
              <h4>
                <CircleX size={17} aria-hidden /> Rejeitado, com o id do nó
              </h4>
              <ul>
                <li>
                  macros como <code>exists</code> e <code>all</code>
                </li>
                <li>métodos, indexação, listas e mapas</li>
                <li>
                  o operador <code>%</code>
                </li>
                <li>qualquer nome não declarado</li>
              </ul>
            </div>
          </div>
        </div>

        <div className="block">
          <BlockHead id="arredondamento" title="Arredondamento em três níveis">
            O modo é <strong>obrigatório</strong> na política, sem padrão implícito. Outputs decimais podem declarar{' '}
            <code>scale</code> e um modo próprio.
          </BlockHead>
          <div className="modes">
            <div className="mode">
              <code>half_up</code>
              <p className="ex">
                0,125 <span>→</span> 0,13
              </p>
              <p>Metade arredonda para cima.</p>
            </div>
            <div className="mode">
              <code>half_even</code>
              <p className="ex">
                0,125 <span>→</span> 0,12
              </p>
              <p>Metade vai para o par mais próximo.</p>
            </div>
            <div className="mode">
              <code>down</code>
              <p className="ex">
                0,129 <span>→</span> 0,12
              </p>
              <p>Trunca. Usado no IOF do exemplo.</p>
            </div>
          </div>
          <ol className="prose" style={{ marginTop: 20, paddingLeft: '1.25em' }}>
            <li>
              <strong>Intermediário:</strong> precisão total; só divisões inexatas arredondam, com o modo da política.
            </li>
            <li>
              <strong>Explícito:</strong> <code>round(x, n[, "modo"])</code> no meio do cálculo.
            </li>
            <li>
              <strong>Saída:</strong> cada output com <code>scale</code> é quantizado para exatamente essas casas, zeros à
              direita incluídos (<code>0.1000</code>). O trace registra o antes e o depois.
            </li>
          </ol>
        </div>

        <div className="block">
          <div className="split">
            <div className="prose">
              <h3 id="testes">Testes, oráculo e verificação cruzada</h3>
              <p>
                O arquivo de testes é obrigatório e se vincula à política por <code>product</code> e <code>version</code>.
                Decimais são comparados por valor depois do arredondamento de saída (<code>0.12</code> = <code>0.1200</code>), e
                outputs não listados no caso são ignorados.
              </p>
              <p>
                O IR tem duas execuções independentes: o <strong>interpretador</strong>, simples e direto, e o código Go gerado.
                O harness roda cada caso nos dois. Uma diferença entre eles não é falha da política: é uma{' '}
                <strong>divergência interna do compilador</strong>, saída <code>3</code>.
              </p>
              <p>
                Em <code>go test ./...</code>, um teste de propriedade compara o binário e o interpretador em milhares de inputs
                aleatórios, e os testes de paridade conferem o WASM do editor contra a CLI e contra o <code>POST /decide</code>.
              </p>
            </div>
            <CodeBlock s={code.tests} />
          </div>
        </div>

        <div className="block">
          <BlockHead id="servico" title="O serviço gerado">
            Cada binário atende uma política, na porta de <code>PORT</code> (padrão 8080). A resposta é a real, do exemplo{' '}
            <code>credito-pessoal</code>.
          </BlockHead>
          <CodeBlock s={code.decide} />
          <div className="split split--even" style={{ marginTop: 24 }}>
            <div className="prose">
              <div className="table-wrap">
                <table>
                  <caption className="sr-only">Rotas e respostas do serviço gerado</caption>
                  <thead>
                    <tr>
                      <th>Rota</th>
                      <th>Resposta</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <th scope="row">
                        <code>POST /decide</code>
                      </th>
                      <td>
                        <code>200</code> com <code>output</code>, <code>trace</code> e <code>policy</code>; <code>400</code> para
                        input inválido, com todas as violações; <code>422</code> para <code>unresolved</code> ou{' '}
                        <code>evaluation_error</code>.
                      </td>
                    </tr>
                    <tr>
                      <th scope="row">
                        <code>GET /policy</code>
                      </th>
                      <td>Produto, versão, digest e contratos.</td>
                    </tr>
                    <tr>
                      <th scope="row">
                        <code>GET /healthz</code>
                      </th>
                      <td>200 assim que o processo sobe: não há dependência externa.</td>
                    </tr>
                  </tbody>
                </table>
              </div>
              <p>
                O <code>digest</code> é o sha256 do arquivo da política. No trace, cada nó tem <code>outcome</code> (
                <code>then</code>, <code>else</code>, <code>skipped</code>, <code>row</code> com o índice a partir de 0,{' '}
                <code>no_match</code> ou <code>applied</code>) e as atribuições antes do arredondamento de saída.
              </p>
            </div>
            <CodeBlock s={code.invalid} wrap />
          </div>
        </div>

        <div className="block">
          <div className="split">
            <div className="prose">
              <h3 id="containers">Containers</h3>
              <p>
                <code>vou image</code> faz o <code>build</code> e um <code>docker build</code> multi-stage: compila com{' '}
                <code>golang:{v.go}</code> e copia só o binário para <code>gcr.io/distroless/static:nonroot</code>, sem shell e
                sem gerenciador de pacotes.
              </p>
              <ul>
                <li>
                  <code>CGO_ENABLED=0</code>, <code>-trimpath</code> e <code>-ldflags="-s -w"</code>: binário estático e
                  reprodutível.
                </li>
                <li>Roda como usuário sem privilégio, na porta 8080.</li>
                <li>
                  Tag <code>vou-&lt;produto&gt;:&lt;versão&gt;</code> e labels <code>vou.policy.digest</code> e{' '}
                  <code>vou.tests.digest</code>, que ligam a imagem aos arquivos exatos que a geraram.
                </li>
                <li>Na POC não há deploy: voltar uma versão é trocar a tag da imagem.</li>
              </ul>
            </div>
            <CodeBlock s={code.dockerfile} />
          </div>
        </div>

        <div className="block">
          <BlockHead id="editor" title="O editor: o compilador no navegador">
            O editor não reimplementa nada: o mesmo Go do compilador, compilado para WebAssembly (<code>cmd/vou-wasm</code>), roda
            num Web Worker.
          </BlockHead>
          <div className="lanes">
            <div className="lane">
              <span className="where">editor/ · Angular 20</span>
              <h4>Interface</h4>
              <ul>
                <li>
                  <code>yaml.Document</code> é a fonte única: cada edição é uma operação por caminho, que preserva comentários e
                  ordem.
                </li>
                <li>Pipeline do flow, grade de tabela com teclado, inspector de simulação, problemas e testes.</li>
              </ul>
            </div>
            <div className="wire" aria-hidden>
              <ArrowRight size={20} />
            </div>
            <div className="lane">
              <span className="where">Web Worker</span>
              <h4>Fila e isolamento</h4>
              <ul>
                <li>Debounce de 300 ms; respostas desatualizadas são descartadas.</li>
                <li>Chamadas acima de 5 s são canceladas e o worker reinicia.</li>
              </ul>
            </div>
            <div className="wire" aria-hidden>
              <ArrowRight size={20} />
            </div>
            <div className="lane lane--wasm">
              <span className="where">vou.wasm</span>
              <h4>
                <code>check</code> · <code>decide</code> · <code>runTests</code>
              </h4>
              <ul>
                <li>Diagnósticos com caminho, nó, linha e coluna; output e trace; resultado de cada caso.</li>
                <li>≈ 24 MB sem compressão, ≈ 5 MB com gzip, baixado uma vez.</li>
              </ul>
            </div>
          </div>
          <p className="bench-note">
            <a href={EDITOR_URL}>Abra o editor publicado</a> ou rode localmente com <code>make wasm</code> e{' '}
            <code>npm start</code> (<RepoLink path="editor/README.md" />).
          </p>
        </div>

        <div className="block">
          <BlockHead id="desempenho" title="Desempenho">
            {b.load.charAt(0).toUpperCase() + b.load.slice(1)}, contra a política {b.policy}. A latência é medida desde o instante
            agendado, então fila conta. As barras vão até o limite de p99 &lt; {b.limit} ms.
          </BlockHead>
          <dl className="metrics">
            <Metric label="p50" value={b.p50} />
            <Metric label="p90" value={b.p90} />
            <Metric label="p99" value={b.p99} keyMetric />
            <Metric label="p99.9" value={b.p999} />
            <Metric label="máx" value={b.max} />
          </dl>
          <p className="bench-note">
            {b.requests.toLocaleString('pt-BR')} requisições, {b.errors} erros, {b.machine}, em {b.date.split('-').reverse().join('/')}.
            Resultado: p99 de {ms(b.p99)} ms, {b.passed ? 'aprovado' : 'reprovado'} contra o limite de {b.limit} ms. Fonte:{' '}
            <RepoLink path="bench/report.md" />; para reproduzir, <code>bench/run.sh</code>.
          </p>
        </div>

        <div className="block">
          <BlockHead id="estrutura" title="Estrutura do repositório">
            Go {v.go} com poucas dependências: <code>cel-go</code> {v.celGo}, <code>apd</code> {v.apd}, <code>jsonschema</code>{' '}
            {v.jsonschema} e <code>yaml.v3</code> {v.yaml}.
          </BlockHead>
          <ul className="tree">
            {TREE.map((t) => (
              <li key={t.path}>
                <a href={repo(t.path)}>{t.path}</a>
                <span>{t.body}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  )
}
