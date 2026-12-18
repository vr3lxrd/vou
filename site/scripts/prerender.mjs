// Pré-renderiza index.html e 404.html a partir do build do cliente (dist/) e
// do build SSR (dist-ssr/), e registra os caminhos do repositório usados.
import { readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const site = join(dirname(fileURLToPath(import.meta.url)), '..')
const dist = join(site, 'dist')
const template = readFileSync(join(dist, 'index.html'), 'utf8')
const { render } = await import(pathToFileURL(join(site, 'dist-ssr/entry-server.js')).href)
const out = render()

const page = (p) => template.replace('<!--head-->', p.head).replace('<!--app-->', p.html)
writeFileSync(join(dist, 'index.html'), page(out.home))
// 404: sem o script das demos (não há demos), mas com o CSS e o tema
writeFileSync(join(dist, '404.html'), page(out.notFound))
writeFileSync(join(dist, 'repo-paths.json'), JSON.stringify(out.repoPaths, null, 2))
rmSync(join(site, 'dist-ssr'), { recursive: true, force: true })
console.log(`prerender: index.html e 404.html (${out.repoPaths.length} caminhos do repositório)`)
