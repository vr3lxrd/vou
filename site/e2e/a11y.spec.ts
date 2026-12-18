import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'

/** Violações graves (serious/critical) do axe na página atual. */
async function serious(page: Page) {
  const r = await new AxeBuilder({ page }).analyze()
  return r.violations
    .filter((v) => v.impact === 'serious' || v.impact === 'critical')
    .map((v) => `${v.id}: ${v.help} → ${v.nodes.slice(0, 3).map((n) => n.target.join(' ')).join(' | ')}`)
}

/** Rola até o fim para montar as demos (que entram por IntersectionObserver). */
async function mountAll(page: Page) {
  for (const id of ['o-que-e', 'deploy', 'tecnico']) {
    await page.locator(`#${id}`).scrollIntoViewIfNeeded()
  }
  for (const el of await page.locator('[data-demo]').all()) {
    await el.scrollIntoViewIfNeeded()
    await expect(el).toHaveAttribute('data-live', '')
  }
}

for (const theme of ['light', 'dark'] as const) {
  test(`sem violações graves de acessibilidade, tema ${theme === 'light' ? 'claro' : 'escuro'}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: theme, reducedMotion: 'reduce' })
    await page.addInitScript((t) => localStorage.setItem('vou-site-theme', t), theme)
    await page.goto('/vou/')
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme)
    await mountAll(page)
    expect(await serious(page)).toEqual([])
  })
}

test('sem violações graves na 404', async ({ page }) => {
  await page.goto('/vou/404.html')
  expect(await serious(page)).toEqual([])
})
