import { defineConfig } from '@playwright/test'

const baseURL = 'http://127.0.0.1:4178'

export default defineConfig({
  testDir: './tests',
  testMatch: '*.spec.ts',
  fullyParallel: false,
  workers: 1,
  use: {
    baseURL,
    viewport: { width: 320, height: 740 },
    launchOptions: process.env.RECIPE_BOX_CHROMIUM ? {
      executablePath: process.env.RECIPE_BOX_CHROMIUM,
      args: ['--no-sandbox', '--disable-dev-shm-usage'],
    } : undefined,
  },
  webServer: {
    command: 'node tests/local-worker.mjs 4178',
    url: baseURL,
    timeout: 45_000,
  },
})
