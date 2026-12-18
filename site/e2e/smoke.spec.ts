import { existsSync } from 'node:fs'
import { expect, test } from '@playwright/test'

test('a página carrega com os três tópicos e o tema troca', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' })
  await page.goto('/vou/')
  await expect(page.locator('h1')).toBeVisible()
  for (const id of ['o-que-e', 'deploy', 'tecnico']) await expect(page.locator(`#${id}`)).toHaveCount(1)
  const html = page.locator('html')
  await page.getByRole('button', { name: /tema/i }).click()
  await expect(html).toHaveAttribute('data-theme', 'dark')
  await page.reload()
  await expect(html).toHaveAttribute('data-theme', 'dark')
})

test('todos os links de âncora apontam para um id existente', async ({ page }) => {
  await page.goto('/vou/')
  const missing = await page.evaluate(() =>
    [...document.querySelectorAll<HTMLAnchorElement>('a[href^="#"]')]
      .map((a) => a.getAttribute('href')!.slice(1))
      .filter((id) => id && !document.getElementById(decodeURIComponent(id))),
  )
  expect(missing).toEqual([])
  await page.locator('nav a[href="#deploy"]').first().click()
  await expect(page).toHaveURL(/#deploy$/)
  await expect(page.locator('nav a[href="#deploy"]').first()).toHaveAttribute('aria-current', /.+/)
})

test('a 404 existe e leva de volta ao início', async ({ page }) => {
  const res = await page.goto('/vou/404.html')
  expect(res?.status()).toBe(200)
  await expect(page.locator('h1')).toBeVisible()
  await expect(page.locator('a[href="/vou/"]').first()).toBeVisible()
})

test('as demos montam e o botão de copiar copia', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await page.goto('/vou/')
  for (const el of await page.locator('[data-demo]').all()) {
    await el.scrollIntoViewIfNeeded()
    await expect(el).toHaveAttribute('data-live', '')
    await expect(el.locator('.ss-stage')).toBeVisible()
  }
  const copy = page.locator('[data-copy]').first()
  await copy.scrollIntoViewIfNeeded()
  await copy.click()
  await expect(copy).toHaveText(/Copiado/)
  expect((await page.evaluate(() => navigator.clipboard.readText())).length).toBeGreaterThan(0)
})

test.describe('a 390 px', () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })

  test('não há rolagem horizontal e as demos usam o desenho compacto', async ({ page }) => {
    await page.goto('/vou/')
    for (const el of await page.locator('[data-demo]').all()) {
      await el.scrollIntoViewIfNeeded()
      await expect(el).toHaveAttribute('data-live', '')
      await expect(el.locator('.ss-stage')).toHaveAttribute('data-layout', 'compact')
    }
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
    expect(overflow).toBeLessThanOrEqual(0)
  })
})

test('o editor publicado em /vou/editor/ abre e o motor fica pronto', async ({ page }) => {
  test.skip(!existsSync(new URL('../dist/editor/index.html', import.meta.url)), 'build sem o editor (use make site)')
  test.setTimeout(120_000)
  await page.goto('/vou/editor/')
  await expect(page.getByTestId('engine-status')).toHaveAttribute('data-status', 'ready', { timeout: 90_000 })
})
