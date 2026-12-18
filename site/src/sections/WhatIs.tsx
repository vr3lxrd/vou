import { ArrowRight, Braces, Calculator, CircleCheck, Container, FileCode2, FlaskConical, Gauge, Github, MonitorPlay, Route, ShieldCheck } from 'lucide-react'
import type { ReactNode } from 'react'
import { Demo } from '../components/Demo'
import { BlockHead, RepoLink, SectionHead } from '../components/ui'
import { data, ms } from '../lib/data'
import { EDITOR_URL, REPO_URL, repo } from '../lib/repo'

const b = data.bench

export function Hero() {
  return (
    <div className="hero">
      <div className="wrap">
        <div className="hero__copy">
          <div>
            <p className="eyebrow">Motor de decisão declarativo</p>
            <h1 id="top-title">Da política em YAML a um serviço de decisão testado.</h1>
            <p className="hero__lead">
              O vou valida e testa cada política de decisão e a compila num binário Go estático, com imagem de container, que
              responde <code>POST /decide</code> em cerca de {ms(b.p99, 0)} ms. Número decimal exato, nenhuma regra sem teste.
            </p>
          </div>
          <div className="hero__actions">
            <a className="btn btn--primary" href={EDITOR_URL}>
              <MonitorPlay size={17} aria-hidden /> Abrir o editor
            </a>
            <a className="btn" href={REPO_URL}>
              <Github size={17} aria-hidden /> Ver no GitHub
            </a>
          </div>
        </div>
        <p className="hero__meta">
          <span>
            <CircleCheck size={15} aria-hidden /> p99 de {ms(b.p99)} ms a {b.rps} req/s
          </span>
          <span>
            <CircleCheck size={15} aria-hidden /> testes no binário e no interpretador
          </span>
          <span>
            <CircleCheck size={15} aria-hidden /> POC de substituição do FICO DM para precificação
          </span>
        </p>
        <div className="hero__demo">
          <Demo
            id="editor-v2"
            priority
            fade
            caption="Editor v2: trocar uma célula da tabela muda a simulação e reprova um teste na hora, sem salvar nem rodar nada."
          />
        </div>
      </div>
    </div>
  )
}

interface Feature {
  icon: ReactNode
  title: string
  body: ReactNode
  href: string
  more: string
}

const FEATURES: Feature[] = [
  {
    icon: <FileCode2 size={19} />,
    title: 'Política declarativa',
    body: (
      <>
        Inputs, vars, outputs e um flow de nós <code>rule</code>, <code>expression</code> e <code>decision_table</code>, em YAML
        ou JSON. O JSON Schema rejeita campo desconhecido.
      </>
    ),
    href: repo('README.md#formato-da-política'),
    more: 'Formato da política',
  },
  {
    icon: <ShieldCheck size={19} />,
    title: 'Análise estática',
    body: (
      <>
        Tipos, atribuição definida, dependência fora de ordem, linhas que se sobrepõem em tabelas <code>unique</code> e linhas
        inalcançáveis em <code>first</code>, antes de gerar uma linha de código.
      </>
    ),
    href: repo('README.md#análise-estática-vou-check'),
    more: 'O que o check pega',
  },
  {
    icon: <FlaskConical size={19} />,
    title: 'Testes obrigatórios',
    body: (
      <>
        Sem arquivo de testes não há build. Cada caso roda no binário gerado <strong>e</strong> no interpretador: se os dois
        discordam, a falha é do compilador (código 3), não da política.
      </>
    ),
    href: '#testes',
    more: 'Oráculo e verificação cruzada',
  },
  {
    icon: <Calculator size={19} />,
    title: 'Decimal exato',
    body: (
      <>
        <code>0.1 + 0.2</code> é <code>0.3</code>. Todo número é decimal de 34 dígitos, nunca <code>float64</code>, com modo de
        arredondamento obrigatório e <code>scale</code> por output.
      </>
    ),
    href: repo('README.md#expressões-sintaxe-cel-semântica-decimal'),
    more: 'Semântica decimal',
  },
  {
    icon: <Braces size={19} />,
    title: 'Expressões em CEL',
    body: (
      <>
        Sintaxe do CEL com o parser do <code>cel-go</code>, num subconjunto pequeno e checado: comparações, lógica, ternário,{' '}
        <code>in</code>, <code>min</code>, <code>max</code>, <code>abs</code> e <code>round</code>.
      </>
    ),
    href: '#expressoes',
    more: 'Subconjunto aceito',
  },
  {
    icon: <Container size={19} />,
    title: 'Binário e imagem distroless',
    body: (
      <>
        Cada política vira um binário Go estático e uma imagem <code>distroless/static:nonroot</code>, com o digest da política
        e dos testes nas labels.
      </>
    ),
    href: '#containers',
    more: 'O Dockerfile gerado',
  },
  {
    icon: <Route size={19} />,
    title: 'Trace de cada decisão',
    body: <>A resposta diz que nós rodaram, que linha da tabela casou e o que cada nó atribuiu, antes e depois do arredondamento.</>,
    href: '#servico',
    more: 'Resposta do /decide',
  },
  {
    icon: <MonitorPlay size={19} />,
    title: 'Editor no navegador',
    body: <>Validação, simulação e testes ao vivo rodando o próprio compilador em WebAssembly, sem backend e sem instalar nada.</>,
    href: EDITOR_URL,
    more: 'Abrir o editor',
  },
]

export function WhatIs() {
  return (
    <div className="section" style={{ paddingTop: 96 }}>
      <div className="wrap">
        <SectionHead n="01" eyebrow="O que é" title="Uma política, um arquivo de testes, um binário.">
          A política de decisão é um arquivo revisado em PR, como código. O compilador <code>vou</code> confere tipos e
          tabelas, roda os testes que acompanham a política e só então gera um serviço pequeno, que atende uma política e
          responde rápido. Nasceu como POC para trocar um motor de regras proprietário na precificação de crédito, com p99
          abaixo de {b.limit} ms e políticas que mudam a cada quinzena.
        </SectionHead>

        <div className="block">
          <BlockHead title="Do arquivo ao container, em quatro comandos">
            Cada comando inclui o anterior, e nada é publicado se um caso de teste falhar.
          </BlockHead>
          <ol className="steps">
            <li>
              <code>vou check</code>
              <p>Valida o schema, os nomes, os tipos, a atribuição definida e as tabelas.</p>
            </li>
            <li>
              <code>vou test</code>
              <p>Gera o código Go, compila e roda os casos no binário e no interpretador.</p>
            </li>
            <li>
              <code>vou build</code>
              <p>
                Igual a <code>test</code> e, se tudo passar, publica o binário, o código e o <code>manifest.json</code>.
              </p>
            </li>
            <li>
              <code>vou image</code>
              <p>
                <code>build</code> e um <code>docker build</code> multi-stage, com tag e labels de digest.
              </p>
            </li>
          </ol>
          <Demo id="compilador" caption="O ciclo completo da política de exemplo credito-pessoal, e o serviço gerado respondendo." />
          <div className="table-wrap" style={{ marginTop: 28, maxWidth: 'var(--read)' }}>
            <table>
              <caption className="sr-only">Códigos de saída da CLI vou</caption>
              <thead>
                <tr>
                  <th className="num">Saída</th>
                  <th>Significado</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td className="num"><code>0</code></td>
                  <td>Tudo certo.</td>
                </tr>
                <tr>
                  <td className="num"><code>1</code></td>
                  <td>Política ou testes inválidos, ou um caso falhando.</td>
                </tr>
                <tr>
                  <td className="num"><code>2</code></td>
                  <td>Uso incorreto da CLI.</td>
                </tr>
                <tr>
                  <td className="num"><code>3</code></td>
                  <td>Divergência interna do compilador: o binário gerado e o interpretador responderam diferente.</td>
                </tr>
                <tr>
                  <td className="num"><code>4</code></td>
                  <td>
                    Falha de ambiente (<code>go build</code>, <code>docker</code>).
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        <div className="block">
          <BlockHead id="features" title="O que vem junto" />
          <ul className="features">
            {FEATURES.map((f) => (
              <li className="feature" key={f.title}>
                <span className="feature__icon" aria-hidden>
                  {f.icon}
                </span>
                <h3>{f.title}</h3>
                <p>{f.body}</p>
                <a className="feature__more" href={f.href}>
                  {f.more} <ArrowRight size={14} aria-hidden />
                </a>
              </li>
            ))}
            <li className="feature feature--stat">
              <span className="feature__icon" aria-hidden>
                <Gauge size={19} />
              </span>
              <h3>Desempenho medido</h3>
              <p className="stat">
                {ms(b.p99)}
                <small>ms p99</small>
              </p>
              <p>
                A {b.rps} req/s por {b.seconds} s, {b.errors === 0 ? 'sem erros' : `${b.errors} erros`}, numa política de {b.policy.replace(/^[^(]*\(|\)$/g, '')}. O
                requisito é p99 abaixo de {b.limit} ms.
              </p>
              <a className="feature__more" href="#desempenho">
                Metodologia e números <ArrowRight size={14} aria-hidden />
              </a>
            </li>
          </ul>
          <p className="bench-note">
            A política de exemplo usada no site é <RepoLink path="examples/credito-pessoal-yaml/policy.yaml" /> ({data.examples.nodes}{' '}
            nós, {data.examples.cases} casos de teste).
          </p>
        </div>
      </div>
    </div>
  )
}
