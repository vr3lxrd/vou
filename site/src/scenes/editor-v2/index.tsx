import { Braces, Check, CircleCheck, CircleX, Code2, FlaskConical, FunctionSquare, GitBranch, Plus, Table2, Workflow } from 'lucide-react'
import type { ReactNode } from 'react'
import { Badge, Button, Roll, Segmented, Stage, States, Text, Window, type Act, type Layout } from '../../stageshow/kit'
import './vou.css'

// vou editor v2: a UX proposal for the policy editor's main screen (Flow).
// The v1 splits the work across a nav column, a flow card, a node card and a
// fixed 260px bottom panel that holds the simulator and the problem list.
// The v2 shown here:
//   - the flow is the sidebar, as a numbered pipeline that carries the trace
//     of the live simulation on each step ("prime", "linha 1", "aplicado");
//   - the simulator is a right inspector that re-runs on every change;
//   - the decision table groups its SE / ENTÃO columns and marks the row
//     that matched, 1-based, with a "casou" badge;
//   - the tests that cross this node sit under the table and re-run live;
//   - the toolbar says the state once: problems, tests, save.
//
// Story (13 s): the user switches canal from app to loja in the inspector,
// the match slides from row 1 to row 2 and taxa rolls; then edits row 2's
// result from 0.10 to 0.095, taxa rolls again and the test that expected
// 0.10 turns red in place (and the toolbar goes 5/6). Cmd+Z puts the value
// back, the test passes, and canal returns to app: the loop's caused reset.
//
// Real strings: the policy (credito-pessoal), its six node ids, the table,
// the inspector's inputs and outputs, and three test case names. All from
// examples/credito-pessoal-yaml in the vou repo.

type S = {
  canal: 0 | 1 // 0 app, 1 loja
  edit: boolean
  sel: boolean
  val: string
  cell: string // row 2's taxa
  wash: boolean
}

const initial: S = { canal: 0, edit: false, sel: false, val: '', cell: '0.10', wash: false }

const STEPS: { id: string; kind: 'expr' | 'rule' | 'table'; out: (s: S) => string }[] = [
  { id: 'segmento', kind: 'expr', out: () => 'prime' },
  { id: 'taxa_base', kind: 'rule', out: () => 'então' },
  { id: 'grade_taxa', kind: 'table', out: (s) => (s.canal ? 'linha 2' : 'linha 1') },
  { id: 'teto_taxa', kind: 'expr', out: () => 'aplicado' },
  { id: 'iof', kind: 'expr', out: () => 'aplicado' },
  { id: 'aprovacao', kind: 'rule', out: () => 'então' },
]

const KIND_ICON = {
  expr: <FunctionSquare size={14} strokeWidth={1.75} />,
  rule: <GitBranch size={14} strokeWidth={1.75} />,
  table: <Table2 size={14} strokeWidth={1.75} />,
}

const taxaOf = (s: S) => (s.canal ? (s.cell === '0.095' ? '0.0950' : '0.1000') : '0.0900')
const broken = (s: S) => s.cell === '0.095'

async function script(a: Act<S>) {
  const REST = a.layout === 'compact' ? { x: 240, y: 300 } : { x: 640, y: 122 }
  const compact = a.layout === 'compact'
  await a.wait(1000)

  // 1. canal: app -> loja. The match slides to row 2 and taxa rolls.
  a.mark('canal')
  await a.move({ at: 'seg-loja', x: 0.5, y: 0.55 })
  await a.wait(150)
  await a.click()
  await a.set({ canal: 1 })
  await a.move(REST, { duration: 700 })
  await a.wait(1300)

  // 2. Edit row 2's result in place: 0.10 -> 0.095
  a.mark('edit')
  await a.move({ at: 'cell', x: 0.45, y: 0.5 })
  await a.wait(150)
  await a.click({ at: 'cell', x: 0.45, y: 0.5 }, { double: true })
  a.put({ edit: true, sel: true, val: '0.10' })
  await a.move({ at: 'cell', x: 0.9, y: 1.9 }, { duration: 450 })
  await a.wait(150)
  a.put({ sel: false, val: '' })
  await a.type('val', '0.095', { interval: 90 })
  await a.wait(350)

  // 3. Enter commits: taxa rolls, the test that expected 0.10 fails in place
  a.mark('commit')
  await a.key('enter')
  a.put({ edit: false, cell: '0.095', wash: true })
  await a.wait(900)
  a.put({ wash: false, val: '' })
  await a.wait(compact ? 1800 : 2100)

  // 4. Cmd+Z: the value comes back, the test passes again
  a.mark('undo')
  await a.key('cmd+z')
  await a.set({ cell: '0.10', wash: true })
  await a.wait(700)
  a.put({ wash: false })
  await a.wait(500)

  // 5. canal back to app: the loop's start
  a.mark('back')
  await a.move({ at: 'seg-app', x: 0.5, y: 0.55 })
  await a.wait(150)
  await a.click()
  await a.set({ canal: 0 })
  await a.move(REST, { duration: 700 })
  await a.wait(900)
}

function Pipeline({ s }: { s: S }) {
  return (
    <div className="vx-side">
      <div className="vx-policy">
        <Text className="vx-policy__name">credito-pessoal</Text>
        <Text className="vx-policy__ver">v2026.10.1</Text>
      </div>
      <div className="vx-nav">
        <div className="vx-nav__item">
          <Braces size={14} strokeWidth={1.75} />
          <Text>Contrato</Text>
        </div>
        <div className="vx-nav__item" data-active>
          <Workflow size={14} strokeWidth={1.75} />
          <Text>Flow</Text>
        </div>
        <div className="vx-nav__item">
          <FlaskConical size={14} strokeWidth={1.75} />
          <Text>Testes</Text>
        </div>
        <div className="vx-nav__item">
          <Code2 size={14} strokeWidth={1.75} />
          <Text>Código</Text>
        </div>
      </div>
      <div className="vx-label">
        <Text>Pipeline</Text>
        <span className="vx-label__add">
          <Plus size={14} strokeWidth={1.75} />
        </span>
      </div>
      <ol className="vx-steps">
        {STEPS.map((st, i) => (
          <li key={st.id} className="vx-step" data-active={st.id === 'grade_taxa' || undefined}>
            <span className="vx-step__n">{i + 1}</span>
            <span className="vx-step__kind" data-kind={st.kind}>{KIND_ICON[st.kind]}</span>
            <Text className="vx-step__id">{st.id}</Text>
            <span className="vx-step__out">
              <Roll align="end">{st.out(s)}</Roll>
            </span>
          </li>
        ))}
      </ol>
    </div>
  )
}

const ROWS = [
  ['prime', 'app', '0.09'],
  ['prime', '—', 'cell'],
  ['—', '—', 'output.taxa'],
]

function Table({ s }: { s: S }) {
  const hit = s.canal ? 2 : 1
  return (
    <div className="vx-table" data-target="table">
      <div className="vx-tr vx-tr--group">
        <span className="vx-group" data-side="if">
          <Text>SE</Text>
        </span>
        <span className="vx-group" data-side="then">
          <Text>ENTÃO</Text>
        </span>
      </div>
      <div className="vx-tr vx-tr--head">
        <span className="vx-rn">#</span>
        <Text className="vx-col">var.segmento</Text>
        <Text className="vx-col">input.canal</Text>
        <Text className="vx-col vx-col--then">output.taxa</Text>
      </div>
      <div className="vx-rows">
        <span className="vx-hit" style={{ transform: `translateY(calc(${hit - 1} * var(--vx-row)))` }} />
        {ROWS.map((r, i) => (
          <div key={i} className="vx-tr" data-target={`row${i + 1}`} data-hit={hit === i + 1 || undefined}>
            <span className="vx-rn">{i + 1}</span>
            <span className="vx-td">{r[0]}</span>
            <span className="vx-td">{r[1]}</span>
            {r[2] === 'cell' ? (
              <span className="vx-td vx-td--then vx-cell" data-target="cell" data-cursor="pointer" data-edit={s.edit || undefined} data-wash={s.wash || undefined}>
                <span className="vx-ring" />
                <span className="vx-cell__text">
                  {s.edit ? (
                    <>
                      <span className="vx-sel" data-on={s.sel || undefined} data-typing>{s.val}</span>
                      <span className="vx-caret" data-hide={s.sel || undefined} key={s.val} />
                    </>
                  ) : (
                    <Roll>{s.cell}</Roll>
                  )}
                </span>
              </span>
            ) : (
              <span className="vx-td vx-td--then">{r[2]}</span>
            )}
            <span className="vx-match">
              <Badge tone="success" className="vx-match__badge" data-show={hit === i + 1 || undefined}>casou</Badge>
            </span>
          </div>
        ))}
      </div>
    </div>
  )
}

const CASES: { name: string; row: number; expect: string }[] = [
  { name: 'prime no app', row: 1, expect: '0.09' },
  { name: 'prime na loja', row: 2, expect: '0.10' },
  { name: 'standard com pa alto mantém taxa base', row: 3, expect: '0.18' },
]

function Cases({ s }: { s: S }) {
  return (
    <div className="vx-cases">
      <div className="vx-cases__head">
        <Text>Casos de teste que passam por este nó</Text>
      </div>
      {CASES.map((c) => {
        const fail = broken(s) && c.row === 2
        return (
          <div key={c.name} className="vx-case" data-fail={fail || undefined}>
            <States
              className="vx-case__icon"
              value={fail ? 'fail' : 'ok'}
              states={{
                ok: <CircleCheck size={16} strokeWidth={1.75} />,
                fail: <CircleX size={16} strokeWidth={1.75} />,
              }}
            />
            <Text className="vx-case__name">{c.name}</Text>
            <span className="vx-case__meta">
              <Roll align="end">{fail ? 'esperado 0.10 · obtido 0.095' : `linha ${c.row} · taxa ${c.expect}`}</Roll>
            </span>
          </div>
        )
      })}
    </div>
  )
}

function Inspector({ s, compact }: { s: S; compact: boolean }) {
  const input = (name: string, type: string, value: ReactNode) => (
    <div className="vx-in">
      <span className="vx-in__label">
        <Text className="vx-in__name">{name}</Text>
        <Text className="vx-in__type">{type}</Text>
      </span>
      {value}
    </div>
  )
  const canal = <Segmented className="vx-seg" items={['app', 'loja']} value={s.canal} targets={['seg-app', 'seg-loja']} cursor="pointer" />
  const taxa = (
    <span className="vx-big__value">
      <Roll delay={260}>{taxaOf(s)}</Roll>
    </span>
  )
  if (compact) {
    const fail = broken(s)
    return (
      <div className="vx-insp">
        <div className="vx-strip">
          <span className="vx-strip__in">
            <Text className="vx-in__name">canal</Text>
            {canal}
          </span>
          <span className="vx-strip__out">
            {taxa}
            <Text className="vx-big__label">output.taxa</Text>
          </span>
        </div>
        <div className="vx-case" data-fail={fail || undefined}>
          <States
            className="vx-case__icon"
            value={fail ? 'fail' : 'ok'}
            states={{ ok: <CircleCheck size={16} strokeWidth={1.75} />, fail: <CircleX size={16} strokeWidth={1.75} /> }}
          />
          <Text className="vx-case__name">prime na loja</Text>
          <span className="vx-case__meta">
            <Roll align="end">{fail ? 'obtido 0.095' : 'taxa 0.10'}</Roll>
          </span>
        </div>
      </div>
    )
  }
  return (
    <div className="vx-insp">
      <div className="vx-insp__head">
        <Text className="vx-insp__title">Simulação</Text>
        <Badge tone="accent" dot>ao vivo</Badge>
      </div>
      {input('score', 'decimal', <span className="vx-in__box">0.9</span>)}
      {input('pa', 'decimal', <span className="vx-in__box">10000</span>)}
      {input('canal', 'enum', canal)}
      {input('valor', 'decimal', <span className="vx-in__box">1000</span>)}
      <div className="vx-result">
        <div className="vx-result__head">
          <Text>Resultado</Text>
          <Badge tone="success">200</Badge>
        </div>
        <div className="vx-big">
          {taxa}
          <Text className="vx-big__label">output.taxa</Text>
        </div>
        <div className="vx-outs">
          <div className="vx-out">
            <Text className="vx-out__k">output.iof</Text>
            <span className="vx-out__v">3.80</span>
          </div>
          <div className="vx-out">
            <Text className="vx-out__k">output.aprovado</Text>
            <span className="vx-out__v">true</span>
          </div>
        </div>
      </div>
      <Button size="small" icon={<Plus size={14} strokeWidth={1.75} />} className="vx-save-case">
        Salvar como caso de teste
      </Button>
    </div>
  )
}

function Scene({ s, layout }: { s: S; layout: Layout }) {
  const compact = layout === 'compact'
  const dirty = broken(s)
  const lead = (
    <div className="vx-crumbs">
      <Text className="vx-file">policy.yaml</Text>
      <span className="vx-dirty" data-on={dirty || undefined} />
      <Text className="vx-crumbs__sep">/</Text>
      <Text className="vx-crumbs__node">grade_taxa</Text>
    </div>
  )
  const toolbar = (
    <div className="vx-tools">
      {!compact && (
        <Badge tone="success" icon={<Check size={12} strokeWidth={2.25} />}>
          Sem problemas
        </Badge>
      )}
      {!compact && (
        <Badge tone={dirty ? 'danger' : 'success'} className="vx-tests-badge">
          <Roll>{dirty ? '5/6 testes' : '6/6 testes'}</Roll>
        </Badge>
      )}
      <Button size="small" variant="primary" className="vx-save">
        Salvar
      </Button>
    </div>
  )
  const node = (
    <div className="vx-main">
      {!compact && <div className="vx-node">
        <span className="vx-node__kind">{KIND_ICON.table}</span>
        <div className="vx-node__text">
          <Text className="vx-node__id">grade_taxa</Text>
          <Text className="vx-node__sub">Tabela de decisão · 3 linhas</Text>
        </div>
      </div>}
      {!compact && (
        <div className="vx-controls">
          <span className="vx-controls__label">
            <Text>Acerto</Text>
          </span>
          <Segmented className="vx-seg vx-seg--policy" items={['primeira', 'única']} value={0} />
          <span className="vx-grow" />
          <Button size="small" variant="ghost" icon={<Plus size={14} strokeWidth={1.75} />}>
            Linha
          </Button>
          <Button size="small" variant="ghost" icon={<Plus size={14} strokeWidth={1.75} />}>
            Coluna
          </Button>
        </div>
      )}
      <Table s={s} />
      {!compact && <Cases s={s} />}
    </div>
  )
  return (
    <Window
      className="vx-window"
      lead={lead}
      toolbar={toolbar}
      sidebar={compact ? undefined : <Pipeline s={s} />}
      sidebarWidth={220}
      body={{ className: 'vx-body', 'data-crop': true }}
    >
      <div className="vx-cols">
        {node}
        <Inspector s={s} compact={compact} />
      </div>
    </Window>
  )
}

export default function VouEditorV2() {
  return (
    <Stage<S>
      width={1080}
      height={548}
      compact={{ below: 720, width: 358, height: 336 }}
      accent="#1a5fb4"
      fidelity="realistic"
      greys="cool"
      initial={initial}
      poster={{ ...initial, canal: 1, cell: '0.095' }}
      script={script}
      cursor={{ at: { wide: { x: 640, y: 122 }, compact: { x: 240, y: 300 } } }}
      className="vx-stage"
    >
      {(s, _rect, layout) => <Scene s={s} layout={layout} />}
    </Stage>
  )
}
