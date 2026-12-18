import { Code, Caret, Prompt, Stage, Text, Window, type Act, type Layout } from '../../stageshow/kit'
import './compilador.css'

// O ciclo do compilador vou, sem cursor: a política fica atrás, o terminal
// roda check, test e image com a saída real da CLI, e o serviço gerado
// responde POST /decide num cartão satélite. O loop volta com um `clear`.

type S = {
  /** comandos já enviados (Enter) */
  ran: number
  /** linhas de saída visíveis, contadas em ordem */
  shown: number
  /** o comando sendo digitado */
  typed: string
  card: boolean
  /** o clear: o terminal esmaece antes de esvaziar */
  clearing: boolean
}

const PATH = '~/credito-pessoal'

const CMDS: { cmd: string; out: { text: React.ReactNode; key: string }[] }[] = [
  {
    cmd: 'vou check policy.yaml',
    out: [
      {
        key: 'check',
        text: (
          <>
            policy.yaml: <span className="ok">ok</span>
            <span className="dim cp-wide-only"> (credito-pessoal@2026.10.1, 6 nós)</span>
          </>
        ),
      },
    ],
  },
  { cmd: 'vou test policy.yaml', out: [{ key: 'test', text: <span className="ok">6 passed, 0 failed</span> }] },
  {
    cmd: 'vou image policy.yaml',
    out: [
      { key: 'img-test', text: <span className="ok">6 passed, 0 failed</span> },
      { key: 'img-pub', text: <span className="dim">publicado em out</span> },
      {
        key: 'img-tag',
        text: (
          <>
            imagem <span className="cp-tag">vou-credito-pessoal:2026.10.1</span> criada
          </>
        ),
      },
    ],
  },
]

const FIRST_LINE = CMDS.map((c, i) => CMDS.slice(0, i).reduce((n, x) => n + x.out.length, 0))
const TOTAL = CMDS.reduce((n, c) => n + c.out.length, 0)

const POLICY = [
  'flow:',
  '  - id: segmento',
  '    type: expression',
  '    set:',
  `      var.segmento: 'input.score > 0.8 ? "prime" : "standard"'`,
  '',
  '  - id: grade_taxa',
  '    type: decision_table',
  '    hit_policy: first',
  '    inputs: [var.segmento, input.canal]',
  '    outputs: [output.taxa]',
  '    rules:',
  '      - [prime, app, 0.09]',
  '      - [prime, "-", 0.10]',
  '      - ["-", "-", output.taxa]',
  '',
  '  - id: iof',
  '    type: expression',
]

const initial: S = { ran: 0, shown: 0, typed: '', card: false, clearing: false }
const POSTER: S = { ran: 3, shown: TOTAL, typed: '', card: true, clearing: false }

async function script(a: Act<S>) {
  await a.wait(900)
  // pausas de "trabalho" por comando: o check é rápido, test e image compilam
  const work = [450, 1300, 1500]
  for (let i = 0; i < CMDS.length; i++) {
    await a.type('typed', CMDS[i].cmd)
    await a.wait(320)
    a.set({ ran: i + 1, typed: '' })
    await a.wait(work[i])
    for (let k = 0; k < CMDS[i].out.length; k++) {
      a.set({ shown: FIRST_LINE[i] + k + 1 })
      await a.wait(k === CMDS[i].out.length - 1 ? 700 : 260)
    }
  }
  a.mark('decide')
  a.set({ card: true })
  await a.wait(3400)
  // reinício com causa visível: um clear limpa o terminal e o cartão sai
  await a.type('typed', 'clear')
  await a.wait(300)
  // o terminal limpa com o cartão ainda na tela; depois o cartão sai
  a.set({ clearing: true })
  await a.wait(280)
  a.snap({ ...initial, clearing: true, card: true })
  a.set({ clearing: false })
  await a.wait(500)
  a.set({ card: false })
  await a.wait(600)
}

function Terminal({ s, layout }: { s: S; layout: Layout }) {
  const compact = layout === 'compact'
  const path = compact ? '~' : PATH
  // o prompt ativo é o próximo bloco; ele aparece quando o comando anterior termina
  const ready = s.ran >= CMDS.length ? s.shown >= TOTAL : s.ran === 0 || s.shown >= FIRST_LINE[s.ran]
  return (
    <Window chrome="terminal" lights="grey" title={compact ? undefined : 'credito-pessoal — zsh'} className="cp-term" body={{ 'data-crop': '' }} data-card={s.card || undefined}>
      <div className="ss-term cp-term__body" data-clearing={s.clearing || undefined}>
        {compact && (
          <div className="cp-block cp-history">
            <Prompt path="~">cd credito-pessoal</Prompt>
            <Prompt path="~">git pull</Prompt>
          </div>
        )}
        {CMDS.map((c, i) =>
          i < s.ran ? (
            <div key={i} className="cp-block">
              <div className="cp-live__clip">
                <Prompt path={path}>{c.cmd}</Prompt>
              </div>
              {c.out.map((o, k) => (
                <div key={o.key} className="cp-out" data-in={FIRST_LINE[i] + k < s.shown || undefined}>
                  <div className="cp-out__line">{o.text}</div>
                </div>
              ))}
            </div>
          ) : i === s.ran ? (
            <div key={i} className="cp-block cp-block--live" data-in={ready || undefined}>
              <div className="cp-live__clip">
                <Prompt path={path}>
                  {s.typed}
                  <Caret still={s.typed.length > 0} />
                </Prompt>
              </div>
            </div>
          ) : null,
        )}
        {s.ran >= CMDS.length && (
          <div key="last" className="cp-block cp-block--live" data-in={ready || undefined}>
            <div className="cp-live__clip">
              <Prompt path={path}>
                {s.typed}
                <Caret still={s.typed.length > 0} />
              </Prompt>
            </div>
          </div>
        )}
      </div>
    </Window>
  )
}

function Response({ s }: { s: S }) {
  return (
    <div className="cp-card" data-in={s.card || undefined} data-target="card">
      <div className="cp-card__head">
        <span className="cp-method">POST</span>
        <Text className="cp-route">/decide</Text>
        <span className="cp-status">200</span>
      </div>
      <div className="cp-card__rows">
        <div className="cp-row">
          <Text className="cp-key">output.taxa</Text>
          <span className="cp-val cp-val--lead">0.1000</span>
        </div>
        <div className="cp-row">
          <Text className="cp-key">output.iof</Text>
          <span className="cp-val">38.00</span>
        </div>
        <div className="cp-row">
          <Text className="cp-key">output.aprovado</Text>
          <span className="cp-val">true</span>
        </div>
        <div className="cp-card__foot">
          <Text>credito-pessoal@2026.10.1</Text>
          <span className="cp-ms">0,7 ms</span>
        </div>
      </div>
    </div>
  )
}

export default function VouCompilador() {
  return (
    <Stage<S>
      width={1080}
      height={520}
      compact={{ below: 720, width: 358, height: 300 }}
      accent="#1a5fb4"
      fidelity="realistic"
      greys="cool"
      initial={initial}
      poster={POSTER}
      script={script}
      className="cp-stage"
    >
      {(s, _rect, layout) => (
        <>
          {layout === 'wide' && (
            <Window title="policy.yaml" className="cp-policy" body={{ className: 'cp-policy__body', 'data-crop': true }}>
              <Code lines={POLICY} start={24} />
            </Window>
          )}
          <Terminal s={s} layout={layout} />
          <Response s={s} />
        </>
      )}
    </Stage>
  )
}
