import { describe, expect, it, vi } from 'vitest';
import { ClientAreaApi } from './api';
import { parseStepUpChallenge, requestStepUp, settleStepUp, useStepUpStore } from './step-up';

const required = {
  error: 'Confirm it is you to continue.',
  code: 'step_up_required',
  action: 'withdrawal',
  actionLabel: 'Withdraw funds',
  methods: ['totp', 'passkey'],
};

function respond(status: number, body: unknown) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function client(
  fetchImpl: ReturnType<typeof vi.fn>,
  confirm?: (c: unknown) => Promise<string | null>,
) {
  const tokens = { get: () => ({ crmToken: 'crm-token', gatewayToken: 'jwt' }) };
  return new ClientAreaApi('/crm', tokens as never, fetchImpl as unknown as typeof fetch, confirm);
}

describe('step-up', () => {
  it('asks once, then repeats the request with the step-up token', async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(respond(403, required))
      .mockResolvedValueOnce(respond(201, { id: 1, status: 'pending' }));
    const confirm = vi.fn().mockResolvedValue('step-up-token');
    await client(fetchImpl, confirm).createWithdrawal(
      { amount: 5, source: 'wallet' },
      'key-0123456789',
    );

    expect(confirm).toHaveBeenCalledWith({
      action: 'withdrawal',
      actionLabel: 'Withdraw funds',
      methods: ['totp', 'passkey'],
    });
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    const first = fetchImpl.mock.calls[0]![1] as RequestInit;
    const second = fetchImpl.mock.calls[1]![1] as RequestInit;
    expect((first.headers as Record<string, string>)['X-Step-Up']).toBeUndefined();
    expect((second.headers as Record<string, string>)['X-Step-Up']).toBe('step-up-token');
    expect(second.body).toBe(first.body);
    // The repeat is the same request: same key, so never a second withdrawal.
    expect((second.headers as Record<string, string>)['Idempotency-Key']).toBe('key-0123456789');
  });

  it('changes nothing when the person cancels', async () => {
    const fetchImpl = vi.fn().mockImplementation(() => Promise.resolve(respond(403, required)));
    const confirm = vi.fn().mockResolvedValue(null);
    await expect(
      client(fetchImpl, confirm).createWithdrawal(
        { amount: 5, source: 'wallet' },
        'key-0123456789',
      ),
    ).rejects.toMatchObject({ kind: 'canceled', code: 'step_up_cancelled' });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('does not ask twice for one request', async () => {
    const fetchImpl = vi.fn().mockImplementation(() => Promise.resolve(respond(403, required)));
    const confirm = vi.fn().mockResolvedValue('stale-token');
    await expect(
      client(fetchImpl, confirm).createWithdrawal(
        { amount: 5, source: 'wallet' },
        'key-0123456789',
      ),
    ).rejects.toMatchObject({ code: 'step_up_required' });
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it('passes other refusals straight through', async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValue(
        respond(403, { code: 'withdrawal_hold', error: 'Withdrawals are paused.' }),
      );
    const confirm = vi.fn();
    await expect(
      client(fetchImpl, confirm).createWithdrawal(
        { amount: 5, source: 'wallet' },
        'key-0123456789',
      ),
    ).rejects.toMatchObject({ code: 'withdrawal_hold', message: 'Withdrawals are paused.' });
    expect(confirm).not.toHaveBeenCalled();
  });

  it('reads the challenge and keeps only methods it knows', () => {
    expect(parseStepUpChallenge({ ...required, methods: ['sms', 'password'] })).toEqual({
      action: 'withdrawal',
      actionLabel: 'Withdraw funds',
      methods: ['password'],
    });
    expect(parseStepUpChallenge({ code: 'withdrawal_hold' })).toBeNull();
  });

  it('settles the pending request, and a newer one cancels the older', async () => {
    const first = requestStepUp({ action: 'a', actionLabel: 'A', methods: ['password'] });
    const second = requestStepUp({ action: 'b', actionLabel: 'B', methods: ['password'] });
    await expect(first).resolves.toBeNull();
    expect(useStepUpStore.getState().pending?.challenge.action).toBe('b');
    settleStepUp('tok');
    await expect(second).resolves.toBe('tok');
    expect(useStepUpStore.getState().pending).toBeNull();
  });
});
