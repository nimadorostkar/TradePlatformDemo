import { defineConfig, devices } from '@playwright/test';

/**
 * Accessibility checks: axe (WCAG 2.2 A and AA rules) on the client area's
 * pages, in English and in Persian (right to left).
 *
 * Unlike the default E2E suite, these run against a local dev stack that is
 * already running (vite on :3100 with demomarket behind /crm), signed in as
 * the local seed client, because the pages need their real data to render.
 * Never point A11Y_BASE_URL at production: the spec signs in and saves the
 * profile's language.
 *
 *   npm run test:a11y
 *   A11Y_CHANNEL=chrome npm run test:a11y   (with the installed Chrome)
 */
export default defineConfig({
  testDir: './e2e/a11y',
  reporter: [['list']],
  workers: 1,
  timeout: 300_000,
  use: {
    baseURL: process.env.A11Y_BASE_URL ?? 'http://localhost:3100',
    trace: 'retain-on-failure',
    // A11Y_CHANNEL=chrome uses the installed Chrome instead of Playwright's own.
    channel: process.env.A11Y_CHANNEL,
  },
  projects: [
    {
      name: 'desktop',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } },
    },
    { name: 'mobile', use: { ...devices['Pixel 5'] } },
  ],
});
