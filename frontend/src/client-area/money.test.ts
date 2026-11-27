import { describe, expect, it } from 'vitest';
import type { ClientTransaction, MoneyOperation } from './api';
import {
  amountProblem,
  endpointLabel,
  endpointValue,
  financialRows,
  latestOperation,
  newIdempotencyKey,
} from './money';

const op = (over: Partial<MoneyOperation>): MoneyOperation => ({
  id: 1,
  reference: 'OP-000001',
  kind: 'deposit',
  status: 'applied',
  phase: '',
  title: 'Deposit to wallet',
  stage: 'Completed',
  amount: 100,
  fee: 0,
  net: 100,
  currency: 'USD',
  method: 'card',
  source: 'external',
  target: 'wallet',
  virtual: false,
  failure: '',
  createdAt: '2026-11-27T10:00:00Z',
  updatedAt: '2026-11-27T10:00:00Z',
  dueAt: null,
  allocations: [],
  ...over,
});

const tx: ClientTransaction = {
  id: 7,
  login: '1010',
  kind: 'transfer_out',
  amount: 25,
  currency: 'USD',
  method: 'Internal transfer',
  status: 'completed',
  counterpart: '2020',
  comment: '',
  createdAt: '2026-11-26T10:00:00Z',
};

describe('money helpers', () => {
  it('names endpoints the way people read them', () => {
    expect(endpointLabel('wallet')).toBe('Wallet');
    expect(endpointLabel('login:1010')).toBe('Account #1010');
    expect(endpointValue('login:1010')).toBe('1010');
    expect(endpointValue('wallet')).toBe('wallet');
  });

  it('makes keys the CRM accepts, a new one each time', () => {
    const a = newIdempotencyKey();
    expect(a).toMatch(/^[A-Za-z0-9_-]{8,80}$/);
    expect(newIdempotencyKey()).not.toBe(a);
  });

  it('checks amounts against limits', () => {
    expect(amountProblem('')).toBeNull();
    expect(amountProblem('0')).toMatch(/above zero/);
    expect(amountProblem('1.234')).toMatch(/two decimal/);
    expect(amountProblem('5', { min: 10 })).toMatch(/minimum/);
    expect(amountProblem('50', { max: 40, maxLabel: 'Free margin' })).toMatch(/^Free margin/);
    expect(amountProblem('25.50', { min: 10, max: 40 })).toBeNull();
  });

  it('merges operations and earlier transactions, newest first', () => {
    const rows = financialRows(
      [
        op({
          id: 2,
          kind: 'withdrawal',
          title: 'Withdrawal from wallet',
          status: 'pending',
          createdAt: '2026-11-27T12:00:00Z',
          allocations: [{ method: 'card', label: 'Visa •••• 4242', amount: 30 }],
        }),
        op({}),
      ],
      [tx],
    )!;
    expect(rows.map((r) => r.id)).toEqual(['op-2', 'op-1', 'tx-7']);
    expect(rows[0]).toMatchObject({ direction: 'out', detail: '30.00 → Visa •••• 4242' });
    expect(rows[2]).toMatchObject({ direction: 'out', kind: 'transfer', reference: '—' });
    expect(rows[2]!.title).toContain('#2020');
    expect(financialRows(undefined, undefined)).toBeUndefined();
    const cancelled = financialRows([op({ kind: 'withdrawal', status: 'cancelled' })], [])!;
    expect(cancelled[0]!.direction).toBe('internal');
  });

  it('shows the newer copy of an operation', () => {
    const pending = op({ status: 'pending', updatedAt: '2026-11-27T10:00:00Z' });
    const sent = op({ status: 'applied', updatedAt: '2026-11-27T10:01:00Z' });
    expect(latestOperation(pending, sent)).toBe(sent);
    // A cancellation answered just now beats a poll from before it.
    expect(latestOperation(sent, pending)).toBe(sent);
    expect(latestOperation(pending, op({ id: 9, updatedAt: '2026-11-28T00:00:00Z' }))).toBe(
      pending,
    );
    expect(latestOperation(null, sent)).toBeNull();
    expect(latestOperation(pending, undefined)).toBe(pending);
  });
});
