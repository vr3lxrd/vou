import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { example, openFile, ready, settled, useFallbackFiles } from './helpers';

test.beforeEach(async ({ page }) => {
  await useFallbackFiles(page);
  await ready(page);
});

/** Violações graves (serious/critical) do axe na tela atual. */
async function serious(page: import('@playwright/test').Page) {
  const r = await new AxeBuilder({ page }).exclude('.cm-editor').analyze();
  return r.violations
    .filter((v) => v.impact === 'serious' || v.impact === 'critical')
    .map((v) => `${v.id}: ${v.help} → ${v.nodes.slice(0, 3).map((n) => n.target.join(' ')).join(' | ')}`);
}

test('sem violações graves de acessibilidade nas telas principais', async ({ page }) => {
  expect(await serious(page)).toEqual([]);
  await openFile(page, 'welcome-open', example('credito-pessoal-yaml/policy.yaml'));
  await settled(page);
  await openFile(page, 'menu-open-tests', example('credito-pessoal-yaml/policy.tests.yaml'));
  await page.getByTestId('nav-flow').click();
  await page.getByTestId('node-2').click();
  await page.getByTestId('sim-in-score').fill('0.9');
  await page.getByTestId('sim-in-pa').fill('0.2');
  await page.getByTestId('sim-in-canal-app').click();
  await page.getByTestId('sim-in-valor').fill('10000');
  await expect(page.getByTestId('sim-status')).toHaveText('200');
  await page.getByTestId('problems-badge').click();
  expect(await serious(page)).toEqual([]);
  await page.getByTestId('node-1').click();
  expect(await serious(page)).toEqual([]);
  for (const s of ['contracts', 'tests', 'source', 'syntax']) {
    await page.getByTestId(`nav-${s}`).click();
    expect(await serious(page), s).toEqual([]);
  }
});

test('pipeline e menus funcionam só com teclado', async ({ page }) => {
  await openFile(page, 'welcome-open', example('credito-pessoal-yaml/policy.yaml'));
  await settled(page);
  await page.getByTestId('node-0').focus();
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowDown');
  await expect(page.getByTestId('node-2')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('node-id')).toHaveValue('grade_taxa');
  // Alt+↑ move o nó uma posição para cima
  await page.keyboard.press('Alt+ArrowUp');
  await expect(page.getByTestId('node-1')).toHaveAttribute('data-node-id', 'grade_taxa');
  await expect(page.getByTestId('node-1')).toBeFocused();
  // menu de arquivo pelo teclado
  await page.getByTestId('file-menu').focus();
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('btn-new')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('btn-new')).toHaveCount(0);
  // segmented: setas trocam o valor
  await page.getByTestId('sim-in-canal-app').click();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByTestId('sim-in-canal')).toHaveAttribute('data-value', 'loja');
});
