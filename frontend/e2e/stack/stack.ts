import { createHmac, randomBytes, randomUUID } from 'node:crypto';
import { expect, type APIRequestContext, type Locator, type Page } from '@playwright/test';

/**
 * What the stack specs share: where the client area and the CRM are on the
 * dev server, fresh clients made through the CRM's API, signing in through
 * the UI, the staff API, and an authenticator app (TOTP) for codes.
 */

/** The client area's path on the dev server; '' when it is served at the root. */
export const ROOT = process.env.STACK_ROOT ?? process.env.A11Y_ROOT ?? '/pa';
/** Where the dev server forwards the CRM (vite's /crm proxy, see vite.config.ts). */
export const CRM = process.env.STACK_CRM_PATH ?? '/crm';
/** The staff API's token: the local one scripts/dev.sh starts demomarket with. */
const ADMIN_TOKEN = process.env.STACK_ADMIN_TOKEN ?? 'dev-admin-token';

export interface Client {
  id: number;
  email: string;
  password: string;
  name: string;
  /** An API session of its own (the browser signs in separately). */
  token: string;
}

export function bearer(client: Client, extra: Record<string, string> = {}) {
  return { Authorization: `Bearer ${client.token}`, ...extra };
}

/**
 * Registers a new client through the CRM's API, with a unique address and a
 * long random password, and signs it in there. With `profile`, it also fills
 * in the account details deposits and withdrawals need (name, phone, country,
 * city), so the specs never touch the shared seed client.
 */
export async function registerClient(
  request: APIRequestContext,
  { profile = false }: { profile?: boolean } = {},
): Promise<Client> {
  const email = `e2e-${Date.now()}-${randomBytes(3).toString('hex')}@example.test`;
  const password = `e2e-${randomBytes(18).toString('base64url')}`;
  const name = 'Robin Stackwell';
  const registered = await request.post(`${CRM}/client-api/register`, {
    data: { email, password, name },
  });
  expect(registered.status(), await registered.text()).toBe(201);
  const { id } = (await registered.json()) as { id: number };

  const login = await request.post(`${CRM}/client-api/login`, {
    data: { email, password, rememberMe: false },
  });
  expect(login.status(), await login.text()).toBe(200);
  const { accessToken } = (await login.json()) as { accessToken?: string };
  expect(accessToken, 'a fresh client has no second factor').toBeTruthy();
  const client: Client = { id, email, password, name, token: accessToken as string };

  if (profile) {
    // A complete profile is what lifts the deposit limit off zero and
    // enables withdrawals (backend: profileComplete). The first phone number
    // is not a contact change, so it asks for no step-up and sets no hold.
    const saved = await request.put(`${CRM}/client-api/me`, {
      headers: bearer(client),
      data: { name, phone: '+44 7700 900123', country: 'GB', city: 'London' },
    });
    expect(saved.status(), await saved.text()).toBe(200);
  }
  return client;
}

/** The page's own heading. */
export function pageHeading(page: Page): Locator {
  return page.getByRole('main').getByRole('heading', { level: 1 });
}

/**
 * A balance at the top of the Wallet page ("Available", "Held" or "Total")
 * reads `amount` USD. The first of its label: the ledger below has an
 * account column that says "Available" too.
 */
export async function expectWallet(
  page: Page,
  label: 'Available' | 'Held' | 'Total',
  amount: string,
) {
  const figure = page.getByRole('main').getByText(label, { exact: true }).first().locator('..');
  await expect(figure).toHaveText(new RegExp(`^${label}\\s*${amount.replace('.', '\\.')} USD`));
}

/** Fills in and sends the sign-in form at `path` (the client area shows it when signed out). */
export async function submitSignIn(
  page: Page,
  email: string,
  password: string,
  path = '/dashboard',
) {
  await page.goto(`${ROOT}${path}`);
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
}

/** Signs in through the UI and waits for the client area's page. */
export async function signIn(page: Page, email: string, password: string, path = '/dashboard') {
  await submitSignIn(page, email, password, path);
  await expect(pageHeading(page)).toBeVisible({ timeout: 30_000 });
}

/** POST to the staff API (/admin), which answers 404 to anyone without the token. */
export async function staffPost(request: APIRequestContext, path: string, data: object = {}) {
  const response = await request.post(`${CRM}/admin${path}`, {
    headers: { Authorization: `Bearer ${ADMIN_TOKEN}` },
    data,
  });
  expect(response.status(), `${path}: ${await response.text()}`).toBe(200);
  return response.json();
}

export interface Operation {
  id: number;
  reference: string;
  kind: string;
  status: string;
  phase: string;
  stage: string;
  amount: number;
  checkoutPath?: string;
}

/**
 * A card deposit to the wallet made entirely through the API, paying on the
 * hosted test checkout the way its form does, for specs whose subject comes
 * after the deposit (deposit.spec.ts drives the same flow through the UI).
 */
export async function depositToWallet(
  request: APIRequestContext,
  client: Client,
  amount: number,
): Promise<Operation> {
  const created = await request.post(`${CRM}/client-api/deposits`, {
    headers: bearer(client, { 'Idempotency-Key': `e2e-${randomUUID()}` }),
    data: { amount, method: 'card', target: 'wallet', returnPath: `${ROOT}/payments/deposit` },
  });
  expect(created.status(), await created.text()).toBe(201);
  const op = (await created.json()) as Operation;
  expect(op.checkoutPath, 'a card deposit waits on the hosted checkout').toBeTruthy();

  const paid = await request.post(`${CRM}${op.checkoutPath}`, {
    form: { decision: 'approve' },
    maxRedirects: 0,
  });
  expect(paid.status()).toBe(303);

  const after = await request.get(`${CRM}/client-api/operations/${op.id}`, {
    headers: bearer(client),
  });
  const done = (await after.json()) as Operation;
  expect(done.status).toBe('applied');
  return done;
}

// ── Authenticator app (RFC 6238: HMAC-SHA-1, 30-second steps, 6 digits) ─────

const PERIOD_MS = 30_000;

function base32Decode(text: string): Buffer {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  const clean = text.replace(/[\s=]/g, '').toUpperCase();
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (const char of clean) {
    const index = alphabet.indexOf(char);
    if (index < 0) throw new Error(`not base32: ${char}`);
    value = (value << 5) | index;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

export function totp(secret: string, step: number): string {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const mac = createHmac('sha1', base32Decode(secret)).update(counter).digest();
  const offset = mac[mac.length - 1] & 0x0f;
  const code = (mac.readUInt32BE(offset) & 0x7fffffff) % 1_000_000;
  return code.toString().padStart(6, '0');
}

/**
 * An authenticator app holding one setup key. The CRM accepts the step
 * before and after its own, and refuses a step it has already accepted for
 * the user (a replay), so each code here is for a later step than the last
 * one: the current step, or the next one, which the server still accepts.
 * Only a third code within one 30-second step has to wait for the clock.
 */
export class Authenticator {
  private lastStep = -1;

  constructor(readonly secret: string) {}

  async nextCode(): Promise<string> {
    for (;;) {
      const now = Math.floor(Date.now() / PERIOD_MS);
      const step = Math.max(now, this.lastStep + 1);
      if (step <= now + 1) {
        this.lastStep = step;
        return totp(this.secret, step);
      }
      await new Promise((resolve) =>
        setTimeout(resolve, PERIOD_MS - (Date.now() % PERIOD_MS) + 50),
      );
    }
  }

  /** A six-digit code no step the server would accept right now produces. */
  wrongCode(): string {
    const now = Math.floor(Date.now() / PERIOD_MS);
    const valid = new Set([-1, 0, 1, 2].map((d) => totp(this.secret, now + d)));
    return ['000000', '111111', '222222'].find((code) => !valid.has(code)) as string;
  }
}

/**
 * Answers the client area's "Confirm it is you" dialog with whatever the
 * server asked for: a code when it offers the authenticator app, else the
 * password.
 */
export async function confirmStepUp(
  page: Page,
  proof: { password: string; authenticator?: Authenticator },
) {
  const dialog = page.getByRole('dialog', { name: 'Confirm it is you' });
  await expect(dialog).toBeVisible();
  const code = dialog.getByLabel('Code from your authenticator app');
  if (await code.isVisible()) {
    if (!proof.authenticator) throw new Error('step-up asked for a code, and there is no app');
    await code.fill(await proof.authenticator.nextCode());
  } else {
    await dialog.getByLabel('Your password').fill(proof.password);
  }
  await dialog.getByRole('button', { name: 'Confirm', exact: true }).click();
  await expect(dialog).toBeHidden();
}
