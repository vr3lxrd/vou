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

export async function openFile(page: Page, button: string, path: string) {
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.getByTestId(button).click()]);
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
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByTestId(button).click()]);
  const path = await dl.path();
  return { name: dl.suggestedFilename(), text: readFileSync(path!, 'utf8') };
}
