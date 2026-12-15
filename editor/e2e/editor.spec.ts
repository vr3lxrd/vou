import { expect, test } from '@playwright/test';
import { example, fixture, openFile, ready, save, settled, useFallbackFiles } from './helpers';

test.beforeEach(async ({ page }) => {
  await useFallbackFiles(page);
  await ready(page);
});

test('criar → editar → salvar (JSON)', async ({ page }) => {
  await page.getByTestId('welcome-new').click();
  await expect(page.getByTestId('new-product')).toBeVisible();
  await page.getByTestId('new-format').selectOption('json');
  await page.getByTestId('new-product').fill('cartao');
  await page.getByTestId('new-version').fill('1.0.0');
  await expect(page.getByTestId('new-ok')).toBeEnabled();
  await page.getByTestId('new-ok').click();

  await expect(page.getByTestId('file-name')).toContainText('policy.json');
  await settled(page);
  await expect(page.getByTestId('error-count')).toHaveText('0');
  await page.screenshot({ path: 'test-results/nova.png', fullPage: true });

  // edita a expressão do nó e o valor do metadado
  await page.getByTestId('node-0').click();
  const editor = page.getByTestId('expr-output.resultado').locator('.cm-content');
  await editor.click();
  await page.keyboard.press('ControlOrMeta+A');
  await page.keyboard.type('input.valor * 2');
  await settled(page);
  await expect(page.getByTestId('error-count')).toHaveText('0');
  await expect(page.getByTestId('dirty-indicator')).toBeVisible();

  const saved = await save(page);
  expect(saved.name).toBe('policy.json');
  expect(JSON.parse(saved.text).flow[0].set['output.resultado']).toBe('input.valor * 2');
  expect(saved.text.startsWith('{\n  "apiVersion"')).toBeTruthy();
  await expect(page.getByTestId('dirty-indicator')).toHaveCount(0);
});

test('abrir YAML com comentários → editar célula → salvar preserva comentários', async ({ page }) => {
  await openFile(page, 'welcome-open', fixture('policy-comments.yaml'));
  await expect(page.getByTestId('file-name')).toContainText('policy-comments.yaml');
  await settled(page);
  await expect(page.getByTestId('error-count')).toHaveText('0');

  await page.getByTestId('node-1').click();
  await expect(page.getByTestId('grid')).toBeVisible();
  await page.screenshot({ path: 'test-results/grade.png', fullPage: true });
  await page.getByTestId('cell-0-2').dblclick();
  await page.getByTestId('cell-edit').locator('.cm-content').click();
  await page.keyboard.press('ControlOrMeta+A');
  await page.keyboard.type('0.095');
  await page.keyboard.press('Escape');

  const saved = await save(page);
  expect(saved.text).toContain('# Política de teste com comentários');
  expect(saved.text).toContain('# contratos de entrada');
  expect(saved.text).toContain('# grade de taxas');
  expect(saved.text).toContain('# melhor caso');
  expect(saved.text).toContain('0.095');
});
