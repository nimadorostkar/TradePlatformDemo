import { env } from '@/app/config/env';
import type { ClientTransaction, MoneyEndpoint, MoneyOperation } from './api';
import { formatMoney } from './hooks';

/**
 * Shared words and shapes for money: how an endpoint reads, a fresh
 * idempotency key per request, and one row type for the financial history
 * that covers both ledger operations and the transactions recorded before
 * the ledger existed.
 */

export function endpointLabel(endpoint: MoneyEndpoint | string): string {
  if (endpoint === 'wallet') return 'Wallet';
  if (endpoint === 'external') return 'Outside XFIV';
  if (endpoint === 'bonus') return 'Bonus balance';
  if (endpoint === 'rebates') return 'Partner rebates';
  if (endpoint === 'promotions') return 'Promotion';
  if (endpoint.startsWith('login:')) return `Account #${endpoint.slice(6)}`;
  return endpoint;
}

/** The form value for an endpoint: 'wallet' or a login. */
export function endpointValue(endpoint: MoneyEndpoint | string): string {
  return endpoint.startsWith('login:') ? endpoint.slice(6) : endpoint;
}

/** A new key for one money request; reused only to repeat that same request. */
export function newIdempotencyKey(): string {
  const random =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 14)}`;
  return `pa-${random}`;
}

export type Direction = 'in' | 'out' | 'internal';

export interface FinancialRow {
  id: string;
  reference: string;
  date: string;
  kind: MoneyOperation['kind'];
  title: string;
  direction: Direction;
  amount: number;
  currency: string;
  status: string;
  stage: string;
  detail: string;
  operation?: MoneyOperation;
}

function operationDetail(op: MoneyOperation): string {
  if (op.failure) return op.failure;
  if (op.kind === 'withdrawal' && op.allocations.length > 0) {
    return op.allocations.map((a) => `${a.amount.toFixed(2)} → ${a.label}`).join(', ');
  }
  if (op.card) return op.card;
  return '';
}

/** Operations that ended without moving money. */
const UNDONE: ReadonlySet<string> = new Set(['failed', 'rejected', 'cancelled']);

export function rowFromOperation(op: MoneyOperation): FinancialRow {
  return {
    id: `op-${op.id}`,
    reference: op.reference,
    date: op.createdAt,
    kind: op.kind,
    title: op.title,
    // Nothing came in or went out of an operation that did not happen.
    direction: UNDONE.has(op.status)
      ? 'internal'
      : op.kind === 'deposit' || op.kind === 'rebate' || op.kind === 'bonus'
        ? 'in'
        : op.kind === 'withdrawal'
          ? 'out'
          : 'internal',
    amount: op.status === 'applied' && op.kind === 'deposit' ? op.net : op.amount,
    currency: op.currency,
    status: op.status,
    stage: op.stage,
    detail: operationDetail(op),
    operation: op,
  };
}

const LEGACY_TITLE: Record<ClientTransaction['kind'], string> = {
  deposit: 'Deposit to account',
  withdrawal: 'Withdrawal from account',
  transfer_in: 'Transfer into account',
  transfer_out: 'Transfer out of account',
};

export function rowFromTransaction(t: ClientTransaction): FinancialRow {
  const transfer = t.kind === 'transfer_in' || t.kind === 'transfer_out';
  return {
    id: `tx-${t.id}`,
    reference: '—',
    date: t.createdAt,
    kind: transfer ? 'transfer' : t.kind === 'deposit' ? 'deposit' : 'withdrawal',
    title: `${LEGACY_TITLE[t.kind]} #${t.login}${transfer && t.counterpart !== '0' ? ` (${t.kind === 'transfer_out' ? 'to' : 'from'} #${t.counterpart})` : ''}`,
    direction:
      t.kind === 'deposit' || t.kind === 'transfer_in'
        ? 'in'
        : t.kind === 'withdrawal' || t.kind === 'transfer_out'
          ? 'out'
          : 'internal',
    amount: t.amount,
    currency: t.currency,
    status: t.status,
    stage: '',
    detail: t.method,
  };
}

/** Newest first, operations and earlier transactions together. */
export function financialRows(
  operations: readonly MoneyOperation[] | undefined,
  transactions: readonly ClientTransaction[] | undefined,
): FinancialRow[] | undefined {
  if (!operations && !transactions) return undefined;
  return [
    ...(operations ?? []).map(rowFromOperation),
    ...(transactions ?? []).map(rowFromTransaction),
  ].sort((a, b) => (Date.parse(b.date) || 0) - (Date.parse(a.date) || 0));
}

/** Validates a typed amount against an optional floor and ceiling. */
export function amountProblem(
  text: string,
  limits: { min?: number | null; max?: number | null; maxLabel?: string; currency?: string } = {},
): string | null {
  if (text === '') return null;
  const n = Number(text);
  if (!Number.isFinite(n) || n <= 0) return 'Enter an amount above zero.';
  if (/\.\d{3,}/.test(text)) return 'Use at most two decimal places.';
  if (limits.min !== null && limits.min !== undefined && n < limits.min)
    return `The minimum is ${formatMoney(limits.min, limits.currency)}.`;
  if (limits.max !== null && limits.max !== undefined && n > limits.max)
    return `${limits.maxLabel ?? 'The maximum'} is ${formatMoney(limits.max, limits.currency)}.`;
  return null;
}

/**
 * The newer of two copies of one operation: the answer to the request that
 * created or changed it, and the copy polled since. Anything else is `held`.
 */
export function latestOperation(
  held: MoneyOperation | null,
  polled: MoneyOperation | undefined,
): MoneyOperation | null {
  if (!held || !polled || polled.id !== held.id) return held;
  return Date.parse(polled.updatedAt) >= Date.parse(held.updatedAt) ? polled : held;
}

/** Sends the browser to the payment provider's page for a card deposit. */
export function goToCheckout(op: MoneyOperation) {
  if (op.checkoutPath) window.location.assign(env().crmHttpUrl + op.checkoutPath);
}
