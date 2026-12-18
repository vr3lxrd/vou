// Gera src/generated/data.json a partir dos arquivos de origem do repositório,
// para que números e listas que mudam com o código não sejam copiados à mão.
import { readFileSync, readdirSync, writeFileSync, mkdirSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
export const ROOT = resolve(here, '../..')
const read = (p) => readFileSync(join(ROOT, p), 'utf8')

function fail(msg) {
  console.error(`data: ${msg}`)
  process.exit(1)
}

// ---- bench/report.md -------------------------------------------------------
function duration(text) {
  const m = /^([\d.]+)\s*(µs|us|ms|s)$/.exec(text.trim())
  if (!m) fail(`duração ilegível em bench/report.md: "${text}"`)
  const v = Number(m[1])
  return m[2] === 's' ? v * 1000 : m[2] === 'ms' ? v : v / 1000 // em ms
}

function bench() {
  const md = read('bench/report.md')
  const row = (name) => {
    const m = new RegExp(`^\\|\\s*${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*\\|\\s*([^|]+?)\\s*\\|`, 'm').exec(md)
    if (!m) fail(`linha "${name}" não encontrada em bench/report.md`)
    return m[1]
  }
  const item = (label) => {
    const m = new RegExp(`^- ${label}:\\s*(.+)$`, 'm').exec(md)
    if (!m) fail(`item "${label}" não encontrado em bench/report.md`)
    return m[1].trim()
  }
  const carga = item('Carga')
  const rps = /(\d+)\s*req\/s/.exec(carga)?.[1]
  const secs = /por\s*(\d+)s/.exec(carga)?.[1]
  return {
    policy: item('Política'),
    load: carga,
    machine: item('Máquina'),
    date: item('Data').slice(0, 10),
    rps: Number(rps),
    seconds: Number(secs),
    requests: Number(row('Requisições medidas')),
    errors: Number(row('Erros (status != 200)')),
    p50: duration(row('p50')),
    p90: duration(row('p90')),
    p99: duration(row('p99')),
    p999: duration(row('p99.9')),
    max: duration(row('máx')),
    limit: /p99 < (\d+)ms/.exec(md)?.[1] ? Number(/p99 < (\d+)ms/.exec(md)[1]) : 10,
    passed: /APROVADO/.test(md),
  }
}

// ---- go.mod ----------------------------------------------------------------
function versions() {
  const mod = read('go.mod')
  const go = /^go\s+(\S+)/m.exec(mod)?.[1]
  const dep = (path) => {
    const m = new RegExp(`^\\s*${path.replace(/[./]/g, '\\$&')}\\s+(v\\S+)`, 'm').exec(mod)
    if (!m) fail(`dependência ${path} não encontrada em go.mod`)
    return m[1]
  }
  if (!go) fail('diretiva go ausente em go.mod')
  return {
    go,
    celGo: dep('cel.dev/cel-go'),
    apd: dep('github.com/cockroachdb/apd/v3'),
    jsonschema: dep('github.com/santhosh-tekuri/jsonschema/v6'),
    yaml: dep('gopkg.in/yaml.v3'),
  }
}

// ---- ADRs ------------------------------------------------------------------
const plain = (md) =>
  md
    .replace(/\s*\(\[[^\]]+\.md\]\([^)]+\)\)/g, '') // "(link para outro .md)" sai
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1') // links
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\s+/g, ' ')
    .trim()

function firstSentence(text) {
  const t = plain(text)
  let depth = 0
  for (let i = 0; i < t.length; i++) {
    const c = t[i]
    if (c === '(') depth++
    else if (c === ')') depth = Math.max(0, depth - 1)
    else if (depth === 0 && (c === '.' || c === ':') && (i === t.length - 1 || t[i + 1] === ' ')) {
      return t.slice(0, i) + '.'
    }
  }
  return /[.!?]$/.test(t) ? t : `${t}.`
}

function adrs() {
  const dir = 'docs/arquitetura/aws/adr'
  const files = readdirSync(join(ROOT, dir)).filter((f) => /^\d{4}-.*\.md$/.test(f)).sort()
  if (!files.length) fail(`nenhum ADR em ${dir}`)
  return files.map((file) => {
    const md = read(`${dir}/${file}`)
    const title = /^# ADR (\d+):\s*(.+)$/m.exec(md)
    if (!title) fail(`título fora do padrão em ${file}`)
    const status = /\*\*Status:\*\*\s*(.+)$/m.exec(md)?.[1].trim() ?? '—'
    const decision = /^## Decisão\s*\n([\s\S]*?)(?=\n## |\n?$)/m.exec(md)
    if (!decision) fail(`seção "Decisão" ausente em ${file}`)
    let para = decision[1].trim().split(/\n\s*\n/)[0]
    if (para.startsWith('- ')) {
      // decisão em lista: o primeiro item, sem o rótulo "**Execução:**"
      para = para.split('\n')[0].replace(/^- (\*\*[^*]+:\*\*\s*)?/, '')
      para = para.charAt(0).toUpperCase() + para.slice(1)
    }
    return {
      id: title[1],
      title: title[2].trim(),
      status,
      decision: firstSentence(para),
      path: `${dir}/${file}`,
    }
  })
}

// ---- adaptacoes-vou.md -----------------------------------------------------
function adaptations() {
  const md = read('docs/arquitetura/aws/adaptacoes-vou.md')
  const section = /## Itens\s*\n([\s\S]*?)\n## /.exec(md)
  if (!section) fail('seção "Itens" ausente em adaptacoes-vou.md')
  const rows = section[1]
    .split('\n')
    .filter((l) => /^\|\s*A\d+\s*\|/.test(l))
    .map((l) => l.split('|').slice(1, -1).map((c) => c.trim()))
  if (!rows.length) fail('tabela de adaptações vazia')
  return rows.map(([id, prio, gap, need, proposal, change]) => ({
    id,
    priority: plain(prio),
    gap: plain(gap.replace(/\s*\(`[^)]*`[^)]*\)/g, '')), // tira as referências de linha
    need: plain(need),
    proposal: firstSentence(proposal),
    change: plain(change).replace(/`/g, ''),
  }))
}

// ---- exemplos --------------------------------------------------------------
function examples() {
  const policy = read('examples/credito-pessoal-yaml/policy.yaml')
  const tests = read('examples/credito-pessoal-yaml/policy.tests.yaml')
  const dockerfile = /const DockerfileTpl = `([\s\S]*?)`/.exec(read('internal/codegen/templates.go'))?.[1]
  if (!dockerfile) fail('DockerfileTpl não encontrado em internal/codegen/templates.go')
  const nodes = (policy.match(/^\s+- id: /gm) ?? []).length
  const cases = (tests.match(/^\s*- name: /gm) ?? []).length
  return {
    policy,
    tests,
    dockerfile: dockerfile.replace(/^# Code generated[^\n]*\n/, '').trimEnd(),
    nodes,
    cases,
  }
}

export function buildData() {
  return {
    generatedAt: new Date().toISOString().slice(0, 10),
    bench: bench(),
    versions: versions(),
    adrs: adrs(),
    adaptations: adaptations(),
    examples: examples(),
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const data = buildData()
  const out = join(here, '../src/generated/data.json')
  mkdirSync(dirname(out), { recursive: true })
  writeFileSync(out, JSON.stringify(data, null, 2) + '\n')
  console.log(
    `data: p99 ${data.bench.p99.toFixed(2)} ms · go ${data.versions.go} · cel-go ${data.versions.celGo} · ${data.adrs.length} ADRs · ${data.adaptations.length} adaptações · ${data.examples.cases} casos`,
  )
}
