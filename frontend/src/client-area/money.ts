import { env } from '@/app/config/env';
import type { ClientTransaction, MoneyEndpoint, MoneyOperation } from './api';
import { formatMoney } from './hooks';
import { isRtl, t } from './i18n';

/**
 * Shared words and shapes for money: how an endpoint reads, a fresh
 * idempotency key per request, and one row type for the financial history
 * that covers both ledger operations and the transactions recorded before
 * the ledger existed.
 */

export function endpointLabel(endpoint: MoneyEndpoint | string): string {
  if (endpoint === 'wallet') return t('Wallet');
  if (endpoint === 'external') return t('Outside XFIV');
  if (endpoint === 'bonus') return t('Bonus balance');
  if (endpoint === 'rebates') return t('Partner rebates');
  if (endpoint === 'promotions') return t('Promotion');
  if (endpoint.startsWith('login:')) return t('Account #{login}', { login: endpoint.slice(6) });
  return endpoint;
}

/**
 * A value that reads left to right (a signed amount such as +12.50 USD),
 * kept in one piece inside right-to-left text. Unchanged in English.
 */
export function ltr(value: string): string {
  return isRtl() ? `\u2066${value}\u2069` : value;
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
  deposit: 'Deposit to account #{login}',
  withdrawal: 'Withdrawal from account #{login}',
  transfer_in: 'Transfer into account #{login}',
  transfer_out: 'Transfer out of account #{login}',
};

/** A transfer between two accounts names the other one too. */
const LEGACY_TRANSFER_TITLE: Record<'transfer_in' | 'transfer_out', string> = {
  transfer_in: 'Transfer into account #{login} (from #{counterpart})',
  transfer_out: 'Transfer out of account #{login} (to #{counterpart})',
};

function legacyTitle(tx: ClientTransaction): string {
  const vars = { login: tx.login, counterpart: tx.counterpart };
  if ((tx.kind === 'transfer_in' || tx.kind === 'transfer_out') && tx.counterpart !== '0') {
    return t(LEGACY_TRANSFER_TITLE[tx.kind], vars);
  }
  return t(LEGACY_TITLE[tx.kind], vars);
}

export function rowFromTransaction(tx: ClientTransaction): FinancialRow {
  const transfer = tx.kind === 'transfer_in' || tx.kind === 'transfer_out';
  return {
    id: `tx-${tx.id}`,
    reference: '—',
    date: tx.createdAt,
    kind: transfer ? 'transfer' : tx.kind === 'deposit' ? 'deposit' : 'withdrawal',
    title: legacyTitle(tx),
    direction:
      tx.kind === 'deposit' || tx.kind === 'transfer_in'
        ? 'in'
        : tx.kind === 'withdrawal' || tx.kind === 'transfer_out'
          ? 'out'
          : 'internal',
    amount: tx.amount,
    currency: tx.currency,
    status: tx.status,
    stage: '',
    detail: tx.method,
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
  if (!Number.isFinite(n) || n <= 0) return t('Enter an amount above zero.');
  if (/\.\d{3,}/.test(text)) return t('Use at most two decimal places.');
  if (limits.min !== null && limits.min !== undefined && n < limits.min)
    return t('The minimum is {amount}.', { amount: formatMoney(limits.min, limits.currency) });
  // maxLabel is English (e.g. 'Free margin') and is translated here.
  if (limits.max !== null && limits.max !== undefined && n > limits.max)
    return t('{limit} is {amount}.', {
      limit: t(limits.maxLabel ?? 'The maximum'),
      amount: formatMoney(limits.max, limits.currency),
    });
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
