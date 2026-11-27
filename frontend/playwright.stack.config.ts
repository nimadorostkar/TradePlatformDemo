import { defineConfig, devices } from '@playwright/test';

/**
 * The stack suite: end-to-end specs that run against a local dev stack that
 * is already running (vite on :3100 with demomarket behind /crm), because
 * they need the real client area, CRM and payments behind it:
 *
 *   - a11y        axe (WCAG 2.2 A and AA) on every client-area page, in
 *                 English, Persian (right to left) and the dark theme,
 *                 signed in as the local seed client
 *   - navigation  the sidebar, old addresses, the mobile menu, skip link
 *   - mfa-sign-in turning on an authenticator app, then signing in with it
 *   - deposit     a card deposit through the hosted test checkout
 *   - withdrawal  a withdrawal with step-up, approved through the staff API
 *
 * Each spec but a11y registers its own fresh client, so the seed account is
 * never changed by them. Never point STACK_BASE_URL at production: the specs
 * register clients, move test money, approve withdrawals with the staff API
 * (STACK_ADMIN_TOKEN, the local dev token by default) and save the seed
 * client's language.
 *
 *   npm run test:stack
 *   npm run test:a11y                        (the axe spec only)
 *   STACK_CHANNEL=chrome npm run test:stack  (with the installed Chrome)
 *
 * A11Y_CHANNEL and A11Y_BASE_URL, the names from before this suite took in
 * more than the axe spec, still work.
 */
export default defineConfig({
  testDir: './e2e/stack',
  reporter: [['list']],
  workers: 1,
  timeout: 300_000,
  use: {
    baseURL: process.env.STACK_BASE_URL ?? process.env.A11Y_BASE_URL ?? 'http://localhost:3100',
    trace: 'retain-on-failure',
    // STACK_CHANNEL=chrome uses the installed Chrome instead of Playwright's own.
    channel: process.env.STACK_CHANNEL ?? process.env.A11Y_CHANNEL,
  },
  projects: [
    {
      name: 'desktop',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } },
    },
    { name: 'mobile', use: { ...devices['Pixel 5'] } },
  ],
});
