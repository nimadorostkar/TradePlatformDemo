import { expect, test } from '@playwright/test';
import { ROOT } from './stack';

/** XFIV Trade's "Sign up" link is <client area>/?signup=1: the registration form, at once. */

test('?signup=1 opens the registration form', async ({ page }) => {
  await page.goto(`${ROOT}/?signup=1`);
  await expect(page.getByRole('button', { name: 'Create demo account' })).toBeVisible({
    timeout: 30_000,
  });
  await expect(page.getByLabel('Name')).toBeVisible();
  await expect(page).not.toHaveURL(/signup/);
});

test('on any path', async ({ page }) => {
  await page.goto(`${ROOT}/payments/deposit?signup=1`);
  await expect(page.getByRole('button', { name: 'Create demo account' })).toBeVisible({
    timeout: 30_000,
  });
});

test('without it, sign-in', async ({ page }) => {
  await page.goto(`${ROOT}/`);
  await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toBeVisible({
    timeout: 30_000,
  });
  await expect(page.getByLabel('Name')).toBeHidden();
});
