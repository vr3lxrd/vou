import { expect, test } from '@playwright/test';

test('carrega o editor e o motor WASM', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByTestId('engine-status')).toContainText('motor 0.1.0');
  await page.screenshot({ path: 'test-results/welcome.png' });
});
