import { defineConfig } from '@playwright/test'

const origin = process.env.RG_PREVIEW ?? 'http://127.0.0.1:4173'

export default defineConfig({
  testDir: './tests',
  testMatch: '**/*.spec.ts',
  workers: 1,
  timeout: 100_000,
  expect: { timeout: 15_000 },
  outputDir: './test-results',
  use: {
    baseURL: origin,
    actionTimeout: 15_000,
    viewport: { width: 1440, height: 900 },
    acceptDownloads: true,
    screenshot: 'only-on-failure',
  },
  projects: [
    { name: 'chrome', use: { browserName:'chromium', channel:'chrome' } },
    { name: 'msedge', use: { browserName:'chromium', channel:'msedge' } },
  ],
  webServer: process.env.RG_PREVIEW ? undefined : {
    command: 'npm run preview -- --host 127.0.0.1 --port 4173 --strictPort',
    url: origin,
    reuseExistingServer: true,
    timeout: 20_000
  },
})
