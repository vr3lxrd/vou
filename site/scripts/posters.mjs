// Tira os pôsteres das demos (public/posters/<id>.png e <id>-compact.png):
// sobe o Vite, emula movimento reduzido (o Stage mostra o `poster` da cena)
// e fotografa cada cena em 2x. Rode depois de mudar uma cena: npm run posters
import { chromium } from '@playwright/test'
import { mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'

const site = join(dirname(fileURLToPath(import.meta.url)), '..')
const out = join(site, 'public/posters')
mkdirSync(out, { recursive: true })
const only = process.argv.slice(2)

const server = await createServer({ root: site, logLevel: 'error', server: { port: 4399, strictPort: true } })
await server.listen()
const browser = await chromium.launch()
try {
  for (const [suffix, width] of [['', 1280], ['-compact', 390]]) {
    const page = await browser.newPage({ viewport: { width, height: 900 }, deviceScaleFactor: 2, reducedMotion: 'reduce' })
    await page.goto('http://localhost:4399/vou/', { waitUntil: 'networkidle' })
    const ids = await page.$$eval('[data-demo]', (els) => els.map((e) => e.getAttribute('data-demo')))
    for (const id of ids) {
      if (only.length && !only.includes(id)) continue
      const el = page.locator(`[data-demo="${id}"]`)
      await el.scrollIntoViewIfNeeded()
      await page.waitForSelector(`[data-demo="${id}"][data-live] .ss-stage`, { timeout: 30000 })
      await page.evaluate(() => document.fonts.ready)
      await page.addStyleTag({ content: 'html,body{background:transparent!important}.demo__stage{-webkit-mask-image:none!important;mask-image:none!important}' })
      await page.waitForTimeout(1200)
      const file = join(out, `${id}${suffix}.png`)
      await el.locator('.ss-fit').screenshot({ path: file, animations: 'disabled', omitBackground: true })
      console.log(`posters: ${id}${suffix}.png`)
    }
    await page.close()
  }
} finally {
  await browser.close()
  await server.close()
}
