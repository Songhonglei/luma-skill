import { defineConfig } from '@playwright/test'
import baseConfig from './playwright.config'

export default defineConfig({
  ...baseConfig,
  testMatch: 'pilot-registry.spec.ts',
  webServer: undefined,
  reporter: 'line',
  retries: 0,
  timeout: 300_000,
  use: {
    ...baseConfig.use,
    channel: process.env.PLAYWRIGHT_PILOT_CHANNEL || undefined,
    trace: 'off',
    screenshot: 'off',
  },
})
