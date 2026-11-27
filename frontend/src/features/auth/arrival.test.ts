import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  RETURN_LOOP_WINDOW_MS,
  RETURN_REDIRECT_AT_KEY,
  RETURN_URL_KEY,
  acceptReturnUrl,
  captureArrival,
  forgetSignupRequest,
  leaveForReturnUrl,
  pendingReturnUrl,
  resumeReturnUrl,
  signupRequested,
} from './arrival';

/**
 * XFIV Trade sends a signed-out or expired visitor to the client area with
 * ?returnUrl=<its own address>. Followed blindly, that parameter is an open
 * redirect from a sign-in page; followed on a restored token alone, it is a
 * loop between two apps that disagree about the session.
 */

const HERE = 'https://client.xfiv.test';
const TERMINAL = 'https://trade.xfiv.test';

function at(path: string) {
  const url = new URL(path, HERE);
  return { origin: url.origin, pathname: url.pathname, search: url.search, hash: url.hash };
}

let storage: Storage;
beforeEach(() => {
  sessionStorage.clear();
  storage = sessionStorage;
  forgetSignupRequest();
});
afterEach(() => forgetSignupRequest());

describe('acceptReturnUrl', () => {
  it('accepts the terminal origin and the client area’s own', () => {
    expect(acceptReturnUrl(`${TERMINAL}/?account=1010`, HERE, TERMINAL)).toBe(
      `${TERMINAL}/?account=1010`,
    );
    expect(acceptReturnUrl(`${HERE}/accounts`, HERE, TERMINAL)).toBe(`${HERE}/accounts`);
  });

  it('drops every other address', () => {
    for (const raw of [
      'https://evil.example/',
      'https://trade.xfiv.test.evil.example/',
      'http://trade.xfiv.test/', // another scheme is another origin
      'https://trade.xfiv.test:8443/',
      '//evil.example/x',
      '/accounts', // not absolute
      'javascript:alert(1)',
      'data:text/html,hi',
      '',
      null,
    ]) {
      expect(acceptReturnUrl(raw, HERE, TERMINAL)).toBeNull();
    }
  });

  it('accepts only its own origin when no terminal origin is configured', () => {
    expect(acceptReturnUrl(`${TERMINAL}/`, HERE, '')).toBeNull();
    expect(acceptReturnUrl(`${HERE}/wallet`, HERE, '')).toBe(`${HERE}/wallet`);
  });

  it('never sends a fresh sign-in to the sign-out address', () => {
    // jsdom's own origin: the client area under /pa there.
    const here = window.location.origin;
    expect(acceptReturnUrl(`${here}/pa/sign-out`, here, '')).toBeNull();
    expect(acceptReturnUrl(`${here}/pa/sign-out/`, here, '')).toBeNull();
  });
});

describe('captureArrival', () => {
  it('keeps an accepted return address for the tab and takes it out of the address bar', () => {
    const replace = vi.fn();
    const target = `${TERMINAL}/?account=1010`;
    captureArrival(
      at(`/dashboard?returnUrl=${encodeURIComponent(target)}&tab=x#top`),
      storage,
      replace,
      TERMINAL,
    );
    expect(storage.getItem(RETURN_URL_KEY)).toBe(target);
    expect(replace).toHaveBeenCalledWith('/dashboard?tab=x#top');
  });

  it('drops a foreign return address — and forgets an earlier one', () => {
    storage.setItem(RETURN_URL_KEY, `${TERMINAL}/`);
    const replace = vi.fn();
    captureArrival(at('/?returnUrl=https%3A%2F%2Fevil.example%2F'), storage, replace, TERMINAL);
    expect(storage.getItem(RETURN_URL_KEY)).toBeNull();
    expect(replace).toHaveBeenCalledWith('/');
  });

  it('reads ?signup=1 once and takes it out of the address bar', () => {
    const replace = vi.fn();
    captureArrival(at('/accounts?signup=1'), storage, replace, TERMINAL);
    expect(signupRequested()).toBe(true);
    expect(replace).toHaveBeenCalledWith('/accounts');
    forgetSignupRequest();
    expect(signupRequested()).toBe(false);

    captureArrival(at('/?signup=0'), storage, replace, TERMINAL);
    expect(signupRequested()).toBe(false);
  });

  it('leaves an address without either parameter alone', () => {
    const replace = vi.fn();
    captureArrival(at('/dashboard?tab=x'), storage, replace, TERMINAL);
    expect(replace).not.toHaveBeenCalled();
  });
});

describe('after a sign-in', () => {
  it('leaves for the kept address and stamps the departure', () => {
    const target = `${TERMINAL}/?account=1010`;
    storage.setItem(RETURN_URL_KEY, target);
    const go = vi.fn();
    expect(
      leaveForReturnUrl({ storage, location: at('/'), now: 1_000, go, terminalOrigin: TERMINAL }),
    ).toBe(true);
    expect(go).toHaveBeenCalledWith(target);
    expect(storage.getItem(RETURN_URL_KEY)).toBeNull();
    expect(JSON.parse(storage.getItem(RETURN_REDIRECT_AT_KEY) as string)).toEqual({
      url: target,
      at: 1_000,
    });
  });

  it('stays when nothing is kept, or the kept value was tampered with', () => {
    const go = vi.fn();
    expect(leaveForReturnUrl({ storage, location: at('/'), go, terminalOrigin: TERMINAL })).toBe(
      false,
    );
    storage.setItem(RETURN_URL_KEY, 'https://evil.example/');
    expect(leaveForReturnUrl({ storage, location: at('/'), go, terminalOrigin: TERMINAL })).toBe(
      false,
    );
    expect(go).not.toHaveBeenCalled();
  });

  it('stays when the kept address is this very page (replace() would not reload)', () => {
    storage.setItem(RETURN_URL_KEY, `${HERE}/dashboard#x`);
    const go = vi.fn();
    expect(
      leaveForReturnUrl({ storage, location: at('/dashboard'), go, terminalOrigin: TERMINAL }),
    ).toBe(false);
    expect(go).not.toHaveBeenCalled();
  });
});

describe('signed in already', () => {
  const target = `${TERMINAL}/?account=1010`;

  it('leaves once, then holds the same address for ten seconds', () => {
    const go = vi.fn();
    storage.setItem(RETURN_URL_KEY, target);
    expect(
      resumeReturnUrl({ storage, location: at('/'), now: 50_000, go, terminalOrigin: TERMINAL }),
    ).toEqual({ kind: 'left', url: target });
    expect(go).toHaveBeenCalledTimes(1);

    // XFIV Trade sent the visitor straight back.
    storage.setItem(RETURN_URL_KEY, target);
    expect(
      resumeReturnUrl({
        storage,
        location: at('/'),
        now: 50_000 + RETURN_LOOP_WINDOW_MS - 1,
        go,
        terminalOrigin: TERMINAL,
      }),
    ).toEqual({ kind: 'held', url: target });
    expect(go).toHaveBeenCalledTimes(1);
    // Held means forgotten: a later reload does not leave on its own.
    expect(pendingReturnUrl(storage, HERE, TERMINAL)).toBeNull();
  });

  it('leaves again once the window has passed, or for another address', () => {
    const go = vi.fn();
    storage.setItem(RETURN_REDIRECT_AT_KEY, JSON.stringify({ url: target, at: 50_000 }));

    storage.setItem(RETURN_URL_KEY, target);
    expect(
      resumeReturnUrl({
        storage,
        location: at('/'),
        now: 50_000 + RETURN_LOOP_WINDOW_MS,
        go,
        terminalOrigin: TERMINAL,
      }).kind,
    ).toBe('left');

    storage.setItem(RETURN_URL_KEY, `${TERMINAL}/?account=2020`);
    expect(
      resumeReturnUrl({
        storage,
        location: at('/'),
        now: 50_000 + RETURN_LOOP_WINDOW_MS + 1,
        go,
        terminalOrigin: TERMINAL,
      }).kind,
    ).toBe('left');
    expect(go).toHaveBeenCalledTimes(2);
  });

  it('a departure right after a sign-in counts for the guard too', () => {
    const go = vi.fn();
    storage.setItem(RETURN_URL_KEY, target);
    leaveForReturnUrl({ storage, location: at('/'), now: 1_000, go, terminalOrigin: TERMINAL });
    storage.setItem(RETURN_URL_KEY, target);
    expect(
      resumeReturnUrl({ storage, location: at('/'), now: 5_000, go, terminalOrigin: TERMINAL })
        .kind,
    ).toBe('held');
  });

  it('does nothing without a kept address', () => {
    const go = vi.fn();
    expect(resumeReturnUrl({ storage, location: at('/'), go, terminalOrigin: TERMINAL })).toEqual({
      kind: 'none',
    });
    expect(go).not.toHaveBeenCalled();
  });
});
