import { defineConfig, devices } from '@playwright/test'

// Roda sobre o build (dist/), servido em /vou/ pelo vite preview, como no Pages.
// O editor só é testado se o build o incluiu (make site copia para dist/editor).
export default defineConfig({
  testDir: 'e2e',
  timeout: 60_000,
  fullyParallel: true,
  reporter: process.env.CI ? [['list'], ['github']] : 'list',
  use: { baseURL: 'http://localhost:4310', ...devices['Desktop Chrome'] },
  webServer: {
    command: 'npm run preview',
    url: 'http://localhost:4310/vou/',
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
  },
})
