import type { CrmAuthSession } from '@/integrations/gateway/auth/crm-session';

/**
 * One sign-out for the client area and XFIV Trade.
 *
 * Loading the client area's /sign-out address (XFIV Trade sends people there
 * from its own sign-out) ends the session wherever it lives, signed in on
 * this page or not:
 *
 *   1. restore the session from the gateway's cookie if the page holds none
 *      (a fresh page load never does), so there is a CRM token to end;
 *   2. end the CRM session (POST /client-api/logout with its bearer) and
 *      clear the gateway's cookies (POST /api/Authentication/logout), which
 *      include the Domain=xfiv.com one XFIV Trade signs in with.
 *
 * The caller then clears the page's own state and shows the sign-in screen
 * with "You have signed out." (see app/App.tsx).
 */

type Ender = Pick<CrmAuthSession, 'getTokens' | 'restore' | 'endSession'>;

let flight: Promise<void> | null = null;

/**
 * Runs the sequence once per page load, however many times it is asked
 * (React runs a mount effect twice in development).
 */
export function signOutEverywhere(auth: Ender): Promise<void> {
  flight ??= (async () => {
    if (!auth.getTokens()) {
      try {
        await auth.restore();
      } catch {
        // restore() does not throw; nothing to end if it did.
      }
    }
    await auth.endSession();
  })();
  return flight;
}

/** Test-only: forget the sequence already run. */
export function __resetSignOutForTests(): void {
  flight = null;
}

/**
 * "You have signed out." stays on the sign-in screen for the rest of the
 * tab's visit (a reload of the sign-in screen still says so) until the next
 * sign-in.
 */
export const SIGNED_OUT_KEY = 'xfiv.signed-out';

function tabStorage(): Storage | null {
  try {
    return typeof window === 'undefined' ? null : window.sessionStorage;
  } catch {
    return null;
  }
}

export function markSignedOut(storage: Storage | null = tabStorage()): void {
  try {
    storage?.setItem(SIGNED_OUT_KEY, '1');
  } catch {
    // The notice is a courtesy.
  }
}

export function wasSignedOut(storage: Storage | null = tabStorage()): boolean {
  try {
    return storage?.getItem(SIGNED_OUT_KEY) === '1';
  } catch {
    return false;
  }
}

export function forgetSignedOut(storage: Storage | null = tabStorage()): void {
  try {
    storage?.removeItem(SIGNED_OUT_KEY);
  } catch {
    // Nothing to forget.
  }
}
