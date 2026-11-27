import { afterEach, describe, expect, it } from 'vitest';
import { __setEnvForTests } from '@/app/config/env';
import { TEST_ENV } from '@/test/setup';
import {
  ROUTES,
  clientAreaRoot,
  isClientAreaPath,
  isSignOutPath,
  pageOfPath,
  portalLink,
  resolveLocation,
  resolveRoute,
  terminalUrl,
} from './router';

afterEach(() => __setEnvForTests(TEST_ENV));

describe('client-area routing', () => {
  it('follows a notification link only inside the client area', () => {
    expect(portalLink('/support?ticket=3')).toEqual({
      href: '/pa/support?ticket=3',
      path: '/pa/support',
      search: '?ticket=3',
    });
    expect(portalLink('/verification').href).toBe('/pa/verification');
    for (const outside of ['https://evil.example/x', '//evil.example', 'javascript:alert(1)', '']) {
      expect(portalLink(outside).href).toBe('/pa/dashboard');
    }
  });

  it('owns /pa and everything under it, and nothing else', () => {
    expect(isClientAreaPath('/pa')).toBe(true);
    expect(isClientAreaPath('/pa/')).toBe(true);
    expect(isClientAreaPath('/pa/payments/deposit')).toBe(true);
    expect(isClientAreaPath('/')).toBe(false);
    expect(isClientAreaPath('/party')).toBe(false);
  });

  it('resolves known routes exactly and lands unknown ones on the Dashboard', () => {
    expect(resolveRoute('/pa/payments/deposit')).toBe(ROUTES.deposit);
    expect(resolveRoute('/pa/payments/deposit/')).toBe(ROUTES.deposit);
    expect(resolveRoute('/pa/security')).toBe(ROUTES.security);
    expect(resolveRoute('/pa')).toBe(ROUTES.dashboard);
    expect(resolveRoute('/pa/nowhere')).toBe(ROUTES.dashboard);
  });

  it('keeps earlier addresses working, on the tab they meant', () => {
    expect(resolveLocation('/pa/trading/accounts')).toEqual({ route: ROUTES.accounts });
    expect(resolveLocation('/pa/settings')).toEqual({ route: ROUTES.profile });
    expect(resolveLocation('/pa/payments/history')).toEqual({
      route: ROUTES.history,
      search: '?tab=financial',
    });
    expect(resolveLocation('/pa/trading/history')).toEqual({
      route: ROUTES.history,
      search: '?tab=orders',
    });
    expect(resolveLocation('/pa/trading/performance')).toEqual({
      route: ROUTES.history,
      search: '?tab=trading',
    });
  });

  it('knows the sign-out address, which is not a page', () => {
    expect(ROUTES.signOut).toBe('/pa/sign-out');
    expect(isSignOutPath('/pa/sign-out')).toBe(true);
    expect(isSignOutPath('/pa/sign-out/')).toBe(true);
    expect(isSignOutPath('/pa/dashboard')).toBe(false);
    expect(isSignOutPath('/sign-out')).toBe(false);
    // No assistant link turns into a sign-out.
    expect(pageOfPath('/sign-out')).toBeNull();
    expect(pageOfPath('/wallet')).toBe('wallet');
    expect(clientAreaRoot()).toBe('/pa');
  });

  it('opens the terminal on a chosen account', () => {
    expect(terminalUrl('1010')).toBe('/?account=1010');
    expect(terminalUrl(null)).toBe('/');
  });
});

describe('on its own subdomain', () => {
  it('routes start at the root', () => {
    __setEnvForTests({ ...TEST_ENV, surface: 'client-area' });
    expect(ROUTES.deposit).toBe('/payments/deposit');
    expect(resolveRoute('/payments/deposit')).toBe('/payments/deposit');
    expect(resolveRoute('/')).toBe('/dashboard');
    // The terminal's "create account" link still lands on My accounts.
    expect(resolveLocation('/trading/accounts')).toEqual({ route: '/accounts' });
    // XFIV Trade's sign-out lands on <portal>/sign-out, then on the root.
    expect(isSignOutPath('/sign-out')).toBe(true);
    expect(clientAreaRoot()).toBe('/');
  });
});
