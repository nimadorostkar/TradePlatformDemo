/**
 * A random, per-browser identifier sent as X-Device-Id when signing in, so
 * the CRM can tell a returning browser from a new one (new-device alerts and
 * the devices list under Security). It identifies nothing about the person:
 * it is minted here, kept in localStorage, and cleared with the site data.
 * Where storage is unavailable (private modes) it lives for the page only.
 */

const KEY = 'xfiv.device-id';
const VALID = /^[A-Za-z0-9_-]{8,64}$/;

let memo: string | null = null;

function mint(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export function deviceId(): string {
  if (memo) return memo;
  try {
    const stored = window.localStorage.getItem(KEY);
    if (stored && VALID.test(stored)) {
      memo = stored;
      return stored;
    }
    const fresh = mint();
    window.localStorage.setItem(KEY, fresh);
    memo = fresh;
    return fresh;
  } catch {
    memo = mint();
    return memo;
  }
}
