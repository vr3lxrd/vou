import { ArrowUpRight, Boxes, Database, Eye, GitBranch, Hammer, ScrollText, TriangleAlert, Upload, Workflow } from 'lucide-react'
import type { ReactNode } from 'react'
import blueGreen from '../generated/diagrams/blue-green.svg?raw'
import contas from '../generated/diagrams/contas.svg?raw'
import rede from '../generated/diagrams/rede.svg?raw'
import { Demo } from '../components/Demo'
import { BlockHead, CodeBlock, Diagram, RepoLink, SectionHead } from '../components/ui'
import { code, data } from '../lib/data'
import { Md } from '../lib/md'
import { repo } from '../lib/repo'

const DIAGRAMS = 'docs/arquitetura/aws/diagramas/arquitetura.md'

const FLOW: { title: string; body: ReactNode }[] = [
  {
    title: 'PR e merge',
    body: (
      <>
        No repositório <code>vou-policies</code>, o PR roda <code>vou test</code> e confere que a versão é nova. O merge na{' '}
        <code>main</code> dispara o workflow de publish.
      </>
    ),
  },
  {
    title: 'Publicação no S3',
    body: (
      <>
        O workflow assume uma role por OIDC e grava a política, os testes e, por último, o <code>release.json</code> em{' '}
        <code>releases/&lt;produto&gt;/&lt;versão&gt;/</code>.
      </>
    ),
  },
  {
    title: 'Gatilho',
    body: (
      <>
        A regra do EventBridge só casa <code>*/release.json</code> e inicia o Step Functions <code>vou-release</code>.
      </>
    ),
  },
  {
    title: 'Validação e trava',
    body: (
      <>
        O workflow recalcula os sha256, registra <code>VERSION#</code> no DynamoDB e trava o produto, para duas releases não
        correrem juntas.
      </>
    ),
  },
  {
    title: 'Build e testes',
    body: (
      <>
        O CodeBuild roda <code>vou build</code> (testes no binário e verificação cruzada) e <code>vou image</code>, e envia a
        imagem ao ECR com tag imutável.
      </>
    ),
  },
  {
    title: 'Blue/green',
    body: (
      <>
        <code>UpdateService</code> com a estratégia <code>BLUE_GREEN</code> do ECS sobe o green ao lado do blue, sem tirar
        tráfego de ninguém.
      </>
    ),
  },
  {
    title: 'Testes no green',
    body: (
      <>
        Um hook confere <code>GET /policy</code> e roda o arquivo de testes da política contra o green, pelo listener de teste{' '}
        <code>:8443</code>.
      </>
    ),
  },
  {
    title: 'Promoção',
    body: (
      <>
        O tráfego vira, os alarmes vigiam o bake time de 15 minutos e uma transação marca a versão como <code>ACTIVE</code> no
        item <code>CURRENT</code>. O SNS avisa o resultado.
      </>
    ),
  },
]

const LAYERS: { icon: ReactNode; name: string; svc: ReactNode; role: string }[] = [
  {
    icon: <GitBranch size={17} />,
    name: 'Origem',
    svc: (
      <>
        GitHub <code>vou-policies</code>, branch protection, Actions
      </>
    ),
    role: 'Autoria, revisão em PR, vou test no PR, checagem de versão nova.',
  },
  {
    icon: <Upload size={17} />,
    name: 'Publicação',
    svc: (
      <>
        Actions (OIDC) → S3 <code>vou-releases</code>
      </>
    ),
    role: 'Bucket versionado com SSE-KMS. Política, testes e, por último, o release.json.',
  },
  {
    icon: <Workflow size={17} />,
    name: 'Orquestração',
    svc: <>EventBridge, Step Functions, Lambdas, SNS</>,
    role: 'Validar a release, garantir imutabilidade e idempotência, travar por produto, coordenar build e deploy.',
  },
  {
    icon: <Hammer size={17} />,
    name: 'Build',
    svc: <>CodeBuild, ECR</>,
    role: 'vou build e vou image; ECR com tags imutáveis, scan e pull-through cache para as imagens base.',
  },
  {
    icon: <Boxes size={17} />,
    name: 'Execução',
    svc: <>ECS Fargate, ALB interno, Route 53 privado, ACM</>,
    role: 'Um serviço por produto, com ≥ 2 tasks em ≥ 2 AZs, e o blue/green nativo com hook de testes e bake time.',
  },
  {
    icon: <Database size={17} />,
    name: 'Registro',
    svc: (
      <>
        DynamoDB <code>vou-policy-registry</code>
      </>
    ),
    role: 'Versão atual e anterior, histórico, trilha de auditoria e a flag de rollback. PITR, Streams e KMS.',
  },
  {
    icon: <Eye size={17} />,
    name: 'Observabilidade',
    svc: <>CloudWatch, CloudTrail</>,
    role: 'Alarmes do bake time, autoscaling, dashboards e auditoria de acesso.',
  },
  {
    icon: <ScrollText size={17} />,
    name: 'Auditoria de decisões',
    svc: <>Logs → Firehose → S3 → Athena</>,
    role: 'Sugestão: uma linha por decisão, com versão, digest, output e trace.',
  },
]

const PRIO_ORDER: Record<string, number> = { P0: 0, P1: 1, P2: 2 }

export function Deploy() {
  const adaptations = [...data.adaptations].sort((a, b) => (PRIO_ORDER[a.priority] ?? 9) - (PRIO_ORDER[b.priority] ?? 9))
  return (
    <section className="section section--band" id="deploy" aria-labelledby="deploy-title">
      <div className="wrap">
        <SectionHead n="02" eyebrow="Arquitetura de deploy" title={<span id="deploy-title">Do merge ao blue/green, sem passo manual.</span>}>
          O desenho leva o ciclo do vou para a AWS. O GitHub valida e publica; a AWS compila, testa de novo e só troca o tráfego
          quando a versão nova passa nos próprios testes. A versão ativa e o histórico ficam no DynamoDB, e voltar uma versão é
          gravar uma flag.
        </SectionHead>

        <div className="callout" role="note">
          <TriangleAlert size={18} aria-hidden />
          <p>
            <strong>Proposta</strong>, pendente de revisão com plataforma, segurança e o time de políticas. A POC do vou termina
            na imagem; esta arquitetura ainda não está implementada. O desenho completo está em{' '}
            <RepoLink path="docs/arquitetura/aws/README.md" />.
          </p>
        </div>

        <Demo id="release-aws" caption="A release 2026.11.0 de credito-pessoal, do merge à versão promovida no registro." />

        <div className="block">
          <BlockHead id="release" title="O caminho de uma release">
            Cada passo é um estado do workflow <code>vou-release</code> e deixa um evento no registro. Os caminhos de falha
            (digest divergente, versão repetida, testes reprovados no build ou no green, alarme no bake) estão em{' '}
            <RepoLink path="docs/arquitetura/aws/sequencias.md" />.
          </BlockHead>
          <div className="split">
            <ol className="flow">
              {FLOW.map((f) => (
                <li key={f.title}>
                  <div>
                    <strong>{f.title}</strong>
                    <p>{f.body}</p>
                  </div>
                </li>
              ))}
            </ol>
            <div style={{ position: 'sticky', top: 'calc(var(--nav-h) + 24px)' }}>
              <CodeBlock s={code.release} />
              <p className="bench-note">
                O <code>release.json</code> é o único gatilho e é gravado por último: uma publicação interrompida no meio não
                dispara nada. Contrato em <RepoLink path="docs/arquitetura/aws/contratos.md" />.
              </p>
            </div>
          </div>
        </div>

        <div className="block">
          <BlockHead id="topologia" title="Contas, serviços e fluxos">
            Os números nas setas seguem os passos da sequência de release. Todo o caminho de execução fica em subnets privadas, e
            o pull das imagens passa por VPC endpoints.
          </BlockHead>
          <Diagram svg={contas} title="Diagrama de contas e fluxo de release do vou na AWS" source={DIAGRAMS} min={760} />
        </div>

        <div className="block">
          <BlockHead id="camadas" title="Componentes por camada" />
          <ul className="layers">
            {LAYERS.map((l) => (
              <li className="layer" key={l.name}>
                <header>
                  <span aria-hidden>{l.icon}</span>
                  <h4>{l.name}</h4>
                </header>
                <p className="svc">{l.svc}</p>
                <p>{l.role}</p>
              </li>
            ))}
          </ul>
        </div>

        <div className="block">
          <div className="split split--even">
            <div className="prose">
              <h3 id="blue-green">Blue/green nativo do ECS</h3>
              <p>
                Cada produto é um serviço ECS Fargate com dois target groups. O listener de produção (<code>:443</code>) aponta
                para o blue; o listener de teste (<code>:8443</code>) aponta para o green assim que ele sobe.
              </p>
              <ul>
                <li>
                  O hook <code>POST_SCALE_UP</code> (Lambda) confere a versão e o digest em <code>GET /policy</code> e roda o
                  arquivo de testes da política contra o green (com <code>vou test --target</code>, a adaptação A8).
                </li>
                <li>
                  Se passar, o tráfego de produção vira para o green e começa o bake time de 15 minutos.
                </li>
                <li>
                  Durante o bake, os alarmes de p99 acima de 10 ms, 5xx acima de 0,5% e 422 acima do normal revertem o tráfego para
                  o blue sozinhos.
                </li>
              </ul>
              <p>
                Sem CodeDeploy: o blue/green é do próprio ECS. Decisão em{' '}
                <RepoLink path="docs/arquitetura/aws/adr/0004-ecs-fargate-blue-green-nativo.md">ADR 0004</RepoLink>; alarmes em{' '}
                <RepoLink path="docs/arquitetura/aws/observabilidade.md" />.
              </p>
            </div>
            <Diagram svg={blueGreen} title="Blue/green de um serviço: listeners de produção e de teste" source={DIAGRAMS} />
          </div>
        </div>

        <div className="block">
          <div style={{ marginBottom: 28 }}>
            <div className="prose">
              <h3 id="rede">Rede e consumidores</h3>
              <p>
                Na POC, quem chama o vou é uma API Java na mesma VPC. Ela resolve <code>&lt;produto&gt;.vou.interno</code> no
                Route 53 privado e fala com o ALB interno, que roteia por host para o serviço do produto.
              </p>
              <ul>
                <li>As tasks só aceitam tráfego do security group do ALB, na porta 8080.</li>
                <li>ECR, S3, DynamoDB, CloudWatch Logs e STS são alcançados por VPC endpoints, sem saída para a internet.</li>
                <li>
                  O cliente usa pool com keep-alive abaixo dos 60 s do ALB e timeout de cerca de 100 ms; <code>400</code> e{' '}
                  <code>422</code> não têm retry.
                </li>
              </ul>
              <p>
                Detalhes em <RepoLink path="docs/arquitetura/aws/rede.md" /> e{' '}
                <RepoLink path="docs/arquitetura/aws/consumidores.md" />.
              </p>
            </div>
          </div>
          <Diagram svg={rede} title="Rede por conta: subnets, ALB interno, tasks e endpoints" source={DIAGRAMS} min={640} />
        </div>

        <div className="block">
          <div className="split">
            <div className="prose">
              <h3 id="rollback">Registro de versões e rollback por flag</h3>
              <p>
                A tabela <code>vou-policy-registry</code> tem um item <code>CURRENT</code> por produto, um <code>VERSION#</code> por
                versão (status, digests, imagem, task definition, commit e PR) e um <code>EVENT#</code> por transição, que formam a
                trilha de auditoria.
              </p>
              <p>Para voltar uma versão, quem tem a role de operador grava a flag no item do produto:</p>
              <ol>
                <li>
                  o DynamoDB Streams dispara a Lambda <code>rollback-trigger</code>, que inicia o workflow{' '}
                  <code>vou-rollback</code>;
                </li>
                <li>
                  a task definition da versão anterior, já registrada, é reimplantada pelo mesmo blue/green, com hook e bake time,{' '}
                  <strong>sem rebuild</strong>;
                </li>
                <li>
                  uma transação marca a atual como <code>ROLLED_BACK</code>, a anterior como <code>ACTIVE</code> e zera a flag.
                </li>
              </ol>
              <p>
                "Anterior" segue a ordem de ativação, não o número da versão. Modelo em{' '}
                <RepoLink path="docs/arquitetura/aws/modelo-dados-dynamodb.md" />; operação no{' '}
                <RepoLink path="docs/arquitetura/aws/runbook.md">runbook</RepoLink>.
              </p>
            </div>
            <CodeBlock s={code.rollback} />
          </div>
        </div>

        <div className="block">
          <BlockHead id="adrs" title="Decisões de arquitetura">
            Cada decisão tem contexto, alternativas e consequências no seu ADR.
          </BlockHead>
          <ul className="adrs">
            {data.adrs.map((a) => (
              <li key={a.id}>
                <a href={repo(a.path)}>
                  <span className="id">{a.id}</span>
                  <span className="title">
                    <Md text={a.title} />
                  </span>
                  <span className="decision">
                    <Md text={a.decision} />
                  </span>
                  <ArrowUpRight className="go" size={16} aria-hidden />
                </a>
              </li>
            ))}
          </ul>
        </div>

        <div className="block">
          <BlockHead id="adaptacoes" title="O que falta no vou para esse fluxo">
            O desenho não muda o código. As lacunas estão mapeadas por prioridade: <strong>P0</strong> bloqueia o pipeline,{' '}
            <strong>P1</strong> é necessário para produção, <strong>P2</strong> é evolução. Mapa completo em{' '}
            <RepoLink path="docs/arquitetura/aws/adaptacoes-vou.md" />.
          </BlockHead>
          <div className="table-wrap">
            <table>
              <caption className="sr-only">Adaptações do vou para a arquitetura AWS</caption>
              <thead>
                <tr>
                  <th>#</th>
                  <th>Prio</th>
                  <th>Lacuna hoje</th>
                  <th>Proposta</th>
                  <th>Change sugerida</th>
                </tr>
              </thead>
              <tbody>
                {adaptations.map((a) => (
                  <tr key={a.id}>
                    <th scope="row">{a.id}</th>
                    <td>
                      <span className={`prio prio--${/^P\d$/.test(a.priority) ? a.priority : 'none'}`}>{a.priority}</span>
                    </td>
                    <td>
                      <Md text={a.gap} />
                    </td>
                    <td>
                      <Md text={a.proposal} />
                    </td>
                    <td>{a.change === '—' ? '—' : <code>{a.change.split(' ')[0]}</code>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </section>
  )
}

