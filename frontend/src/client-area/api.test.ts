import { describe, expect, it, vi } from 'vitest';
import { TradingError } from '@/domain/common/errors';
import { ClientAreaApi } from './api';
import { errorReference } from './components/format';

function api(response: { status: number; body?: unknown }, crmToken: string | null = 'crm-token') {
  const fetchImpl = vi.fn(
    async () =>
      new Response(response.body === undefined ? null : JSON.stringify(response.body), {
        status: response.status,
        headers: { 'Content-Type': 'application/json' },
      }),
  );
  const tokens = { get: () => (crmToken ? { crmToken, gatewayToken: 'jwt' } : null) };
  return {
    api: new ClientAreaApi('/crm', tokens as never, fetchImpl as unknown as typeof fetch),
    fetchImpl,
  };
}

describe('ClientAreaApi', () => {
  it('sends the CRM bearer token, JSON bodies and the idempotency key', async () => {
    const { api: client, fetchImpl } = api({ status: 201, body: { id: 1, status: 'pending' } });
    await client.createDeposit(
      { amount: 10, method: 'card', target: 'wallet', returnPath: '/payments/deposit' },
      'key-0123456789',
    );
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('/crm/client-api/deposits');
    const headers = init.headers as Record<string, string>;
    expect(headers.Authorization).toBe('Bearer crm-token');
    expect(headers['Idempotency-Key']).toBe('key-0123456789');
    expect(JSON.parse(String(init.body))).toEqual({
      amount: 10,
      method: 'card',
      target: 'wallet',
      returnPath: '/payments/deposit',
    });
  });

  it("surfaces the server's own message for a refused request", async () => {
    const { api: client } = api({
      status: 403,
      body: { error: 'complete your profile to enable withdrawals', code: 'verification_required' },
    });
    await expect(
      client.createWithdrawal({ amount: 5, source: 'wallet' }, 'key-0123456789'),
    ).rejects.toMatchObject({
      kind: 'validation',
      code: 'verification_required',
      message: 'complete your profile to enable withdrawals',
    });
  });

  it('turns a 401 into an unauthorized error and a missing token into one without a request', async () => {
    const { api: expired } = api({ status: 401, body: {} });
    await expect(expired.me()).rejects.toMatchObject({ kind: 'unauthorized' });
    const { api: signedOut, fetchImpl } = api({ status: 200, body: {} }, null);
    await expect(signedOut.me()).rejects.toBeInstanceOf(TradingError);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("carries the server's correlation ID as the error's reference", async () => {
    const { api: client } = api({
      status: 500,
      body: { error: 'user store unavailable', correlationId: '0123456789abcdef' },
    });
    const error = await client.me().catch((e: unknown) => e);
    expect(error).toMatchObject({ kind: 'unavailable', requestId: '0123456789abcdef' });
    expect(errorReference(error)).toBe('0123456789abcdef');
    // An error made in the browser has no server reference to quote.
    expect(errorReference(new TradingError({ kind: 'network', message: 'offline' }))).toBeNull();
  });

  it('does not need a token for the public catalogue', async () => {
    const { api: client, fetchImpl } = api({ status: 200, body: { types: [] } }, null);
    await expect(client.catalogue()).resolves.toEqual({ types: [] });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });
});
