import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

/**
 * axe on every client-area page, in English and Persian and in the dark
 * theme (see playwright.a11y.config.ts for how to run it). Each page must
 * have no WCAG 2.2 A or AA violation.
 */

/** The client area's path on the dev server; '' when it is served at the root. */
const ROOT = process.env.A11Y_ROOT ?? '/pa';
/** The local seed client (backend/cmd/demomarket/users.go). */
const EMAIL = process.env.A11Y_EMAIL ?? 'trader@example.com';
const PASSWORD = process.env.A11Y_PASSWORD ?? 'correct-password';

const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22a', 'wcag22aa'];

const PAGES = [
  '/dashboard',
  '/accounts',
  '/trading',
  '/copy-trading',
  '/wallet',
  '/payments/deposit',
  '/payments/withdrawal',
  '/payments/transfer',
  '/history',
  '/history?tab=trading',
  '/verification',
  '/partnership',
  '/rewards',
  '/support',
  '/profile',
  '/security',
  '/documents',
  '/notifications',
  '/education',
];

async function signIn(page: Page) {
  await page.goto(`${ROOT}/dashboard`);
  await page.getByLabel('Email').fill(EMAIL);
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.locator('main h1')).toBeVisible({ timeout: 30_000 });
}

/** Saves the Profile language and waits for the client area to switch. */
async function setLanguage(page: Page, language: 'en' | 'fa' | 'ar') {
  await page.goto(`${ROOT}/profile`);
  const select = page.locator('#pf-language');
  await expect(select).toBeVisible({ timeout: 30_000 });
  if ((await select.inputValue()) !== language) {
    await select.selectOption(language);
    await page.locator('form:has(#pf-language) button[type="submit"]').click();
  }
  await expect(page.locator('html')).toHaveAttribute('lang', language, { timeout: 15_000 });
}

/** Waits until the page has its data: a heading, and no loading spinner left in it. */
async function settle(page: Page) {
  await expect(page.locator('main h1')).toBeVisible({ timeout: 30_000 });
  await page.waitForLoadState('networkidle').catch(() => undefined);
  await expect(page.locator('main .animate-spin')).toHaveCount(0, { timeout: 30_000 });
}

function report(results: Awaited<ReturnType<AxeBuilder['analyze']>>) {
  return results.violations.map((v) => ({
    rule: v.id,
    impact: v.impact,
    help: v.help,
    nodes: v.nodes.slice(0, 5).map((n) => `${n.target.join(' ')} — ${n.failureSummary ?? ''}`),
  }));
}

const RUNS = [
  { language: 'en', theme: 'light' },
  { language: 'fa', theme: 'light' },
  { language: 'en', theme: 'dark' },
] as const;

for (const { language, theme } of RUNS) {
  test(`client area has no WCAG 2.2 AA violations (${language}, ${theme})`, async ({ page }) => {
    await page.addInitScript((value) => localStorage.setItem('pa.theme', value), theme);
    await signIn(page);
    await setLanguage(page, language);
    const found: Record<string, ReturnType<typeof report>> = {};
    try {
      for (const path of PAGES) {
        await test.step(path, async () => {
          await page.goto(`${ROOT}${path}`);
          await settle(page);
          if (language !== 'en') {
            await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
          }
          const results = await new AxeBuilder({ page }).withTags(TAGS).analyze();
          if (results.violations.length > 0) found[path] = report(results);
        });
      }
    } finally {
      if (language !== 'en') await setLanguage(page, 'en');
    }
    expect(found, JSON.stringify(found, null, 2)).toEqual({});
  });
}
