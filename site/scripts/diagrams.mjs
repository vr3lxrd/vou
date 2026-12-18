// Renderiza os blocos Mermaid de docs/arquitetura/aws/diagramas/arquitetura.md
// para SVG no build (sem mermaid no navegador). As cores saem como
// var(--mm-*), que o site define para o tema claro e o escuro.
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const ROOT = resolve(here, '../..')
const SOURCE = 'docs/arquitetura/aws/diagramas/arquitetura.md'
const OUT = join(here, '../src/generated/diagrams')
const require = createRequire(import.meta.url)
const RENDERER = 5 // muda quando o pós-processamento muda, para invalidar o cache

// Cores "marcadoras": cada uma vira uma variável CSS depois da renderização.
const PALETTE = {
  '#0a0a01': 'var(--mm-node)',
  '#0a0a02': 'var(--mm-node-border)',
  '#0a0a03': 'var(--mm-text)',
  '#0a0a04': 'var(--mm-line)',
  '#0a0a05': 'var(--mm-cluster)',
  '#0a0a06': 'var(--mm-cluster-border)',
  '#0a0a07': 'var(--mm-label-bg)',
  '#0a0a08': 'var(--mm-db)',
}
const VARS = {
  primaryColor: '#0a0a01',
  mainBkg: '#0a0a01',
  primaryBorderColor: '#0a0a02',
  nodeBorder: '#0a0a02',
  primaryTextColor: '#0a0a03',
  textColor: '#0a0a03',
  nodeTextColor: '#0a0a03',
  titleColor: '#0a0a03',
  lineColor: '#0a0a04',
  clusterBkg: '#0a0a05',
  clusterBorder: '#0a0a06',
  edgeLabelBackground: '#0a0a07',
  secondaryColor: '#0a0a08',
  tertiaryColor: '#0a0a05',
}

export const FONT = 'ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif'

// direction: só no site, para caber na coluna de leitura (o documento continua igual)
const SLUGS = {
  'Contas e fluxo de release': { slug: 'contas', direction: 'TB' },
  'Rede (por conta)': { slug: 'rede' },
  'Blue/green de um serviço': { slug: 'blue-green' },
}

function blocks() {
  const md = readFileSync(join(ROOT, SOURCE), 'utf8')
  const out = []
  const re = /^## (.+)\n+```mermaid\n([\s\S]*?)```/gm
  for (let m; (m = re.exec(md)); ) {
    const title = m[1].trim()
    const conf = SLUGS[title]
    if (!conf) throw new Error(`diagrams: seção nova em ${SOURCE}: "${title}" (adicione a SLUGS)`)
    const code = conf.direction ? m[2].replace(/^flowchart \w+/, `flowchart ${conf.direction}`) : m[2]
    out.push({ title, slug: conf.slug, code })
  }
  if (!out.length) throw new Error(`diagrams: nenhum bloco mermaid em ${SOURCE}`)
  return out
}

function postprocess(svg, slug) {
  let s = svg
  s = s.replace(/rgba\(10, ?10, ?7, ?[\d.]+\)/g, 'var(--mm-label-bg)')
  for (const [hex, v] of Object.entries(PALETTE)) s = s.replaceAll(new RegExp(hex, 'gi'), v)
  // ids estáveis e únicos por diagrama
  s = s.replaceAll('mermaid-render', `mm-${slug}`)
  // largura fluida: o viewBox manda, o site decide o tamanho
  s = s.replace(/<svg([^>]*?)\swidth="100%"/, '<svg$1').replace(/style="max-width:[^"]*"/, '')
  const left = [...s.matchAll(/#[0-9a-f]{6}\b/gi)].map((m) => m[0].toLowerCase())
  return { svg: s, stray: [...new Set(left)] }
}

export async function renderDiagrams({ force = false } = {}) {
  mkdirSync(OUT, { recursive: true })
  const todo = []
  const index = []
  for (const b of blocks()) {
    const hash = createHash('sha256').update(`${RENDERER}\n${b.code}`).digest('hex').slice(0, 16)
    const file = join(OUT, `${b.slug}.svg`)
    index.push({ slug: b.slug, title: b.title, source: SOURCE })
    if (!force && existsSync(file) && readFileSync(file, 'utf8').startsWith(`<!-- ${hash} -->`)) continue
    todo.push({ ...b, hash, file })
  }
  writeFileSync(join(OUT, 'index.json'), JSON.stringify(index, null, 2) + '\n')
  if (!todo.length) {
    console.log(`diagrams: ${index.length} em cache`)
    return
  }

  const { chromium } = await import('@playwright/test')
  const browser = await chromium.launch()
  try {
    const page = await browser.newPage()
    await page.setContent(`<!doctype html><html><body style="font-family:${FONT}"></body></html>`)
    await page.addScriptTag({ path: require.resolve('mermaid/dist/mermaid.min.js') })
    await page.evaluate(
      ({ vars, font }) =>
        window.mermaid.initialize({
          startOnLoad: false,
          theme: 'base',
          themeVariables: { ...vars, fontFamily: font, fontSize: '14px' },
          flowchart: { htmlLabels: true, padding: 14, nodeSpacing: 40, rankSpacing: 52, curve: 'basis' },
          securityLevel: 'strict',
        }),
      { vars: VARS, font: FONT },
    )
    for (const b of todo) {
      const raw = await page.evaluate(async (code) => (await window.mermaid.render('mermaid-render', code)).svg, b.code)
      const { svg, stray } = postprocess(raw, b.slug)
      if (stray.length) console.warn(`diagrams: ${b.slug}: cores fora da paleta: ${stray.join(' ')}`)
      writeFileSync(b.file, `<!-- ${b.hash} -->\n${svg}\n`)
      console.log(`diagrams: ${b.slug}.svg (${(svg.length / 1024).toFixed(0)} KB)`)
    }
  } finally {
    await browser.close()
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  renderDiagrams({ force: process.argv.includes('--force') }).catch((e) => {
    console.error(e.message ?? e)
    process.exit(1)
  })
}
