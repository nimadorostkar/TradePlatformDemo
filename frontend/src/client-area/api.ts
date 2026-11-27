import { TradingError } from '@/domain/common/errors';
import type { TokenStore } from '@/integrations/gateway/auth/token-store';
import { parseStepUpChallenge, type StepUpChallenge, type StepUpMethod } from './step-up';

/**
 * The client area's CRM calls (demomarket's /client-api). Every request
 * carries the CRM bearer token; errors become TradingErrors the UI already
 * knows how to show, with the server's own message where it gave one.
 */

export type AccountKind = 'real' | 'demo';

export interface ClientAccount {
  login: string;
  typeId: number;
  currency: string;
  balance: number;
  equity: number;
  margin: number;
  marginFree: number;
  leverage: number;
  openPositions: number;
  pendingOrders: number;
  createdAt: string;
  kind: AccountKind;
  hasTradingPassword: boolean;
  type: { id: number; title: string; platform: string; server: string };
}

export interface AccountType {
  id: number;
  title: string;
  platform: string;
  description: string;
  maxLeverage: number;
  minDeposit: number;
}

export interface Catalogue {
  types: AccountType[];
  leverages: number[];
  currencies: string[];
  demoStartBalance: number;
  depositMethods: string[];
  withdrawalMethods: string[];
}

export interface ClientTransaction {
  id: number;
  login: string;
  kind: 'deposit' | 'withdrawal' | 'transfer_in' | 'transfer_out';
  amount: number;
  currency: string;
  method: string;
  status: string;
  counterpart: string;
  comment: string;
  createdAt: string;
}

/** Where money moves from or to: the wallet, a trading account, or outside the firm. */
export type MoneyEndpoint = 'wallet' | 'external' | `login:${string}`;

export type OperationStatus = 'pending' | 'applied' | 'failed' | 'rejected' | 'cancelled';

export interface Allocation {
  method: 'card' | 'bank';
  label: string;
  amount: number;
}

export interface MoneyOperation {
  id: number;
  reference: string;
  kind: 'deposit' | 'withdrawal' | 'transfer';
  status: OperationStatus;
  /** checkout | wire | broker | broker_in | review, or '' once finished. */
  phase: string;
  title: string;
  /** What is happening now, in words. */
  stage: string;
  amount: number;
  fee: number;
  net: number;
  currency: string;
  method: string;
  source: MoneyEndpoint;
  target: MoneyEndpoint;
  virtual: boolean;
  failure: string;
  createdAt: string;
  updatedAt: string;
  dueAt: string | null;
  allocations: Allocation[];
  card?: string;
  landedIn?: string;
  /** Card deposits waiting for payment: the hosted checkout, under the CRM base URL. */
  checkoutPath?: string;
  /** Wire deposits waiting for the transfer: where to send it. */
  wire?: Record<'beneficiary' | 'iban' | 'bic' | 'bank' | 'reference', string>;
}

export interface WalletEntry {
  id: number;
  opId: number;
  reference: string;
  account: 'wallet' | 'hold' | 'bonus';
  amount: number;
  currency: string;
  createdAt: string;
  kind?: MoneyOperation['kind'];
  description?: string;
}

export interface WalletSummary {
  currency: string;
  available: number;
  held: number;
  bonus: number;
  total: number;
  pendingOperations: number;
  entries: WalletEntry[];
}

export interface PaymentMethod {
  id: string;
  name: string;
  description: string;
  min: number;
  max: number;
  feeFixed: number;
  feePercent: number;
  timing: string;
  testMode: boolean;
}

export interface PaymentMethods {
  deposit: PaymentMethod[];
  withdrawal: PaymentMethod[];
  /** How much more may be deposited at the current verification level; null for no limit. */
  depositRemaining: number | null;
  withdrawalReviewSeconds: number;
}

export interface WithdrawalPreview {
  amount: number;
  fee: number;
  allocations: Allocation[];
  needsBankAccount: boolean;
  bankAmount?: number;
  message?: string;
}

export interface BankAccount {
  id: number;
  holder: string;
  bankName: string;
  last4: string;
  label: string;
  status: 'pending' | 'verified' | 'rejected';
  reason: string;
  createdAt: string;
  verifiedAt: string | null;
}

export type StepStatus = 'unverified' | 'pending' | 'verified';

export interface VerificationStep {
  id: 'profile' | 'identity' | 'address';
  title: string;
  status: StepStatus;
  unlocks: string[];
  missing?: string[];
  submitted?: Record<string, string>;
}

export interface Verification {
  level: number;
  verified: boolean;
  stepsComplete: number;
  stepsTotal: number;
  steps: VerificationStep[];
  depositLimit: number | null;
  depositRemaining: number | null;
  depositedTotal: number;
  withdrawalsEnabled: boolean;
}

export interface ClientUser {
  id: number;
  email: string;
  name: string;
  phone: string;
  country: string;
  city: string;
  language: string;
  timezone: string;
  kycStatus: StepStatus;
  dateOfBirth: string;
  address: string;
  postalCode: string;
  addressStatus: StepStatus;
  verificationLevel: number;
  createdAt: string;
  mfaEnabled?: boolean;
  /** Set while withdrawals are paused after a security change. */
  withdrawalsHeldUntil?: string | null;
}

export interface SecurityOverview {
  totpEnabled: boolean;
  recoveryCodesLeft: number;
  passkeys: number;
  passkeysAvailable: boolean;
  stepUpMethods: StepUpMethod[];
  withdrawalsHeldUntil: string | null;
  holdHours: number;
}

export interface SessionInfo {
  id: string;
  device: string;
  ip: string;
  method: string;
  createdAt: string;
  lastSeenAt: string;
  expiresAt: string;
  current: boolean;
}

export interface ActivityEvent {
  id: number;
  kind: string;
  ip: string;
  device: string;
  detail: Record<string, unknown>;
  createdAt: string;
}

export interface PasskeyInfo {
  id: number;
  name: string;
  createdAt: string;
  lastUsedAt: string | null;
  synced: boolean;
}

export interface PasskeyRequest {
  challengeId: string;
  publicKey: Record<string, unknown>;
}

/** Proof for a step-up: a code, the password, or a passkey assertion. */
export type StepUpProof =
  | { method: 'totp'; code: string }
  | { method: 'password'; password: string }
  | { method: 'passkey'; challengeId: string; credential: Record<string, unknown> };

/** What this deployment offers (GET /client-api/config). */
export interface PortalConfig {
  mt5Available: boolean;
  mt5Server: string;
  supportEmail: string;
}

export interface ProfileInput {
  name: string;
  phone: string;
  country: string;
  city: string;
  language: string;
  timezone: string;
}

export class ClientAreaApi {
  constructor(
    private readonly crmBaseUrl: string,
    private readonly tokens: TokenStore,
    private readonly fetchImpl: typeof fetch = (input, init) => fetch(input, init),
    /** Asks the person to confirm a sensitive change; null when they cancel. */
    private readonly confirm?: (challenge: StepUpChallenge) => Promise<string | null>,
  ) {}

  private async request<T>(
    path: string,
    init: {
      method?: string;
      body?: unknown;
      signal?: AbortSignal;
      auth?: boolean;
      stepUp?: string;
      idempotencyKey?: string;
    } = {},
  ): Promise<T> {
    try {
      return await this.send<T>(path, init);
    } catch (error) {
      // A sensitive change the CRM wants confirmed: ask once, then repeat
      // the same request carrying the step-up token.
      const challenge =
        error instanceof TradingError && error.code === 'step_up_required' && !init.stepUp
          ? parseStepUpChallenge(error.payload)
          : null;
      if (!challenge || !this.confirm) throw error;
      const token = await this.confirm(challenge);
      if (!token) {
        throw new TradingError({
          kind: 'canceled',
          message: 'Not confirmed, so nothing was changed.',
          code: 'step_up_cancelled',
          retryable: false,
        });
      }
      return this.send<T>(path, { ...init, stepUp: token });
    }
  }

  private async send<T>(
    path: string,
    init: {
      method?: string;
      body?: unknown;
      signal?: AbortSignal;
      auth?: boolean;
      stepUp?: string;
      idempotencyKey?: string;
    },
  ): Promise<T> {
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (init.stepUp) headers['X-Step-Up'] = init.stepUp;
    // The same key on a retry (and on the repeat after a step-up) makes the
    // CRM answer with the operation it already created.
    if (init.idempotencyKey) headers['Idempotency-Key'] = init.idempotencyKey;
    if (init.body !== undefined) headers['Content-Type'] = 'application/json';
    if (init.auth !== false) {
      const crmToken = this.tokens.get()?.crmToken;
      if (!crmToken) {
        throw new TradingError({
          kind: 'unauthorized',
          message: 'Sign in again to continue.',
          code: 'auth.no-crm-token',
        });
      }
      headers.Authorization = `Bearer ${crmToken}`;
    }
    let response: Response;
    try {
      response = await this.fetchImpl(`${this.crmBaseUrl}${path}`, {
        method: init.method ?? 'GET',
        headers,
        body: init.body === undefined ? undefined : JSON.stringify(init.body),
        signal: init.signal,
        credentials: 'omit',
      });
    } catch (error) {
      throw TradingError.from(error, {
        kind: 'network',
        message: 'The account service could not be reached.',
      });
    }
    const text = await response.text();
    const body: unknown = text ? safeJson(text) : null;
    if (response.ok) return body as T;

    const serverMessage =
      body && typeof body === 'object' && typeof (body as { error?: unknown }).error === 'string'
        ? (body as { error: string }).error
        : null;
    const code =
      body && typeof body === 'object' && typeof (body as { code?: unknown }).code === 'string'
        ? (body as { code: string }).code
        : `crm.${response.status}`;
    // The server's reference for this request, shown under the message so a
    // client can quote it to support.
    const requestId =
      response.headers.get('X-Request-Id') ??
      (body &&
      typeof body === 'object' &&
      typeof (body as { correlationId?: unknown }).correlationId === 'string'
        ? (body as { correlationId: string }).correlationId
        : undefined);
    if (response.status === 401) {
      throw new TradingError({
        kind: 'unauthorized',
        message: 'Your session has expired. Please sign in again.',
        code: 'crm.401',
        requestId,
      });
    }
    throw new TradingError({
      kind:
        response.status === 400 ||
        response.status === 403 ||
        response.status === 404 ||
        response.status === 409 ||
        response.status === 422
          ? 'validation'
          : 'unavailable',
      message: serverMessage ?? `The account service answered ${response.status}.`,
      code,
      requestId,
      payload: body,
    });
  }

  config(signal?: AbortSignal) {
    return this.request<PortalConfig>('/client-api/config', { signal, auth: false });
  }

  catalogue(signal?: AbortSignal) {
    return this.request<Catalogue>('/client-api/account-types', { signal, auth: false });
  }

  me(signal?: AbortSignal) {
    return this.request<ClientUser>('/client-api/me', { signal });
  }

  updateProfile(input: ProfileInput, signal?: AbortSignal) {
    return this.request<ClientUser>('/client-api/me', { method: 'PUT', body: input, signal });
  }

  changePassword(currentPassword: string, newPassword: string) {
    return this.request<{ changed: boolean; withdrawalsHeldUntil: string | null }>(
      '/client-api/password',
      { method: 'POST', body: { currentPassword, newPassword } },
    );
  }

  // ── Security ────────────────────────────────────────────────────────────

  security(signal?: AbortSignal) {
    return this.request<SecurityOverview>('/client-api/security', { signal });
  }

  sessions(signal?: AbortSignal) {
    return this.request<SessionInfo[]>('/client-api/security/sessions', { signal });
  }

  revokeSession(id: string) {
    return this.request<{ revoked: boolean }>(
      `/client-api/security/sessions/${encodeURIComponent(id)}`,
      { method: 'DELETE' },
    );
  }

  revokeOtherSessions() {
    return this.request<{ revoked: number }>('/client-api/security/sessions/revoke-others', {
      method: 'POST',
      body: {},
    });
  }

  activity(signal?: AbortSignal) {
    return this.request<ActivityEvent[]>('/client-api/security/activity?limit=200', { signal });
  }

  totpSetup() {
    return this.request<{ secret: string; uri: string }>('/client-api/security/totp/setup', {
      method: 'POST',
      body: {},
    });
  }

  totpEnable(code: string) {
    return this.request<{
      enabled: boolean;
      recoveryCodes: string[] | null;
      withdrawalsHeldUntil: string | null;
    }>('/client-api/security/totp/enable', { method: 'POST', body: { code } });
  }

  totpDisable() {
    return this.request<{ enabled: boolean; withdrawalsHeldUntil: string | null }>(
      '/client-api/security/totp/disable',
      { method: 'POST', body: {} },
    );
  }

  regenerateRecoveryCodes() {
    return this.request<{ recoveryCodes: string[] }>('/client-api/security/recovery-codes', {
      method: 'POST',
      body: {},
    });
  }

  passkeys(signal?: AbortSignal) {
    return this.request<PasskeyInfo[]>('/client-api/security/passkeys', { signal });
  }

  passkeyOptions() {
    return this.request<PasskeyRequest>('/client-api/security/passkeys/options', {
      method: 'POST',
      body: {},
    });
  }

  addPasskey(input: { challengeId: string; name: string; credential: Record<string, unknown> }) {
    return this.request<{
      passkey: PasskeyInfo;
      recoveryCodes: string[] | null;
      withdrawalsHeldUntil: string | null;
    }>('/client-api/security/passkeys', { method: 'POST', body: input });
  }

  renamePasskey(id: number, name: string) {
    return this.request<{ id: number; name: string }>(`/client-api/security/passkeys/${id}`, {
      method: 'PATCH',
      body: { name },
    });
  }

  deletePasskey(id: number) {
    return this.request<{ deleted: boolean }>(`/client-api/security/passkeys/${id}`, {
      method: 'DELETE',
    });
  }

  /** Proves it is the person; returns a token for one request of this action. */
  stepUp(action: string, proof: StepUpProof) {
    return this.send<{ token: string; expiresAt: string }>('/client-api/step-up', {
      method: 'POST',
      body: { action, ...proof },
    });
  }

  stepUpPasskeyOptions(action: string) {
    return this.send<PasskeyRequest>('/client-api/step-up/passkey', {
      method: 'POST',
      body: { action },
    });
  }

  accounts(signal?: AbortSignal) {
    return this.request<ClientAccount[]>('/client-api/accounts?version=1.0.0', {
      method: 'POST',
      body: {},
      signal,
    });
  }

  openAccount(input: { typeId: number; kind: AccountKind; currency: string; leverage: number }) {
    return this.request<ClientAccount>('/client-api/accounts/open', {
      method: 'POST',
      body: input,
    });
  }

  setTradingPassword(login: string, password: string) {
    return this.request<{ changed: boolean }>(`/client-api/accounts/${login}/trading-password`, {
      method: 'POST',
      body: { password },
    });
  }

  wallet(signal?: AbortSignal) {
    return this.request<WalletSummary>('/client-api/wallet', { signal });
  }

  paymentMethods(signal?: AbortSignal) {
    return this.request<PaymentMethods>('/client-api/payment-methods', { signal });
  }

  operations(signal?: AbortSignal) {
    return this.request<MoneyOperation[]>('/client-api/operations?limit=200', { signal });
  }

  operation(id: number, signal?: AbortSignal) {
    return this.request<MoneyOperation>(`/client-api/operations/${id}`, { signal });
  }

  /** A deposit to the wallet or an account; card deposits return a checkout to send the client to. */
  createDeposit(
    input: { amount: number; method: string; target: string; returnPath: string },
    idempotencyKey: string,
  ) {
    return this.request<MoneyOperation>('/client-api/deposits', {
      method: 'POST',
      body: input,
      idempotencyKey,
    });
  }

  previewWithdrawal(input: { amount: number; source: string }, signal?: AbortSignal) {
    return this.request<WithdrawalPreview>('/client-api/withdrawals/preview', {
      method: 'POST',
      body: input,
      signal,
    });
  }

  createWithdrawal(input: { amount: number; source: string }, idempotencyKey: string) {
    return this.request<MoneyOperation>('/client-api/withdrawals', {
      method: 'POST',
      body: input,
      idempotencyKey,
    });
  }

  cancelWithdrawal(id: number) {
    return this.request<MoneyOperation>(`/client-api/withdrawals/${id}/cancel`, {
      method: 'POST',
    });
  }

  createTransfer(
    input: { source: string; target: string; amount: number },
    idempotencyKey: string,
  ) {
    return this.request<MoneyOperation>('/client-api/transfers', {
      method: 'POST',
      body: input,
      idempotencyKey,
    });
  }

  bankAccounts(signal?: AbortSignal) {
    return this.request<BankAccount[]>('/client-api/bank-accounts', { signal });
  }

  addBankAccount(input: { holder: string; iban: string; bankName: string }) {
    return this.request<BankAccount & { withdrawalsHeldUntil: string | null }>(
      '/client-api/bank-accounts',
      { method: 'POST', body: input },
    );
  }

  removeBankAccount(id: number) {
    return this.request<{ removed: boolean }>(`/client-api/bank-accounts/${id}`, {
      method: 'DELETE',
    });
  }

  transactions(signal?: AbortSignal) {
    return this.request<ClientTransaction[]>('/client-api/transactions?limit=200', { signal });
  }

  verification(signal?: AbortSignal) {
    return this.request<{ user: ClientUser; verification: Verification }>(
      '/client-api/verification',
      { signal },
    );
  }

  submitIdentity(input: { documentType: string; documentNumber: string; dateOfBirth: string }) {
    return this.request<{ user: ClientUser; verification: Verification }>(
      '/client-api/verification/identity',
      { method: 'POST', body: input },
    );
  }

  submitAddress(input: { address: string; city: string; postalCode: string; country: string }) {
    return this.request<{ user: ClientUser; verification: Verification }>(
      '/client-api/verification/address',
      { method: 'POST', body: input },
    );
  }
}

function safeJson(text: string): unknown {
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return { error: text.slice(0, 200) };
  }
}
