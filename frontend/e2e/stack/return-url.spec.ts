import { expect, test, type Page } from '@playwright/test';
import { ROOT, pageHeading, registerClient, signIn } from './stack';

/**
 * Coming back from XFIV Trade: the terminal sends a signed-out or expired
 * visitor to the client area with ?returnUrl=<its own address>, and the
 * client area sends them back once they are signed in.
 *
 * Only the terminal's origin (VITE_TERMINAL_ORIGIN) and the client area's
 * own are accepted. The dev stack usually has no terminal origin configured,
 * so these specs return to an address on the client area's own origin — the
 * same code path, the same checks.
 */

/** An address on the client area's own origin, as XFIV Trade's would be on its. */
function sameOrigin(baseURL: string | undefined, path: string): string {
  return new URL(`${ROOT}${path}`, baseURL).href;
}

async function submitForm(page: Page, email: string, password: string) {
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
}

test('signing in goes back to the address the visitor came from', async ({
  page,
  request,
  baseURL,
}) => {
  const client = await registerClient(request);
  const target = sameOrigin(baseURL, '/accounts?from=terminal');

  await page.goto(`${ROOT}/dashboard?returnUrl=${encodeURIComponent(target)}`);
  await expect(page.getByLabel('Email')).toBeVisible();
  // Read once and taken out of the address bar.
  await expect(page).not.toHaveURL(/returnUrl/);

  await submitForm(page, client.email, client.password);
  await expect(page).toHaveURL(target, { timeout: 30_000 });
  await expect(pageHeading(page)).toHaveText('My accounts');
});

test('a return address on another site is ignored', async ({ page, request }) => {
  const client = await registerClient(request);
  await page.goto(
    `${ROOT}/dashboard?returnUrl=${encodeURIComponent('https://evil.example/collect?x=1')}`,
  );
  await expect(page).not.toHaveURL(/returnUrl/);

  await submitForm(page, client.email, client.password);
  await expect(pageHeading(page)).toHaveText(/^Welcome back/, { timeout: 30_000 });
  await expect(page).toHaveURL(new RegExp(`${ROOT}/dashboard$`));
});

test('signed in already: back once, then a link instead of a loop', async ({
  page,
  request,
  baseURL,
}) => {
  const client = await registerClient(request);
  await signIn(page, client.email, client.password);
  const target = sameOrigin(baseURL, '/wallet?from=terminal');
  const arrive = `${ROOT}/dashboard?returnUrl=${encodeURIComponent(target)}`;

  await test.step('goes back once the session has proved itself', async () => {
    await page.goto(arrive);
    await expect(page).toHaveURL(target, { timeout: 30_000 });
    await expect(pageHeading(page)).toHaveText('Wallet');
  });

  await test.step('sent straight back within ten seconds: stays and offers a link', async () => {
    await page.goto(arrive);
    const link = page.getByRole('link', { name: 'Continue to XFIV Trade' });
    await expect(link).toBeVisible({ timeout: 30_000 });
    await expect(link).toHaveAttribute('href', target);
    await expect(page).toHaveURL(new RegExp(`${ROOT}/dashboard$`));
    await expect(page.getByText('You are signed in.')).toBeVisible();
  });

  await test.step('the link goes there', async () => {
    await page.getByRole('link', { name: 'Continue to XFIV Trade' }).click();
    await expect(page).toHaveURL(target);
  });
});

test('?signup=1 with a return address: register, then go back', async ({ page, baseURL }) => {
  const target = sameOrigin(baseURL, '/accounts?from=signup');
  await page.goto(`${ROOT}/?signup=1&returnUrl=${encodeURIComponent(target)}`);
  await expect(page.getByRole('button', { name: 'Create demo account' })).toBeVisible();

  const stamp = `${Date.now()}-${Math.random().toString(16).slice(2, 8)}`;
  await page.getByLabel('Name').fill('Robin Stackwell');
  await page.getByLabel('Email').fill(`e2e-signup-${stamp}@example.test`);
  await page.getByLabel('Password', { exact: true }).fill(`e2e-${stamp}-Pass`);
  await page.getByRole('button', { name: 'Create demo account' }).click();

  await expect(page).toHaveURL(target, { timeout: 30_000 });
  await expect(pageHeading(page)).toHaveText('My accounts');
});
