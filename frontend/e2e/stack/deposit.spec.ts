import { expect, test } from '@playwright/test';
import { CRM, ROOT, expectWallet, pageHeading, registerClient, signIn } from './stack';

/**
 * A card deposit into the wallet: the Deposit page sends the client to the
 * hosted test checkout (served by the CRM under /client-api/psp/checkout),
 * they approve the payment there, and come back to see it applied and the
 * wallet credited. A fresh client with its profile filled in through the
 * API, which is what a first deposit needs (below that, the limit is zero).
 */

test('a test card deposit is approved on the hosted checkout and credited to the wallet', async ({
  page,
  request,
}) => {
  const client = await registerClient(request, { profile: true });
  await signIn(page, client.email, client.password, '/wallet');
  await expect(pageHeading(page)).toHaveText('Wallet');
  await expectWallet(page, 'Available', '0.00');

  await test.step('ask for the deposit', async () => {
    await page.goto(`${ROOT}/payments/deposit`);
    await expect(pageHeading(page)).toHaveText('Deposit');
    await expect(page.getByLabel('To', { exact: true })).toHaveValue('wallet');
    await page.getByRole('radio', { name: /^Test card/ }).check();
    await page.getByLabel('Amount (USD)').fill('250');
    await page.getByRole('button', { name: 'Continue to payment' }).click();
  });

  let reference = '';
  await test.step('approve it on the hosted test checkout', async () => {
    await page.waitForURL(new RegExp(`${CRM}/client-api/psp/checkout/\\d+\\?t=`));
    await expect(page.getByRole('note')).toContainText('TEST MODE');
    await expect(page.getByRole('heading', { name: 'Pay XFIV' })).toBeVisible();
    await expect(page.getByText('250.00 USD')).toBeVisible();
    reference = await page.getByRole('definition').first().innerText();
    expect(reference).toMatch(/^OP-\d{6}$/);
    await page.getByRole('button', { name: 'Approve payment' }).click();
  });

  await test.step('back on the Deposit page, it is applied', async () => {
    await page.waitForURL(new RegExp(`${ROOT}/payments/deposit\\?op=\\d+$`));
    await expect(pageHeading(page)).toHaveText('Deposit');
    const main = page.getByRole('main');
    await expect(main.getByText(reference)).toBeVisible();
    await expect(main.getByText('Deposit to wallet')).toBeVisible();
    await expect(main.getByText('Applied', { exact: true })).toBeVisible();
    await expect(main.getByText('Visa test card •••• 4242')).toBeVisible();
  });

  await test.step('the wallet has the money', async () => {
    await page.goto(`${ROOT}/wallet`);
    await expectWallet(page, 'Available', '250.00');
    await expectWallet(page, 'Held', '0.00');
    await expect(page.getByRole('main').getByText(reference).first()).toBeVisible();
  });
});
