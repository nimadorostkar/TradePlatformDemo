import { expect, test, type Page } from '@playwright/test';
import { ROOT, pageHeading, registerClient, signIn, type Client } from './stack';

/**
 * Getting around the client area: every sidebar link opens its page under
 * its heading, earlier addresses still land on the page they meant, an
 * unknown address lands on the Dashboard, the menu drawer on small screens
 * opens and closes with Escape, and "Skip to content" moves focus to the
 * page. Signed in as a fresh client of its own (English, no data needed).
 */

/** Each sidebar link, the address it opens, and that page's heading. */
const SIDEBAR: { link: string; path: string; heading: string | RegExp }[] = [
  { link: 'Dashboard', path: '/dashboard', heading: /^Welcome back/ },
  { link: 'My accounts', path: '/accounts', heading: 'My accounts' },
  { link: 'Trading', path: '/trading', heading: 'Trading' },
  { link: 'Copy trading', path: '/copy-trading', heading: 'Copy trading' },
  { link: 'Wallet', path: '/wallet', heading: 'Wallet' },
  { link: 'Deposit', path: '/payments/deposit', heading: 'Deposit' },
  { link: 'Withdrawal', path: '/payments/withdrawal', heading: 'Withdrawal' },
  { link: 'Transfer', path: '/payments/transfer', heading: 'Transfer' },
  { link: 'History', path: '/history', heading: 'History' },
  { link: 'Partnership', path: '/partnership', heading: 'Partnership' },
  { link: 'Rewards', path: '/rewards', heading: 'Rewards' },
  { link: 'Verification', path: '/verification', heading: 'Verification' },
  { link: 'Profile', path: '/profile', heading: 'Profile' },
  { link: 'Security', path: '/security', heading: 'Security' },
  { link: 'Documents', path: '/documents', heading: 'Documents' },
  { link: 'Notifications', path: '/notifications', heading: 'Notifications' },
  { link: 'Support', path: '/support', heading: 'Support' },
  { link: 'Education', path: '/education', heading: 'Education' },
];

/** Earlier addresses (router.ts ALIASES) and where they land. */
const ALIASES: { from: string; to: string; heading: string }[] = [
  { from: '/settings', to: '/profile', heading: 'Profile' },
  { from: '/trading/accounts', to: '/accounts', heading: 'My accounts' },
  { from: '/payments', to: '/wallet', heading: 'Wallet' },
  { from: '/payments/history', to: '/history?tab=financial', heading: 'History' },
  { from: '/trading/performance', to: '/history?tab=trading', heading: 'History' },
];

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** The address bar is exactly `path` (with its query) under the client area. */
function at(path: string) {
  return new RegExp(`^[^?#]*${escape(ROOT + path)}$`);
}

/**
 * The sidebar, opening the menu drawer first where the screen is too small
 * for it (the hidden desktop sidebar is not matched by role).
 */
async function sidebar(page: Page) {
  const nav = page.getByRole('navigation', { name: 'Client area' });
  if (!(await nav.isVisible())) await page.getByRole('button', { name: 'Open menu' }).click();
  await expect(nav).toBeVisible();
  return nav;
}

let client: Client;

test.beforeAll(async ({ playwright }, testInfo) => {
  const request = await playwright.request.newContext({ baseURL: testInfo.project.use.baseURL });
  client = await registerClient(request);
  await request.dispose();
});

test.beforeEach(async ({ page }) => {
  await signIn(page, client.email, client.password);
});

test('every sidebar link opens its page with its heading', async ({ page }) => {
  for (const { link, path, heading } of SIDEBAR) {
    await test.step(link, async () => {
      const nav = await sidebar(page);
      await nav.getByRole('link', { name: link, exact: true }).click();
      await expect(page).toHaveURL(at(path));
      await expect(pageHeading(page)).toHaveText(heading);
      // The link shows which page is open.
      const current = page.getByRole('navigation', { name: 'Client area' }).getByRole('link', {
        name: link,
        exact: true,
      });
      if (await current.isVisible()) await expect(current).toHaveAttribute('aria-current', 'page');
    });
  }

  await test.step('Trading terminal leaves the client area', async () => {
    const nav = await sidebar(page);
    const terminal = nav.getByRole('link', { name: 'Trading terminal', exact: true });
    const href = await terminal.getAttribute('href');
    expect(href).toBeTruthy();
    expect(new URL(href as string, page.url()).pathname.startsWith(`${ROOT}/`)).toBe(false);
  });
});

test('earlier addresses land on the page they meant', async ({ page }) => {
  for (const { from, to, heading } of ALIASES) {
    await test.step(from, async () => {
      await page.goto(`${ROOT}${from}`);
      await expect(page).toHaveURL(at(to));
      await expect(pageHeading(page)).toHaveText(heading);
    });
  }
});

test('an unknown address lands on the Dashboard', async ({ page }) => {
  await page.goto(`${ROOT}/no-such-page`);
  await expect(page).toHaveURL(at('/dashboard'));
  await expect(pageHeading(page)).toHaveText(/^Welcome back/);
});

test('the menu drawer opens, and Escape closes it', async ({ page }) => {
  // The drawer is the small-screen sidebar: on a desktop, narrow the window.
  const viewport = page.viewportSize();
  if (!viewport || viewport.width >= 1024) {
    await page.setViewportSize({ width: 390, height: 844 });
  }
  const nav = page.getByRole('navigation', { name: 'Client area' });
  await expect(nav).toBeHidden();

  await page.getByRole('button', { name: 'Open menu' }).click();
  await expect(nav).toBeVisible();
  await expect(nav.getByRole('link', { name: 'Wallet', exact: true })).toBeVisible();

  await page.keyboard.press('Escape');
  await expect(nav).toBeHidden();

  // A link in the drawer opens its page and closes the drawer.
  await page.getByRole('button', { name: 'Open menu' }).click();
  await nav.getByRole('link', { name: 'Wallet', exact: true }).click();
  await expect(pageHeading(page)).toHaveText('Wallet');
  await expect(nav).toBeHidden();
});

test('"Skip to content" moves focus to the page', async ({ page }) => {
  // On a freshly loaded page it is the keyboard's first stop.
  await page.goto(`${ROOT}/dashboard`);
  await expect(pageHeading(page)).toBeVisible();
  await page.keyboard.press('Tab');
  const skip = page.getByRole('link', { name: 'Skip to content' });
  await expect(skip).toBeFocused();
  await expect(skip).toBeVisible();

  await page.keyboard.press('Enter');
  await expect(page.getByRole('main')).toBeFocused();
  await expect(page).toHaveURL(at('/dashboard'));
});
