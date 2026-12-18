// Verifica, sem rede, os links do site gerado:
//  - todo caminho do repositório usado com repo() existe no checkout;
//  - âncoras #x em arquivos Markdown batem com um título do arquivo (slug do GitHub);
//  - toda âncora interna (#x e /vou/#x) existe no HTML gerado;
//  - todo recurso /vou/... referenciado existe em dist/ (exceto /vou/editor/, montado à parte).
import { existsSync, readFileSync, statSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const site = join(dirname(fileURLToPath(import.meta.url)), '..')
const ROOT = resolve(site, '..')
const dist = join(site, 'dist')
const errors = []

function githubSlug(text) {
  return text
    .trim()
    .toLowerCase()
    .replace(/<[^>]+>/g, '')
    .replace(/[^\p{L}\p{N}\s_-]/gu, '')
    .replace(/\s/g, '-')
}
const headings = new Map()
function anchorsOf(file) {
  if (!headings.has(file)) {
    const md = readFileSync(join(ROOT, file), 'utf8').replace(/```[\s\S]*?```/g, '')
    const seen = new Map()
    const set = new Set()
    for (const m of md.matchAll(/^#{1,6}\s+(.+?)\s*#*\s*$/gm)) {
      const base = githubSlug(m[1])
      const n = seen.get(base) ?? 0
      seen.set(base, n + 1)
      set.add(n ? `${base}-${n}` : base)
    }
    headings.set(file, set)
  }
  return headings.get(file)
}

const decode = (s) => s.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#x27;/g, "'")

for (const page of ['index.html', '404.html']) {
  const html = readFileSync(join(dist, page), 'utf8')
  const ids = new Set([...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]))
  const home = page === 'index.html' ? ids : new Set([...readFileSync(join(dist, 'index.html'), 'utf8').matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]))
  for (const m of html.matchAll(/\s(?:href|src|srcSet|srcset)="([^"]+)"/g)) {
    const url = decode(m[1])
    if (url.startsWith('#')) {
      if (url !== '#' && !ids.has(url.slice(1))) errors.push(`${page}: âncora ${url} não existe`)
    } else if (url.startsWith('https://github.com/vr3lxrd/vou/')) {
      const rest = url.replace(/^https:\/\/github\.com\/vr3lxrd\/vou\/?/, '')
      if (!rest) continue
      const m2 = /^(blob|tree)\/main\/([^#]+)(?:#(.+))?$/.exec(rest)
      if (!m2) {
        errors.push(`${page}: link do GitHub fora do padrão: ${url}`)
        continue
      }
      const [, kind, file, anchor] = m2
      const path = decodeURIComponent(file)
      if (!existsSync(join(ROOT, path))) {
        errors.push(`${page}: ${path} não existe no repositório (${url})`)
        continue
      }
      const isDir = statSync(join(ROOT, path)).isDirectory()
      if (isDir !== (kind === 'tree')) errors.push(`${page}: ${path} usa /${kind}/ mas é ${isDir ? 'pasta' : 'arquivo'}`)
      if (anchor && path.endsWith('.md') && !anchorsOf(path).has(decodeURIComponent(anchor)))
        errors.push(`${page}: ${path} não tem o título #${decodeURIComponent(anchor)}`)
    } else if (url.startsWith('/vou/')) {
      const [p, hash] = url.split('#')
      if (p.startsWith('/vou/editor/')) continue
      if (p === '/vou/' || p === '/vou/index.html') {
        if (hash && !home.has(hash)) errors.push(`${page}: âncora /vou/#${hash} não existe`)
        continue
      }
      for (const one of p.split(',').map((s) => s.trim().split(' ')[0])) {
        if (!existsSync(join(dist, one.replace(/^\/vou\//, '')))) errors.push(`${page}: recurso ${one} não existe em dist/`)
      }
    }
  }
}

if (errors.length) {
  console.error(`check-links: ${errors.length} link(s) quebrado(s):`)
  for (const e of errors) console.error(`  - ${e}`)
  process.exit(1)
}
console.log('check-links: todos os links internos e do repositório existem')
