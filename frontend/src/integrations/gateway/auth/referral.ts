/**
 * A partner's referral code from a link like client.xfiv.com/?ref=CODE.
 *
 * The first link a visitor opens counts: the code is kept for 30 days and
 * a later link does not replace it. Registration sends it along, and the
 * CRM ties the new client to that partner for good; the stored code is then
 * dropped. The code is also taken out of the address bar, so it is not
 * bookmarked or shared further by accident.
 */

const KEY = 'xfiv.referral';
export const REFERRAL_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const CODE = /^[A-Za-z0-9]{6,12}$/;

interface Stored {
  code: string;
  at: number;
}

function read(storage: Storage, now: number): Stored | null {
  try {
    const raw = storage.getItem(KEY);
    if (!raw) return null;
    const value = JSON.parse(raw) as Partial<Stored>;
    if (typeof value.code !== 'string' || !CODE.test(value.code) || typeof value.at !== 'number') {
      return null;
    }
    return now - value.at < REFERRAL_TTL_MS ? { code: value.code, at: value.at } : null;
  } catch {
    return null;
  }
}

/** Keeps the ?ref= code of this page's address, unless one is already kept. */
export function captureReferral(
  location: Pick<Location, 'search' | 'pathname' | 'hash'> = window.location,
  storage: Storage = window.localStorage,
  now = Date.now(),
  replace: (url: string) => void = (url) =>
    window.history.replaceState(window.history.state, '', url),
): void {
  const params = new URLSearchParams(location.search);
  const ref = params.get('ref');
  if (ref === null) return;
  const code = ref.trim().toUpperCase();
  try {
    if (CODE.test(code) && !read(storage, now)) {
      storage.setItem(KEY, JSON.stringify({ code, at: now }));
    }
  } catch {
    // Storage blocked: the referral is lost, nothing else is.
  }
  params.delete('ref');
  const search = params.toString();
  replace(`${location.pathname}${search ? `?${search}` : ''}${location.hash}`);
}

/** The code to send with a registration, if one is kept and still valid. */
export function pendingReferral(
  storage: Storage = window.localStorage,
  now = Date.now(),
): string | null {
  return read(storage, now)?.code ?? null;
}

export function clearReferral(storage: Storage = window.localStorage): void {
  try {
    storage.removeItem(KEY);
  } catch {
    // Nothing to do.
  }
}
