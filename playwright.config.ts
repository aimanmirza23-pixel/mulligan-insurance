import { defineConfig } from '@playwright/test';

// Files end in .e2e.ts so `npm test` (Vitest) does not try to run them.
export default defineConfig({
  testDir: './e2e',
  testMatch: '**/*.e2e.ts',
  fullyParallel: true,
  timeout: 20_000,
  expect: { timeout: 3_000 },
  use: {
    baseURL: 'http://localhost:5199',
    viewport: { width: 1440, height: 900 },
    actionTimeout: 5_000,
    screenshot: 'only-on-failure',
    // PW_CHANNEL=chrome uses an installed Chrome instead of Playwright's Chromium.
    channel: process.env.PW_CHANNEL || undefined,
  },
  webServer: {
    command: 'npm run dev -- --port 5199 --strictPort',
    url: 'http://localhost:5199',
    reuseExistingServer: !process.env.CI,
  },
});
