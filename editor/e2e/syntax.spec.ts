import { expect, test } from '@playwright/test';
import { example, openFile, ready, settled, useFallbackFiles } from './helpers';

test.beforeEach(async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await useFallbackFiles(page);
  await ready(page);
});

const entries = (page: import('@playwright/test').Page) => page.locator('[data-testid^="syntax-entry-"][data-status]');

test('syntax helper sem política: busca, filtros e cópia', async ({ page }) => {
  await page.getByTestId('btn-syntax').click();
  await expect(page.getByTestId('syntax-version')).toHaveText('cel-go v0.32.0');
  await expect(page.getByTestId('file-name')).toHaveCount(0);

  // busca "min": a função min vem primeiro, com sintaxe e exemplo
  await page.getByTestId('syntax-search').fill('min');
  const fnMin = page.getByTestId('syntax-entry-fn-min');
  await expect(entries(page).first()).toHaveAttribute('data-testid', 'syntax-entry-fn-min');
  await expect(fnMin).toContainText('min(a, b[, c...])');
  await expect(fnMin.getByTestId('syntax-entry-status')).toHaveText('aceito pelo vou');
  await expect(fnMin.getByTestId('syntax-example').first()).toBeVisible();

  // busca sem acento e em maiúsculas
  await page.getByTestId('syntax-search').fill('ARREDONDAMENTO');
  await expect(page.getByTestId('syntax-entry-dec-round')).toBeVisible();

  // operadores rejeitados pelo vou
  await page.getByTestId('syntax-search').fill('');
  await page.getByTestId('syntax-category').selectOption('operadores');
  await page.getByTestId('syntax-status').selectOption('rejeitado');
  await expect(page.getByTestId('syntax-entry-op-modulo')).toBeVisible();
  await expect(page.getByTestId('syntax-entry-op-indexacao')).toBeVisible();
  const n = await entries(page).count();
  expect(n).toBeGreaterThan(0);
  for (let i = 0; i < n; i++) await expect(entries(page).nth(i)).toHaveAttribute('data-status', 'rejeitado');
  await expect(page.getByTestId('syntax-entry-op-soma')).toHaveCount(0);
  await expect(page.getByTestId('syntax-entry-op-modulo')).toContainText('construção não suportada: operador %');
  await page.screenshot({ path: 'test-results/syntax-helper.png', fullPage: true });

  // copiar um exemplo: vai para a área de transferência
  const modulo = page.getByTestId('syntax-entry-op-modulo');
  await modulo.getByTestId('syntax-copy').first().click();
  await expect(modulo.getByTestId('syntax-copy').first()).toHaveText('copiado');
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('input.idade % 2');

  // exemplo não é editável
  const code = modulo.getByTestId('syntax-example-code').first().locator('.cm-content');
  await expect(code).toHaveAttribute('contenteditable', 'false');
  await code.click();
  await page.keyboard.type('xyz');
  await expect(code).toHaveText('input.idade % 2');

  // nenhum resultado: mensagem e filtros continuam visíveis
  await page.getByTestId('syntax-search').fill('zzz-nada');
  await expect(page.getByTestId('syntax-empty')).toHaveText('nenhuma entrada encontrada');
  await expect(page.getByTestId('syntax-category')).toBeVisible();
  await expect(page.getByTestId('syntax-status')).toBeVisible();

  // nenhuma política foi criada
  await page.getByTestId('syntax-back').click();
  await expect(page.getByTestId('welcome-new')).toBeVisible();
  await expect(page.getByTestId('file-name')).toHaveCount(0);
});

test('syntax helper com política aberta não altera o documento', async ({ page }) => {
  await openFile(page, 'welcome-open', example('credito-pessoal/policy.json'));
  await settled(page);
  await expect(page.getByTestId('dirty-indicator')).toHaveCount(0);
  const before = await page.evaluate(() => (window as any).__vou.policy.text());

  await page.getByTestId('nav-syntax').click();
  await page.getByTestId('syntax-search').fill('round');
  await page.getByTestId('syntax-status').selectOption('aceito');
  await page.getByTestId('syntax-entry-dec-round').getByTestId('syntax-copy').nth(1).click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('round(0.125, 2, "half_even")');

  await expect(page.getByTestId('dirty-indicator')).toHaveCount(0);
  expect(await page.evaluate(() => (window as any).__vou.policy.text())).toBe(before);

  // volta ao Flow normalmente
  await page.getByTestId('nav-flow').click();
  await expect(page.getByTestId('syntax-version')).toHaveCount(0);

  // o botão do topo também abre a seção, com a política aberta
  await page.getByTestId('btn-syntax').click();
  await expect(page.getByTestId('nav-syntax')).toHaveClass(/on/);
  await expect(page.getByTestId('syntax-version')).toBeVisible();
});
