import { Page, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

export const fixture = (name: string) => join(__dirname, 'fixtures', name);
export const example = (name: string) => join(__dirname, '..', '..', 'examples', name);

/** Força o fallback de arquivos (upload/download), previsível no Playwright. */
export async function useFallbackFiles(page: Page) {
  await page.addInitScript(() => {
    delete (window as any).showOpenFilePicker;
    delete (window as any).showSaveFilePicker;
  });
}

/** Ações que ficam no menu de arquivo da barra superior. */
const MENU_ITEMS = new Set(['btn-new', 'btn-open', 'menu-save', 'menu-open-tests', 'menu-new-tests', 'menu-save-tests']);

/** Clica num botão; se ele mora no menu de arquivo, abre o menu antes. */
export async function press(page: Page, testId: string) {
  if (MENU_ITEMS.has(testId)) await page.getByTestId('file-menu').click();
  await page.getByTestId(testId).click();
}

/** Espera o número de erros de validação mostrado no badge de problemas. */
export async function expectErrors(page: Page, n: number | 'some') {
  const badge = page.getByTestId('problems-badge');
  if (n === 'some') await expect(badge).not.toHaveAttribute('data-errors', '0');
  else await expect(badge).toHaveAttribute('data-errors', String(n));
}

/** Abre o painel de problemas, se estiver fechado. */
export async function openProblems(page: Page) {
  if ((await page.getByTestId('problems-panel').count()) === 0) await page.getByTestId('problems-badge').click();
  await expect(page.getByTestId('problems-panel')).toBeVisible();
}

export async function openFile(page: Page, button: string, path: string) {
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), press(page, button)]);
  await chooser.setFiles(path);
}

export async function ready(page: Page) {
  await page.goto('/');
  await expect(page.getByTestId('engine-status')).toContainText('motor');
  await expect(page.getByTestId('engine-status')).toHaveAttribute('data-status', 'ready');
}

/** Espera o check ao vivo terminar (debounce + WASM). */
export async function settled(page: Page) {
  await page.waitForTimeout(450);
  await page.waitForFunction(() => !(window as any).__vou.checking(), undefined, { timeout: 10_000 });
}

export async function save(page: Page, button = 'btn-save') {
  const [dl] = await Promise.all([page.waitForEvent('download'), press(page, button)]);
  const path = await dl.path();
  return { name: dl.suggestedFilename(), text: readFileSync(path!, 'utf8') };
}
