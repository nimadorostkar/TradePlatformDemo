import { expect, test } from '@playwright/test';
import { CRM, ROOT, registerClient, signIn } from './stack';

/**
 * A session ended at the CRM — signed out in XFIV Trade, a device revoked
 * under Security — must not come back from the gateway's restore cookie: GET
 * /session asks the CRM (cached at most 30 s per token) and answers a dead
 * session like no session at all, clearing the cookies.
 *
 * Needs a gateway built from this tree (scripts/dev.sh rebuilds it on start).
 */

test('a session ended at the CRM is not restored from the cookie', async ({
  page,
  request,
  context,
}) => {
  const client = await registerClient(request);
  await signIn(page, client.email, client.password);

  const crmCookie = (await context.cookies()).find((c) => c.name === 'tradeplatform_crm');
  expect(crmCookie, 'signing in leaves the session in the gateway cookie').toBeTruthy();
  const browserToken = Buffer.from(crmCookie!.value, 'base64url').toString();

  // Ended elsewhere, the way XFIV Trade's sign-out does: at the CRM directly.
  const out = await request.post(`${CRM}/client-api/logout`, {
    headers: { Authorization: `Bearer ${browserToken}` },
  });
  expect(out.status()).toBe(204);

  const restored = await page.request.get('/gateway/api/Authentication/session');
  expect(restored.status(), await restored.text()).toBe(204);
  expect((await context.cookies()).filter((c) => c.name.startsWith('tradeplatform_'))).toEqual([]);

  await page.goto(`${ROOT}/dashboard`);
  await expect(page.getByLabel('Email')).toBeVisible({ timeout: 30_000 });
});
