import { expect, test } from '@playwright/test';
import { CRM, ROOT, registerClient, signIn } from './stack';

/**
 * One sign-out for the client area and XFIV Trade: the terminal's sign-out
 * ends in the client area's /sign-out address, which ends the CRM session,
 * clears the gateway's session cookies (the shared ones XFIV Trade signs in
 * with among them) and shows the sign-in screen with "You have signed out.".
 */

const SESSION_COOKIES = /^tradeplatform_/;

test('/sign-out ends the session everywhere', async ({ page, request, context }) => {
  const client = await registerClient(request);
  await signIn(page, client.email, client.password);

  // The browser's own CRM session: the token the gateway keeps in its
  // HttpOnly cookie (base64url) for every later restore.
  const crmCookie = (await context.cookies()).find((c) => c.name === 'tradeplatform_crm');
  expect(crmCookie, 'signing in leaves the session in the gateway cookie').toBeTruthy();
  const browserToken = Buffer.from(crmCookie!.value, 'base64url').toString();
  const before = await request.get(`${CRM}/client-api/me`, {
    headers: { Authorization: `Bearer ${browserToken}` },
  });
  expect(before.status()).toBe(200);

  await test.step('loading /sign-out lands on the sign-in screen at the root', async () => {
    await page.goto(`${ROOT}/sign-out`);
    await expect(page.getByText('You have signed out.')).toBeVisible({ timeout: 30_000 });
    await expect(page.getByLabel('Email')).toBeVisible();
    await expect(page).toHaveURL(new RegExp(`${ROOT || ''}/?$`));
  });

  await test.step('the CRM session is over and the cookies are gone', async () => {
    const after = await request.get(`${CRM}/client-api/me`, {
      headers: { Authorization: `Bearer ${browserToken}` },
    });
    expect(after.status()).toBe(401);
    expect((await context.cookies()).filter((c) => SESSION_COOKIES.test(c.name))).toEqual([]);
    // The API session of the same client (another device) is untouched.
    const other = await request.get(`${CRM}/client-api/me`, {
      headers: { Authorization: `Bearer ${client.token}` },
    });
    expect(other.status()).toBe(200);
  });

  await test.step('a reload stays signed out, still saying so', async () => {
    await page.reload();
    await expect(page.getByLabel('Email')).toBeVisible({ timeout: 30_000 });
    await expect(page.getByText('You have signed out.')).toBeVisible();
    await expect(page.getByRole('main')).toBeHidden();
  });

  await test.step('signing in again works, and the notice is gone after', async () => {
    await page.getByLabel('Email').fill(client.email);
    await page.getByLabel('Password', { exact: true }).fill(client.password);
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await expect(page.getByRole('main').getByRole('heading', { level: 1 })).toHaveText(
      /^Welcome back/,
      { timeout: 30_000 },
    );
    await page.getByRole('button', { name: 'Account menu' }).click();
    await page.getByRole('menuitem', { name: 'Sign out' }).click();
    await expect(page.getByLabel('Email')).toBeVisible();
    // The menu's sign-out says so too.
    await expect(page.getByText('You have signed out.')).toBeVisible();
  });
});

test('/sign-out when not signed in just shows the sign-in screen', async ({ page }) => {
  await page.goto(`${ROOT}/sign-out`);
  await expect(page.getByText('You have signed out.')).toBeVisible({ timeout: 30_000 });
  await expect(page.getByLabel('Email')).toBeVisible();
  await expect(page).not.toHaveURL(/sign-out/);
});
