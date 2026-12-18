import raw from '../generated/data.json'
import codeRaw from '../generated/code.json'

export interface Bench {
  policy: string
  load: string
  machine: string
  date: string
  rps: number
  seconds: number
  requests: number
  errors: number
  p50: number
  p90: number
  p99: number
  p999: number
  max: number
  limit: number
  passed: boolean
}
export interface Adr {
  id: string
  title: string
  status: string
  decision: string
  path: string
}
export interface Adaptation {
  id: string
  priority: string
  gap: string
  need: string
  proposal: string
  change: string
}
export interface Snippet {
  title: string
  lang: string
  code: string
  html: string
}

export const data = raw as unknown as {
  generatedAt: string
  bench: Bench
  versions: { go: string; celGo: string; apd: string; jsonschema: string; yaml: string }
  adrs: Adr[]
  adaptations: Adaptation[]
  examples: { nodes: number; cases: number }
}
export const code = codeRaw as unknown as Record<
  'policy' | 'tests' | 'cli' | 'cel' | 'decide' | 'invalid' | 'dockerfile' | 'release' | 'rollback',
  Snippet
>

/** 1.05523 → "1,06" (ms, pt-BR) */
export function ms(v: number, digits = 2): string {
  return v.toLocaleString('pt-BR', { minimumFractionDigits: digits, maximumFractionDigits: digits })
}
