import { expect, test } from '@playwright/test';
import {
  CRM,
  ROOT,
  confirmStepUp,
  depositToWallet,
  expectWallet,
  pageHeading,
  registerClient,
  signIn,
  staffPost,
  type Operation,
} from './stack';

/**
 * A withdrawal back to the card: a fresh client who paid 300 USD in by test
 * card asks for 120 USD out of the wallet, confirms it is them in the
 * step-up dialog, sees it held for review, and sees it sent once staff
 * approve it through the staff API.
 *
 * What a fresh client needs for this, set up through the API: a complete
 * profile (withdrawals are refused without one) and the card deposit (made
 * through the API here; deposit.spec.ts drives it through the UI). No
 * identity verification is needed: card deposits are paid back to the card,
 * and only the part that goes to a bank account needs a verified one. The
 * client turns on no second factor, since that would pause withdrawals for a
 * day, so the step-up asks for the password.
 *
 * The CRM sends a withdrawal by itself once its review time has passed
 * (WITHDRAWAL_AUTO_APPROVE_SECONDS, 30 by default), so staff approve it as
 * soon as the page shows it pending; a 200 from the staff API is proof that
 * they, not the timer, did.
 */

test('a withdrawal to the card passes step-up, is held for review, then sent once staff approve it', async ({
  page,
  request,
}) => {
  const client = await registerClient(request, { profile: true });
  await depositToWallet(request, client, 300);

  await signIn(page, client.email, client.password, '/payments/withdrawal');
  await expect(pageHeading(page)).toHaveText('Withdrawal');
  const main = page.getByRole('main');
  const source = page.getByLabel('From', { exact: true });

  await test.step('ask for 120 USD back to the card', async () => {
    await expect(source).toHaveValue('wallet');
    await expect(source.locator('option:checked')).toHaveText(/300\.00 USD available/);
    await page.getByLabel('Amount (USD)').fill('120');
    // The preview: all of it goes back to the card that paid it in.
    await expect(main.getByText('Where it goes')).toBeVisible();
    await expect(main.getByText('Visa test card •••• 4242')).toBeVisible();
  });

  let op: Operation;
  await test.step('confirm it is you', async () => {
    const created = page.waitForResponse(
      (response) =>
        new URL(response.url()).pathname === `${CRM}/client-api/withdrawals` &&
        response.request().method() === 'POST' &&
        response.status() === 201,
    );
    await page.getByRole('button', { name: 'Withdraw', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Confirm it is you' });
    await expect(dialog).toContainText('Withdraw funds');
    await confirmStepUp(page, { password: client.password });
    op = (await (await created).json()) as Operation;
    expect(op).toMatchObject({ kind: 'withdrawal', status: 'pending', phase: 'review' });
  });

  await test.step('it is pending, held for review', async () => {
    await expect(main.getByText(op.reference)).toBeVisible();
    await expect(main.getByText('Withdrawal from wallet')).toBeVisible();
    await expect(main.getByText('Pending', { exact: true })).toBeVisible();
    await expect(main.getByText('In review', { exact: true })).toBeVisible();
    await expect(main.getByText('Sent automatically after')).toBeVisible();
    await expect(main.getByRole('button', { name: 'Cancel withdrawal' })).toBeVisible();
    // The amount left the wallet's available money when it was asked for.
    await expect(source.locator('option:checked')).toHaveText(/180\.00 USD available/);
  });

  await test.step('staff approve it, and it shows as sent', async () => {
    const approved = (await staffPost(request, `/payments/${op.id}/approve`)) as Operation;
    expect(approved.status).toBe('applied');
    // The page follows the operation while it is pending (every 3 s).
    await expect(main.getByText('Applied', { exact: true })).toBeVisible({ timeout: 15_000 });
    await expect(main.getByText('Sent', { exact: true })).toBeVisible();
    await expect(main.getByRole('button', { name: 'Cancel withdrawal' })).toBeHidden();
  });

  await test.step('the wallet has the rest, and nothing is held', async () => {
    await page.goto(`${ROOT}/wallet`);
    await expectWallet(page, 'Available', '180.00');
    await expectWallet(page, 'Held', '0.00');
    await expectWallet(page, 'Total', '180.00');
  });
});
