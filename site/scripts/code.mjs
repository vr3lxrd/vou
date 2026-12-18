// Destaque de sintaxe no build (shiki): gera src/generated/code.json com o HTML
// de cada exemplo, em dois temas (claro e escuro) por variáveis CSS.
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createHighlighter } from 'shiki'

const here = dirname(fileURLToPath(import.meta.url))
const ROOT = resolve(here, '../..')
const read = (p) => readFileSync(join(ROOT, p), 'utf8')
const snippet = (name) => readFileSync(join(here, '../content/snippets', name), 'utf8')

function between(text, start, endRe) {
  const i = text.indexOf(start)
  if (i < 0) throw new Error(`code: trecho "${start}" não encontrado`)
  const rest = text.slice(i)
  const m = endRe.exec(rest.slice(start.length))
  return m ? rest.slice(0, start.length + m.index) : rest
}

function sources() {
  const data = JSON.parse(readFileSync(join(here, '../src/generated/data.json'), 'utf8'))
  const tests = read('examples/credito-pessoal-yaml/policy.tests.yaml')
  const firstCases = between(tests, 'policy:', /\n\s*- name: standard/).trimEnd()
  const contratos = read('docs/arquitetura/aws/contratos.md')
  const releaseJson = /## `release\.json`[\s\S]*?```json\n([\s\S]*?)```/.exec(contratos)?.[1]
  if (!releaseJson) throw new Error('code: exemplo de release.json não encontrado em contratos.md')
  return {
    policy: { lang: 'yaml', title: 'examples/credito-pessoal-yaml/policy.yaml', code: data.examples.policy.replace(/^#[^\n]*\n/, '') },
    tests: { lang: 'yaml', title: 'policy.tests.yaml (trecho)', code: firstCases + '\n  # … mais 4 casos' },
    cli: { lang: 'shellscript', title: 'terminal', code: snippet('cli.sh') },
    cel: { lang: 'yaml', title: 'expressões', code: snippet('cel.yaml') },
    decide: { lang: 'http', title: 'POST /decide', code: snippet('decide.http') },
    invalid: { lang: 'http', title: 'input inválido → 400', code: snippet('invalid.http') },
    dockerfile: { lang: 'dockerfile', title: 'Dockerfile gerado por vou image', code: data.examples.dockerfile },
    release: { lang: 'json', title: 'releases/credito-pessoal/2026.10.2/release.json', code: releaseJson },
    rollback: { lang: 'jsonc', title: 'vou-policy-registry · item CURRENT', code: snippet('rollback.json') },
  }
}

const src = sources()
const hl = await createHighlighter({
  themes: ['github-light', 'github-dark-dimmed'],
  langs: [...new Set(Object.values(src).map((s) => s.lang))],
})
const LIGHT_FIX = { '#6A737D': '#57606A', '#22863A': '#116329', '#D73A49': '#CF222E' }
const out = {}
for (const [key, s] of Object.entries(src)) {
  const code = s.code.replace(/\s+$/, '')
  out[key] = {
    title: s.title,
    lang: s.lang,
    code,
    html: hl.codeToHtml(code, {
      lang: s.lang,
      themes: { light: 'github-light', dark: 'github-dark-dimmed' },
      defaultColor: false,
    })
      // cores do github-light abaixo de 4,5:1 sobre --code-bg trocadas pelas atuais do GitHub
      .replace(/--shiki-light:(#[0-9a-f]{6})/gi, (m, c) => `--shiki-light:${LIGHT_FIX[c.toUpperCase()] ?? c}`),
  }
}
writeFileSync(join(here, '../src/generated/code.json'), JSON.stringify(out, null, 2) + '\n')
console.log(`code: ${Object.keys(out).length} exemplos`)
