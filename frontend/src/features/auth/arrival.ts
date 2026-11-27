import { env } from '@/app/config/env';
import { isSignOutPath } from '@/client-area/router';

/**
 * What the address a visitor arrives on asks of the client area's sign-in:
 *
 *   ?returnUrl=<absolute URL>  where to go once signed in. XFIV Trade sends a
 *                              signed-out or expired visitor here with its own
 *                              address (its ?account= inside).
 *   ?signup=1                  open the registration form instead of sign-in.
 *
 * Both are read once, when the client area boots, and taken out of the
 * address bar. The return address is kept for the tab (sessionStorage) so it
 * survives the two-step and passkey steps and a reload, but not a new tab.
 *
 * Only two origins are accepted for it — the configured terminal's
 * (env().terminalOrigin) and the client area's own — so the parameter cannot
 * turn the sign-in page into an open redirect. Anything else is dropped.
 *
 * Leaving for it:
 *   - after a sign-in (any method) or a registration, at once;
 *   - when the visitor is signed in already, only after an authenticated call
 *     has worked (GET /client-api/me), never on a restored token alone. If
 *     this tab already left for the same address in the last 10 s, the
 *     terminal sent the visitor straight back: going again would be a loop,
 *     so the client area stays and offers a link instead.
 */

export const RETURN_URL_KEY = 'xfiv.return-url';
export const RETURN_REDIRECT_AT_KEY = 'xfiv.return-redirect-at';
/** How recent a departure to the same address must be to count as a loop. */
export const RETURN_LOOP_WINDOW_MS = 10_000;

type Where = Pick<Location, 'origin' | 'pathname' | 'search' | 'hash'>;

function tabStorage(): Storage | null {
  try {
    return typeof window === 'undefined' ? null : window.sessionStorage;
  } catch {
    // Storage blocked: the return address is simply not kept.
    return null;
  }
}

function replaceAddress(url: string): void {
  window.history.replaceState(window.history.state, '', url);
}

function goTo(url: string): void {
  window.location.replace(url);
}

/**
 * The return address when it may be followed: absolute http(s), on the
 * terminal's origin or this one, and not this client area's sign-out (a
 * sign-in that ends in a sign-out helps nobody). Otherwise null.
 */
export function acceptReturnUrl(
  raw: string | null | undefined,
  here: string = window.location.origin,
  terminalOrigin: string = env().terminalOrigin,
): string | null {
  if (!raw) return null;
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
  const allowed = [here, terminalOrigin].filter((origin) => origin !== '');
  if (!allowed.includes(url.origin)) return null;
  if (url.origin === here && isSignOutPath(url.pathname)) return null;
  return url.href;
}

let signupAsked = false;

/**
 * Reads ?returnUrl= and ?signup= from the address the client area booted on,
 * keeps what is acceptable and takes both out of the address bar.
 */
export function captureArrival(
  location: Where = window.location,
  storage: Storage | null = tabStorage(),
  replace: (url: string) => void = replaceAddress,
  terminalOrigin: string = env().terminalOrigin,
): void {
  const params = new URLSearchParams(location.search);
  const hasReturn = params.has('returnUrl');
  const hasSignup = params.has('signup');
  if (!hasReturn && !hasSignup) return;

  if (hasReturn) {
    const accepted = acceptReturnUrl(params.get('returnUrl'), location.origin, terminalOrigin);
    try {
      // A refused address also forgets an earlier one: the latest link is
      // what the visitor followed.
      if (accepted) storage?.setItem(RETURN_URL_KEY, accepted);
      else storage?.removeItem(RETURN_URL_KEY);
    } catch {
      // Storage blocked: the visitor stays in the client area after sign-in.
    }
    params.delete('returnUrl');
  }
  if (hasSignup) {
    signupAsked = params.get('signup') === '1';
    params.delete('signup');
  }
  const search = params.toString();
  replace(`${location.pathname}${search ? `?${search}` : ''}${location.hash}`);
}

/** Whether the address asked for the registration form (?signup=1). */
export function signupRequested(): boolean {
  return signupAsked;
}

/** The registration request is answered (signed in or registered). */
export function forgetSignupRequest(): void {
  signupAsked = false;
}

/** The kept return address, checked again (storage is not trusted blindly). */
export function pendingReturnUrl(
  storage: Storage | null = tabStorage(),
  here: string = window.location.origin,
  terminalOrigin: string = env().terminalOrigin,
): string | null {
  let raw: string | null = null;
  try {
    raw = storage?.getItem(RETURN_URL_KEY) ?? null;
  } catch {
    return null;
  }
  return acceptReturnUrl(raw, here, terminalOrigin);
}

export function forgetReturnUrl(storage: Storage | null = tabStorage()): void {
  try {
    storage?.removeItem(RETURN_URL_KEY);
  } catch {
    // Nothing kept, nothing to forget.
  }
}

interface Departure {
  url: string;
  at: number;
}

function lastDeparture(storage: Storage | null): Departure | null {
  try {
    const raw = storage?.getItem(RETURN_REDIRECT_AT_KEY);
    if (!raw) return null;
    const value = JSON.parse(raw) as Partial<Departure>;
    return typeof value.url === 'string' && typeof value.at === 'number'
      ? { url: value.url, at: value.at }
      : null;
  } catch {
    return null;
  }
}

/** Same page as this one, apart from the fragment: replace() would not reload. */
function isThisDocument(url: string, location: Where): boolean {
  const target = new URL(url);
  return (
    target.origin === location.origin &&
    target.pathname === location.pathname &&
    target.search === location.search
  );
}

export interface LeaveOptions {
  storage?: Storage | null;
  location?: Where;
  now?: number;
  go?: (url: string) => void;
  terminalOrigin?: string;
}

function depart(url: string, storage: Storage | null, now: number, go: (url: string) => void) {
  try {
    storage?.setItem(RETURN_REDIRECT_AT_KEY, JSON.stringify({ url, at: now }));
  } catch {
    // Without the stamp the loop guard cannot hold; leaving is still right.
  }
  go(url);
}

/**
 * Right after a sign-in or a registration: leaves for the kept return
 * address, if there is one. Returns whether it left.
 */
export function leaveForReturnUrl({
  storage = tabStorage(),
  location = window.location,
  now = Date.now(),
  go = goTo,
  terminalOrigin = env().terminalOrigin,
}: LeaveOptions = {}): boolean {
  const url = pendingReturnUrl(storage, location.origin, terminalOrigin);
  forgetReturnUrl(storage);
  if (!url || isThisDocument(url, location)) return false;
  depart(url, storage, now, go);
  return true;
}

export type Resumed =
  { kind: 'none' } | { kind: 'left'; url: string } | { kind: 'held'; url: string };

/**
 * For a visitor who was signed in already, once an authenticated call has
 * worked: leaves for the kept return address, unless this tab left for the
 * same address less than RETURN_LOOP_WINDOW_MS ago — then the address comes
 * back as `held`, for a link the person can choose to follow.
 */
export function resumeReturnUrl({
  storage = tabStorage(),
  location = window.location,
  now = Date.now(),
  go = goTo,
  terminalOrigin = env().terminalOrigin,
}: LeaveOptions = {}): Resumed {
  const url = pendingReturnUrl(storage, location.origin, terminalOrigin);
  forgetReturnUrl(storage);
  if (!url || isThisDocument(url, location)) return { kind: 'none' };
  const last = lastDeparture(storage);
  if (last && last.url === url && now - last.at >= 0 && now - last.at < RETURN_LOOP_WINDOW_MS) {
    return { kind: 'held', url };
  }
  depart(url, storage, now, go);
  return { kind: 'left', url };
}
