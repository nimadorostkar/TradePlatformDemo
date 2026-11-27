import { TradingError } from '@/domain/common/errors';
import type { TokenStore } from '@/integrations/gateway/auth/token-store';
import { parseStepUpChallenge, type StepUpChallenge, type StepUpMethod } from './step-up';
import { getLocale, t } from './i18n';

/**
 * The client area's CRM calls (demomarket's /client-api). Every request
 * carries the CRM bearer token; errors become TradingErrors the UI already
 * knows how to show, with the server's own message where it gave one.
 */

export type AccountKind = 'real' | 'demo';

/**
 * Sentences the server builds with values in them (notifications, money
 * operation titles, wallet entries, the points history) come in English with
 * their English template and values beside them (backend
 * cmd/demomarket/phrases.go), e.g. title 'Deposit to wallet', titleTemplate
 * 'Deposit to {target}', vars { target: { template: 'wallet' } }.
 *
 * A value that is a string is shown as it is: an amount, a symbol, a name, a
 * message someone wrote. A value that is a phrase of its own (a tier name,
 * 'wallet', 'account {login}', '{n} hours') is translated before it is filled
 * in. The templates are keys of i18n/<language>/messages.ts.
 */
export interface ServerPhrase {
  template: string;
  vars?: ServerVars;
}

export type ServerVars = Readonly<Record<string, string | ServerPhrase>>;

/**
 * The server's text in the client's language: the template translated and
 * filled in. Without a template (an older row) or in English, the text as the
 * server sent it.
 */
export function serverText(text: string, template?: string, vars?: ServerVars): string {
  if (!template || getLocale() === 'en') return text;
  return t(template, phraseValues(vars));
}

function phraseValues(vars: ServerVars | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [name, value] of Object.entries(vars ?? {})) {
    out[name] = typeof value === 'string' ? value : t(value.template, phraseValues(value.vars));
  }
  return out;
}

/** An operation's title in the client's language. */
export function operationTitle(op: MoneyOperation): string {
  return serverText(op.title, op.titleTemplate, op.vars);
}

/** What is happening to an operation now, in the client's language. */
export function operationStage(op: MoneyOperation): string {
  // 'Sent' on its own is the "sent date" column header elsewhere, so a sent
  // withdrawal reads as its notification does. English shows 'Sent'.
  if (op.stage === 'Sent' && getLocale() !== 'en') return t('Withdrawal sent');
  return t(op.stage);
}

/** Why an operation failed: built with values (templated), or fixed words. */
export function operationFailure(op: MoneyOperation): string {
  return op.failureTemplate ? serverText(op.failure, op.failureTemplate, op.vars) : t(op.failure);
}

/** An operation's detail line in the history (as money.ts's), translated. */
export function operationDetail(op: MoneyOperation): string {
  if (op.failure) return operationFailure(op);
  if (op.kind === 'withdrawal' && op.allocations.length > 0) {
    return op.allocations.map((a) => `${a.amount.toFixed(2)} → ${t(a.label)}`).join(', ');
  }
  if (op.card) return t(op.card);
  return '';
}

/**
 * A history row's (money.ts FinancialRow) title, stage and detail in the
 * client's language: an operation's from its template, a legacy
 * transaction's as money.ts wrote it.
 */
interface HistoryRow {
  title: string;
  stage: string;
  detail: string;
  operation?: MoneyOperation;
}

export function rowTitle(row: HistoryRow): string {
  return row.operation ? operationTitle(row.operation) : row.title;
}

export function rowStage(row: HistoryRow): string {
  return row.operation ? operationStage(row.operation) : row.stage;
}

export function rowDetail(row: HistoryRow): string {
  return row.operation ? operationDetail(row.operation) : row.detail;
}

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
export type MoneyEndpoint =
  'wallet' | 'external' | 'bonus' | 'rebates' | 'promotions' | `login:${string}`;

export type OperationStatus = 'pending' | 'applied' | 'failed' | 'rejected' | 'cancelled';

export interface Allocation {
  method: 'card' | 'bank';
  label: string;
  amount: number;
}

export interface MoneyOperation {
  id: number;
  reference: string;
  kind: 'deposit' | 'withdrawal' | 'transfer' | 'rebate' | 'bonus';
  status: OperationStatus;
  /** checkout | wire | broker | broker_in | review, or '' once finished. */
  phase: string;
  title: string;
  /** What is happening now, in words. */
  stage: string;
  /** The title's English template; a failure built with values has one too (see serverText). */
  titleTemplate?: string;
  failureTemplate?: string;
  vars?: ServerVars;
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
  /** The description's English template and values (see serverText). */
  descriptionTemplate?: string;
  vars?: ServerVars;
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
export type ReviewStatus = 'pending' | 'approved' | 'rejected' | 'expired';
export type KycDocumentKind =
  'id_front' | 'id_back' | 'selfie' | 'proof_of_address' | 'support_attachment';

export interface KycDocument {
  id: number;
  kind: KycDocumentKind;
  label: string;
  contentType: string;
  size: number;
  fileName: string;
  createdAt: string;
  /** The review the document went into, if any. */
  review?: { id: number; step: string; status: ReviewStatus; reason: string };
}

export interface VerificationReview {
  id: number;
  status: ReviewStatus;
  /** Why it was rejected or expired: shown to the client. */
  reason: string;
  submittedAt: string;
  decidedAt: string | null;
  /** When the demo's review approves it by itself. */
  dueAt: string | null;
  /** When an approved identity document runs out. */
  expiresAt: string | null;
  documents: KycDocument[];
  appropriate?: boolean;
  taxResidence?: string;
  tin?: string;
}

export interface Choice {
  value: string;
  label: string;
}

export interface SuitabilityForm {
  profile: { id: string; label: string; choices: Choice[] }[];
  questions: { id: string; text: string; choices: Choice[] }[];
  noTinReasons: Choice[];
  riskWarning: string;
}

export interface VerificationStep {
  id: 'profile' | 'identity' | 'address' | 'suitability';
  title: string;
  status: StepStatus;
  unlocks: string[];
  missing?: string[];
  submitted?: Record<string, string>;
  review?: VerificationReview | null;
  form?: SuitabilityForm;
}

export interface Verification {
  /** 0 unverified, 1 identity, 2 address, 3 full. */
  level: number;
  /** Identity and address verified: every deposit limit lifted. */
  verified: boolean;
  fullyVerified: boolean;
  profileComplete: boolean;
  stepsComplete: number;
  stepsTotal: number;
  steps: VerificationStep[];
  depositLimit: number | null;
  depositRemaining: number | null;
  depositedTotal: number;
  withdrawalsEnabled: boolean;
  /** Seconds until a submission is approved by itself here; 0 when staff decide. */
  autoReviewSeconds: number;
}

export interface IdentityInput {
  documentType: string;
  documentNumber: string;
  dateOfBirth: string;
  expiryDate: string;
  documents: { front: number; back?: number; selfie: number };
}

export interface AddressInput {
  address: string;
  city: string;
  postalCode: string;
  country: string;
  documents: { proof: number };
}

export interface SuitabilityInput {
  profile: Record<string, string>;
  answers: Record<string, string>;
  taxResidence: string;
  tin: string;
  noTinReason: string;
  usPerson: boolean;
  declaration: boolean;
  acceptRisk: boolean;
}

export interface Agreement {
  id: string;
  title: string;
  version: string;
  effective: string;
  required: boolean;
  summary: string;
  accepted: { version: string; acceptedAt: string } | null;
  upToDate: boolean;
}

export interface AgreementText {
  agreement: Pick<Agreement, 'id' | 'title' | 'version' | 'effective' | 'required' | 'summary'>;
  text: string;
  template: boolean;
}

export type NotificationCategory =
  | 'security'
  | 'account'
  | 'payments'
  | 'trading'
  | 'support'
  | 'partners'
  | 'rewards'
  | 'marketing';

export interface PortalNotification {
  id: number;
  category: NotificationCategory;
  title: string;
  /** Plain text: shown as text, never as HTML. */
  body: string;
  /** A path inside the client area, such as /support?ticket=3. */
  link: string;
  read: boolean;
  createdAt: string;
  /** The English templates of title and body and their values (see serverText); absent on older ones. */
  titleTemplate?: string;
  bodyTemplate?: string;
  vars?: ServerVars;
}

export interface NotificationPage {
  items: PortalNotification[];
  unread: number;
  more: boolean;
}

export interface NotificationPreference {
  id: NotificationCategory;
  label: string;
  description: string;
  locked: boolean;
  inApp: boolean;
  email: boolean;
}

export interface NotificationPreferences {
  categories: NotificationPreference[];
  /** Whether this server can send email at all. */
  emailAvailable: boolean;
}

export type TicketStatus = 'open' | 'answered' | 'awaiting_client' | 'closed';

export interface SupportTicket {
  id: number;
  reference: string;
  subject: string;
  category: string;
  priority: string;
  status: TicketStatus;
  source: 'form' | 'chat';
  rating: number;
  ratingComment: string;
  messages: number;
  createdAt: string;
  updatedAt: string;
  closedAt: string | null;
}

export interface TicketMessage {
  id: number;
  author: 'client' | 'staff' | 'system';
  authorName: string;
  body: string;
  attachments: KycDocument[];
  createdAt: string;
}

export interface TicketDetail {
  ticket: SupportTicket;
  messages: TicketMessage[];
}

export interface FaqEntry {
  id: string;
  topic: string;
  question: string;
  answer: string;
  link?: string;
}

export interface SupportConfig {
  categories: Choice[];
  priorities: Choice[];
  topics: Choice[];
  faq: FaqEntry[];
  /** Whether the chat assistant is set up on this server. */
  assistant: boolean;
}

export interface AssistantMessage {
  id: number;
  role: 'user' | 'assistant';
  body: string;
  createdAt: string;
}

export interface AssistantConversation {
  id: number;
  status: 'open' | 'ended' | 'handed_off';
  messages: AssistantMessage[];
  /** Questions the client can still ask in this conversation. */
  turnsLeft: number;
}

export interface AssistantState {
  available: boolean;
  conversation: AssistantConversation | null;
  limits: { messageLength: number; turns: number; perHour: number };
}

// ── Partner programme ───────────────────────────────────────────────────────

export type PartnerStatus = 'pending' | 'approved' | 'rejected';

export interface Partner {
  status: PartnerStatus;
  website: string;
  promotion: string;
  audience: string;
  /** Why an application was turned down. */
  reason: string;
  /** 'wallet' or 'login:N'. */
  payout: string;
  payoutLabel: string;
  appliedAt: string;
  decidedAt: string | null;
  /** Approved partners only. */
  code?: string;
  link?: string;
}

export interface ReferredClient {
  /** Initials only. */
  client: string;
  /** Masked, like k•••@e•••.com. */
  email: string;
  joinedAt: string;
  trades: number;
  lots: number;
  earned: number;
}

export interface PartnerRebate {
  id: number;
  deal: number;
  client: string;
  symbol: string;
  lots: number;
  amount: number;
  status: 'pending' | 'paid';
  /** The payment's reference once paid. */
  reference: string;
  createdAt: string;
}

export interface PartnerView {
  programme: { rebatePerLot: number; minimumPayout: number; currency: string; eligible: boolean };
  partner: Partner | null;
  stats?: {
    referred: number;
    trading: number;
    lots: number;
    earned: number;
    paid: number;
    unpaid: number;
  };
  referrals?: ReferredClient[];
  rebates?: PartnerRebate[];
  payoutOptions?: Array<{ value: string; label: string }>;
}

export interface PartnerApplication {
  website: string;
  promotion: string;
  audience: string;
}

// ── Rewards ─────────────────────────────────────────────────────────────────

export interface RewardTier {
  id: string;
  name: string;
  min: number;
}

export interface Promotion {
  code: string;
  title: string;
  description: string;
  bonus: number;
  minTier: string;
  needsDeposit: boolean;
  redeemed: boolean;
  /** Not yet taken: whether the client may, and why not. */
  eligible?: boolean;
  reason?: string;
  /** The reason's English template and values (see serverText). */
  reasonTemplate?: string;
  vars?: ServerVars;
  /** Taken: when, under which terms version, and the bonus payment. */
  redeemedAt?: string;
  termsVersion?: string;
  reference?: string;
}

export interface PointsEntry {
  id: number;
  points: number;
  reason: string;
  detail: string;
  deal: number;
  createdAt: string;
  /** The detail's English template and values (see serverText); absent on older entries. */
  detailTemplate?: string;
  vars?: ServerVars;
}

export type RewardsView =
  | { enabled: false }
  | {
      enabled: true;
      pointsPerLot: number;
      points: number;
      tier: RewardTier;
      next: (RewardTier & { remaining: number }) | null;
      tiers: RewardTier[];
      history: PointsEntry[];
      promotions: Promotion[];
      terms: { id: string; title: string; version: string; accepted: string };
    };

// ── Copy trading ────────────────────────────────────────────────────────────

/** A strategy as anyone signed in sees it: results, never who or which account. */
export interface CopyStrategy {
  id: number;
  name: string;
  description: string;
  kind: 'real' | 'demo';
  kindLabel: string;
  minFollow: number;
  currency: string;
  since: string;
  status: 'active' | 'closed';
  followers: number;
  /** Percent, from closed trades since the strategy started. */
  return: number;
  maxDrawdown: number;
  trades: number;
  winRate: number;
  /** The return after each closed trade, the last 60. */
  growth: number[];
  mine: boolean;
  /** The client's own strategies only. */
  login?: string;
  closedAt?: string | null;
}

export interface CopyLink {
  id: number;
  strategyId: number;
  strategyName: string;
  kind: 'real' | 'demo';
  login: string;
  mode: 'proportional' | 'fixed';
  multiplier: number;
  lots: number;
  /** Percent of startEquity; 0 for no limit. */
  maxDrawdown: number;
  startEquity: number;
  status: 'active' | 'paused' | 'stopped';
  /** Why it stopped: client, max_loss or strategy_closed. */
  reason: string;
  since: string;
  updatedAt: string;
  /** Closed and open copies together; null once stopped. */
  profit: number | null;
  openCopies: number;
  /** After a stop: copies closed, and copies left open because their market is closed. */
  closed?: number;
  left?: number;
}

export interface CopyAccount {
  login: string;
  kind: 'real' | 'demo';
  kindLabel: string;
  equity: number;
  currency: string;
  role: '' | 'provider' | 'following';
}

export interface CopyTradingView {
  strategies: CopyStrategy[];
  mine: CopyStrategy[];
  links: CopyLink[];
  accounts: CopyAccount[];
  limits: {
    multiplierMin: number;
    multiplierMax: number;
    lotsMin: number;
    lotsMax: number;
    drawdownMin: number;
    drawdownMax: number;
    minFollowMax: number;
  };
}

export interface NewStrategy {
  login: string;
  name: string;
  description: string;
  minFollow: number;
}

export interface FollowRequest {
  strategyId: number;
  login: string;
  mode: 'proportional' | 'fixed';
  multiplier?: number;
  lots?: number;
  /** Percent; 0 for no limit. */
  maxDrawdown: number;
  acceptRisk: boolean;
}

export interface Redemption {
  code: string;
  bonus: number;
  termsVersion: string;
  reference: string;
  redeemedAt: string;
}

export interface TicketInput {
  subject: string;
  category: string;
  priority: string;
  message: string;
  attachments: number[];
}

export interface StatementPeriod {
  period: string;
  label: string;
}

export interface StatementLine {
  date: string;
  reference: string;
  description: string;
  amount: number;
}

export interface StatementSection {
  kind: 'wallet' | 'account';
  login?: string;
  title: string;
  opening: number;
  closing: number;
  credits: number;
  debits: number;
  lines: StatementLine[];
}

export interface Statement {
  period: string;
  label: string;
  currency: string;
  sections: StatementSection[];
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
  /** The shared demo account (public password): its security settings are locked. */
  sharedDemo?: boolean;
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
      /** 'blob' for a file the CRM sends back (a statement). */
      as?: 'json' | 'blob';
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
      as?: 'json' | 'blob';
    },
  ): Promise<T> {
    const headers: Record<string, string> = {
      Accept: init.as === 'blob' ? '*/*' : 'application/json',
    };
    // An upload goes as multipart form data: the browser sets its own type.
    const form = typeof FormData !== 'undefined' && init.body instanceof FormData;
    if (init.stepUp) headers['X-Step-Up'] = init.stepUp;
    // The same key on a retry (and on the repeat after a step-up) makes the
    // CRM answer with the operation it already created.
    if (init.idempotencyKey) headers['Idempotency-Key'] = init.idempotencyKey;
    if (init.body !== undefined && !form) headers['Content-Type'] = 'application/json';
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
        body:
          init.body === undefined
            ? undefined
            : form
              ? (init.body as FormData)
              : JSON.stringify(init.body),
        signal: init.signal,
        credentials: 'omit',
      });
    } catch (error) {
      throw TradingError.from(error, {
        kind: 'network',
        message: 'The account service could not be reached.',
      });
    }
    if (response.ok && init.as === 'blob') return (await response.blob()) as T;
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

  submitIdentity(input: IdentityInput) {
    return this.request<{ user: ClientUser; verification: Verification }>(
      '/client-api/verification/identity',
      { method: 'POST', body: input },
    );
  }

  submitAddress(input: AddressInput) {
    return this.request<{ user: ClientUser; verification: Verification }>(
      '/client-api/verification/address',
      { method: 'POST', body: input },
    );
  }

  submitSuitability(input: SuitabilityInput) {
    return this.request<{ user: ClientUser; verification: Verification }>(
      '/client-api/verification/suitability',
      { method: 'POST', body: input },
    );
  }

  // ── Documents ───────────────────────────────────────────────────────────

  /** The full address of a CRM path, for a link the browser opens itself. */
  url(path: string): string {
    return `${this.crmBaseUrl}${path}`;
  }

  uploadKycDocument(kind: KycDocumentKind, file: Blob, fileName: string) {
    const form = new FormData();
    form.append('kind', kind);
    form.append('file', file, fileName);
    return this.request<KycDocument>('/client-api/kyc/documents', { method: 'POST', body: form });
  }

  kycDocuments(signal?: AbortSignal) {
    return this.request<KycDocument[]>('/client-api/kyc/documents', { signal });
  }

  /** A link to view the document, valid for about two minutes. */
  kycDocumentLink(id: number) {
    return this.request<{ url: string; expiresAt: string; contentType: string; fileName: string }>(
      `/client-api/kyc/documents/${id}/link`,
      { method: 'POST' },
    );
  }

  agreements(signal?: AbortSignal) {
    return this.request<Agreement[]>('/client-api/agreements', { signal });
  }

  agreement(id: string, signal?: AbortSignal) {
    return this.request<AgreementText>(`/client-api/agreements/${encodeURIComponent(id)}`, {
      signal,
    });
  }

  acceptAgreement(id: string, version: string) {
    return this.request<Agreement[]>(`/client-api/agreements/${encodeURIComponent(id)}/accept`, {
      method: 'POST',
      body: { version },
    });
  }

  statements(signal?: AbortSignal) {
    return this.request<{ periods: StatementPeriod[] }>('/client-api/statements', { signal });
  }

  statement(period: string, signal?: AbortSignal) {
    return this.request<Statement>(`/client-api/statements/${encodeURIComponent(period)}`, {
      signal,
    });
  }

  // ── Notifications ───────────────────────────────────────────────────────

  notifications(
    query: { category?: string; unread?: boolean; before?: number; limit?: number } = {},
    signal?: AbortSignal,
  ) {
    const params = new URLSearchParams();
    if (query.category) params.set('category', query.category);
    if (query.unread) params.set('unread', '1');
    if (query.before) params.set('before', String(query.before));
    if (query.limit) params.set('limit', String(query.limit));
    const qs = params.toString();
    return this.request<NotificationPage>(`/client-api/notifications${qs ? `?${qs}` : ''}`, {
      signal,
    });
  }

  /** Marks the given notifications read, or every one when ids is null. */
  markNotificationsRead(ids: number[] | null) {
    return this.request<{ ok: boolean }>('/client-api/notifications/read', {
      method: 'POST',
      body: { ids },
    });
  }

  notificationPreferences(signal?: AbortSignal) {
    return this.request<NotificationPreferences>('/client-api/notifications/preferences', {
      signal,
    });
  }

  setNotificationPreferences(preferences: Record<string, { inApp: boolean; email: boolean }>) {
    return this.request<NotificationPreferences>('/client-api/notifications/preferences', {
      method: 'PUT',
      body: { preferences },
    });
  }

  // ── Support ─────────────────────────────────────────────────────────────

  supportConfig(signal?: AbortSignal) {
    return this.request<SupportConfig>('/client-api/support', { signal });
  }

  tickets(signal?: AbortSignal) {
    return this.request<SupportTicket[]>('/client-api/support/tickets', { signal });
  }

  openTicket(input: TicketInput) {
    return this.request<SupportTicket>('/client-api/support/tickets', {
      method: 'POST',
      body: input,
    });
  }

  ticket(id: number, signal?: AbortSignal) {
    return this.request<TicketDetail>(`/client-api/support/tickets/${id}`, { signal });
  }

  replyToTicket(id: number, body: string, attachments: number[]) {
    return this.request<TicketDetail>(`/client-api/support/tickets/${id}/messages`, {
      method: 'POST',
      body: { body, attachments },
    });
  }

  closeTicket(id: number) {
    return this.request<TicketDetail>(`/client-api/support/tickets/${id}/close`, {
      method: 'POST',
    });
  }

  rateTicket(id: number, rating: number, comment: string) {
    return this.request<TicketDetail>(`/client-api/support/tickets/${id}/rating`, {
      method: 'POST',
      body: { rating, comment },
    });
  }

  assistant(signal?: AbortSignal) {
    return this.request<AssistantState>('/client-api/support/assistant', { signal });
  }

  askAssistant(message: string) {
    return this.request<{ conversation: AssistantConversation }>(
      '/client-api/support/assistant/messages',
      { method: 'POST', body: { message } },
    );
  }

  newAssistantConversation() {
    return this.request<{ conversation: null }>('/client-api/support/assistant/new', {
      method: 'POST',
    });
  }

  /** Turns the conversation into a support request with its transcript. */
  handOffAssistant(category: string, note: string) {
    return this.request<SupportTicket>('/client-api/support/assistant/handoff', {
      method: 'POST',
      body: { category, note },
    });
  }

  // ── Partner programme and rewards ───────────────────────────────────────

  partners(signal?: AbortSignal) {
    return this.request<PartnerView>('/client-api/partners', { signal });
  }

  applyAsPartner(input: PartnerApplication) {
    return this.request<Partner>('/client-api/partners/apply', { method: 'POST', body: input });
  }

  /** Needs a step-up; request() asks for it and retries. */
  setPartnerPayout(payout: string) {
    return this.request<Partner>('/client-api/partners/payout', {
      method: 'POST',
      body: { payout },
    });
  }

  rewards(signal?: AbortSignal) {
    return this.request<RewardsView>('/client-api/rewards', { signal });
  }

  /** Takes a promotion under the Bonus and Promotion Terms at termsVersion. */
  redeemPromotion(code: string, termsVersion: string) {
    return this.request<Redemption>('/client-api/rewards/promotions', {
      method: 'POST',
      body: { code, termsVersion },
    });
  }

  // ── Copy trading ────────────────────────────────────────────────────────

  copyTrading(signal?: AbortSignal) {
    return this.request<CopyTradingView>('/client-api/copy-trading', { signal });
  }

  createStrategy(input: NewStrategy) {
    return this.request<CopyStrategy>('/client-api/copy-trading/strategies', {
      method: 'POST',
      body: input,
    });
  }

  closeStrategy(id: number) {
    return this.request<CopyStrategy>(`/client-api/copy-trading/strategies/${id}/close`, {
      method: 'POST',
    });
  }

  followStrategy(input: FollowRequest) {
    return this.request<CopyLink>('/client-api/copy-trading/follow', {
      method: 'POST',
      body: input,
    });
  }

  setCopyPaused(id: number, paused: boolean) {
    return this.request<CopyLink>(
      `/client-api/copy-trading/links/${id}/${paused ? 'pause' : 'resume'}`,
      { method: 'POST' },
    );
  }

  stopCopying(id: number, closePositions: boolean) {
    return this.request<CopyLink>(`/client-api/copy-trading/links/${id}/stop`, {
      method: 'POST',
      body: { closePositions },
    });
  }

  statementFile(period: string, format: 'csv' | 'html') {
    return this.request<Blob>(
      `/client-api/statements/${encodeURIComponent(period)}?format=${format}`,
      { as: 'blob' },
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
