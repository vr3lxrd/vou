import { GitMerge } from 'lucide-react'
import { Badge, Check, Roll, Stage, Text, Window, type Act, type Layout } from '../../stageshow/kit'
import './release.css'

// O release de uma política na AWS, sem cursor: o merge em vou-policies
// publica o release.json, a máquina vou-release roda as etapas uma a uma
// (cada uma conclui no próprio círculo), o green recebe o tráfego e o
// CURRENT do registro vira para a nova versão. Toca uma vez e segura o fim.

type S = {
  /** o merge chegou */
  merged: boolean
  /** a execução começou */
  run: boolean
  /** quantas etapas concluíram; a de índice `done` está rodando */
  done: number
  /** o bake avançou (0..1) */
  bake: number
  /** o tráfego foi para o green e o CURRENT virou */
  promoted: boolean
}

const initial: S = { merged: false, run: false, done: 0, bake: 0, promoted: false }

const STEPS = [
  { name: 'Validar release.json', where: 'Lambda', out: 'schema ok' },
  { name: 'vou test', where: 'CodeBuild', out: '6 passed, 0 failed' },
  { name: 'vou image → ECR', where: 'CodeBuild', out: 'sha256:4f1c…e9' },
  { name: 'Deploy green', where: 'ECS Fargate', out: '2/2 tarefas' },
  { name: 'Testes no green :8443', where: 'vou test --target', out: '6/6' },
  { name: 'Bake 15 min', where: 'CloudWatch', out: 'alarmes ok' },
  { name: 'Promover', where: 'ECS blue/green', out: '100% green' },
] as const

const BAKE = 5
const POSTER: S = { merged: true, run: true, done: STEPS.length, bake: 1, promoted: true }

const script = async (a: Act<S>) => {
  await a.wait(400)
  a.set({ merged: true })
  await a.wait(1100)
  a.set({ run: true })
  await a.wait(500)
  for (let i = 0; i < STEPS.length; i++) {
    if (i === BAKE) {
      // o bake é a etapa longa: a barra enche, comprimida
      a.set({ bake: 1 })
      await a.wait(1900)
    } else {
      await a.wait(i === 1 || i === 4 ? 1200 : 850)
    }
    if (i === STEPS.length - 1) a.set({ promoted: true })
    a.set({ done: i + 1 })
    await a.wait(160)
  }
  await a.wait(4000)
}

function Steps({ s }: { s: S }) {
  return (
    <ol className="rl-steps">
      {STEPS.map((st, i) => {
        const done = s.run && i < s.done
        const running = s.run && i === s.done
        return (
          <li key={st.name} className="rl-step" data-done={done || undefined} data-running={running || undefined}>
            <Check on={done} pending={running} size={16} />
            <span className="rl-step__name">{st.name}</span>
            <span className="rl-step__where">{st.where}</span>
            <span className="rl-step__out">
              {i === BAKE ? (
                <span className="rl-bake" data-full={s.bake > 0 || undefined}>
                  <span className="rl-bake__fill" />
                </span>
              ) : null}
              <span className="rl-step__val" data-in={done || undefined}>
                {st.out}
              </span>
            </span>
          </li>
        )
      })}
    </ol>
  )
}

function Execution({ s, layout }: { s: S; layout: Layout }) {
  const compact = layout === 'compact'
  const finished = s.done >= STEPS.length
  const content = (
    <>
      <div className="rl-head">
        <span className="rl-head__name">credito-pessoal</span>
        <span className="rl-head__ver">2026.11.0</span>
        <Badge tone={finished ? 'success' : s.run ? 'accent' : 'neutral'} dot className="rl-status">
          <Roll variant="fade">{finished ? 'Concluída' : s.run ? 'Em execução' : 'Aguardando'}</Roll>
        </Badge>
      </div>
      <Text className="rl-sub">gatilho: s3://vou-releases/credito-pessoal/release.json</Text>
      <Steps s={s} />
    </>
  )
  // no telefone a execução é um painel, não uma janela de desktop espremida
  if (compact)
    return (
      <div className="rl-panel">
        <div className="rl-panel__title">vou-release</div>
        {content}
      </div>
    )
  return (
    <Window title="vou-release — execução" className="rl-exec" body={{ className: 'rl-exec__body', 'data-crop': true }}>
      {content}
    </Window>
  )
}

function Merge({ s }: { s: S }) {
  return (
    <div className="rl-chip" data-in={s.merged || undefined}>
      <span className="rl-chip__icon">
        <GitMerge size={14} strokeWidth={2.2} />
      </span>
      <span className="rl-strong">Merge #128</span>
      <Text>vou-policies</Text>
    </div>
  )
}

const HISTORY = ['2026.10.1', '2026.09.2'] as const

function Registry({ s, layout }: { s: S; layout: Layout }) {
  // a nova versão entra no registro quando o green sobe; vira CURRENT ao promover
  const registered = s.run && s.done >= 4
  return (
    <div className="rl-card rl-reg" data-in={s.run || undefined}>
      <div className="rl-reg__head">
        <Text>vou-policy-registry</Text>
        <span className="rl-reg__key">CURRENT</span>
      </div>
      <div className="rl-reg__ver">
        <Roll>{s.promoted ? '2026.11.0' : '2026.10.1'}</Roll>
      </div>
      <div className="rl-traffic" data-green={s.promoted || undefined}>
        <span className="rl-traffic__blue" />
        <span className="rl-traffic__green" />
      </div>
      <div className="rl-traffic__legend">
        <span>
          <i className="rl-dot rl-dot--blue" />
          blue <Roll variant="fade">{s.promoted ? '0%' : '100%'}</Roll>
        </span>
        <span>
          <i className="rl-dot rl-dot--green" />
          green <Roll variant="fade">{s.promoted ? '100%' : '0%'}</Roll>
        </span>
      </div>
      {layout === 'wide' && (
        <div className="rl-hist">
          <div className="rl-hist__label">VERSION#</div>
          <div className="rl-hist__new" data-in={registered || undefined}>
            <div className="rl-hist__row">
              <span className="rl-hist__ver">2026.11.0</span>
              <span className="rl-hist__state" data-current={s.promoted || undefined}>
                <Roll variant="fade">{s.promoted ? 'current' : 'green'}</Roll>
              </span>
            </div>
          </div>
          {HISTORY.map((v, i) => (
            <div key={v} className="rl-hist__row">
              <span className="rl-hist__ver">{v}</span>
              <span className="rl-hist__state" data-current={(i === 0 && !s.promoted) || undefined}>
                {i === 0 ? <Roll variant="fade">{s.promoted ? 'anterior' : 'current'}</Roll> : 'anterior'}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

export default function VouRelease() {
  return (
    <Stage<S>
      width={1080}
      height={520}
      compact={{ below: 720, width: 358, height: 566 }}
      accent="#1a5fb4"
      fidelity="realistic"
      greys="cool"
      play="once"
      initial={initial}
      poster={POSTER}
      script={script}
      className="rl-stage"
    >
      {(s, _rect, layout) => (
        <>
          <Execution s={s} layout={layout} />
          {layout === 'wide' && <Merge s={s} />}
          <Registry s={s} layout={layout} />
        </>
      )}
    </Stage>
  )
}
