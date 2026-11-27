import { expect, test } from '@playwright/test';
import {
  Authenticator,
  ROOT,
  confirmStepUp,
  pageHeading,
  registerClient,
  signIn,
  submitSignIn,
} from './stack';

/**
 * Two-step verification with an authenticator app: a fresh client turns it
 * on from the Security page (confirming with their password first), saves
 * the recovery codes, signs out, and signs in again with their password and
 * a code. The codes come from the setup key the page shows, computed here
 * the way an authenticator app does (RFC 6238).
 */

test('turning on an authenticator app, then signing in with a code', async ({ page, request }) => {
  const client = await registerClient(request);
  await signIn(page, client.email, client.password, '/security');
  await expect(pageHeading(page)).toHaveText('Security');

  const card = page
    .locator('section')
    .filter({ has: page.getByRole('heading', { name: 'Authenticator app', exact: true }) });
  await expect(card.getByText('Off', { exact: true })).toBeVisible();

  let app: Authenticator;
  await test.step('set up the authenticator app', async () => {
    await card.getByRole('button', { name: 'Set up', exact: true }).click();
    // Changing how the account signs in needs a fresh confirmation; with no
    // second factor yet, that is the password.
    await confirmStepUp(page, { password: client.password });

    await expect(card.getByText('Setup key', { exact: true })).toBeVisible();
    // The key is shown in groups of four base32 characters.
    const key = card.getByText(/^[A-Z2-7]{4}( [A-Z2-7]{1,4})+$/);
    app = new Authenticator((await key.innerText()).replace(/\s+/g, ''));

    await card.getByLabel('Code from the app').fill(await app.nextCode());
    await card.getByRole('button', { name: 'Turn on', exact: true }).click();
  });

  await test.step('save the recovery codes', async () => {
    await expect(card.getByText('Save your recovery codes')).toBeVisible();
    await expect(card.getByRole('listitem')).toHaveCount(10);
    await card.getByRole('button', { name: 'I have saved them' }).click();
    await expect(card.getByText(/Two-step verification is on\./)).toBeVisible();
    await expect(card.getByText('On', { exact: true })).toBeVisible();
  });

  await test.step('sign out', async () => {
    await page.getByRole('button', { name: 'Account menu' }).click();
    await page.getByRole('menuitem', { name: 'Sign out' }).click();
    await expect(page.getByLabel('Email')).toBeVisible();
  });

  await test.step('sign in: the password alone is not enough', async () => {
    await submitSignIn(page, client.email, client.password);
    await expect(page.getByRole('heading', { name: 'Confirm it is you' })).toBeVisible();
    await expect(page.getByRole('main')).toBeHidden();

    const code = page.getByLabel('Code from your authenticator app');
    await code.fill(app.wrongCode());
    await page.getByRole('button', { name: 'Confirm', exact: true }).click();
    await expect(page.getByRole('alert')).toContainText('That code is not right');
    await expect(page.getByRole('main')).toBeHidden();
  });

  await test.step('sign in with the code the app shows now', async () => {
    await page.getByLabel('Code from your authenticator app').fill(await app.nextCode());
    await page.getByRole('button', { name: 'Confirm', exact: true }).click();
    await expect(pageHeading(page)).toHaveText(/^Welcome back, Robin/, { timeout: 30_000 });
    await expect(page).toHaveURL(new RegExp(`${ROOT}/dashboard$`));
  });

  await test.step('the Security page shows it on', async () => {
    await page.goto(`${ROOT}/security`);
    await expect(card.getByText('On', { exact: true })).toBeVisible();
  });
});
