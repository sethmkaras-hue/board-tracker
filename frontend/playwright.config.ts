import { defineConfig } from '@playwright/test'
import { join } from 'node:path'

const output=process.env.UI_REVIEW_REPORT_DIR
export default defineConfig({
  testDir: './e2e',
  forbidOnly: !!process.env.CI,
  workers: output?1:undefined,
  timeout: output?60_000:30_000,
  outputDir: output?join(output,'artifacts'):undefined,
  reporter: output?[['list'],['json',{outputFile:join(output,'playwright.json')}]]:'list',
  snapshotPathTemplate: '{testDir}/../visual-baselines/{arg}{ext}',
  updateSnapshots: 'none',
  use: {
    baseURL: process.env.E2E_BASE_URL || 'http://127.0.0.1:5173',
    timezoneId: 'UTC',
    locale: 'en-US',
    deviceScaleFactor: 1,
    reducedMotion: 'reduce',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    launchOptions: { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined },
  },
})
