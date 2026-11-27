import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  __resetSignOutForTests,
  forgetSignedOut,
  markSignedOut,
  signOutEverywhere,
  wasSignedOut,
} from './sign-out';

beforeEach(() => {
  sessionStorage.clear();
  __resetSignOutForTests();
});
afterEach(() => __resetSignOutForTests());

function auth(tokens: unknown) {
  const order: string[] = [];
  return {
    order,
    getTokens: vi.fn(() => tokens),
    restore: vi.fn(async () => {
      order.push('restore');
      return { username: 'robin@example.test' };
    }),
    endSession: vi.fn(async () => {
      order.push('end');
    }),
  };
}

describe('signOutEverywhere', () => {
  it('restores the cookie session first when the page holds none, then ends it', async () => {
    const a = auth(null);
    await signOutEverywhere(a as never);
    expect(a.order).toEqual(['restore', 'end']);
  });

  it('ends the session the page already holds without asking the gateway first', async () => {
    const a = auth({ gatewayToken: 'jwt', crmToken: 'crm', expiresAt: null });
    await signOutEverywhere(a as never);
    expect(a.order).toEqual(['end']);
  });

  it('still ends the session when restoring fails', async () => {
    const a = auth(null);
    a.restore.mockRejectedValueOnce(new Error('offline'));
    await signOutEverywhere(a as never);
    expect(a.endSession).toHaveBeenCalledTimes(1);
  });

  it('runs once per page load, however often it is asked', async () => {
    const a = auth(null);
    await Promise.all([signOutEverywhere(a as never), signOutEverywhere(a as never)]);
    await signOutEverywhere(a as never);
    expect(a.restore).toHaveBeenCalledTimes(1);
    expect(a.endSession).toHaveBeenCalledTimes(1);
  });
});

describe('the signed-out notice', () => {
  it('lasts for the tab until the next sign-in', () => {
    expect(wasSignedOut()).toBe(false);
    markSignedOut();
    expect(wasSignedOut()).toBe(true);
    forgetSignedOut();
    expect(wasSignedOut()).toBe(false);
  });
});
