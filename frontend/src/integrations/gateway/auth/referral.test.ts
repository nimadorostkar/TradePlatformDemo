import { beforeEach, describe, expect, it, vi } from 'vitest';
import { REFERRAL_TTL_MS, captureReferral, clearReferral, pendingReferral } from './referral';

const at = (search: string, pathname = '/', hash = '') => ({ search, pathname, hash });

describe('referral capture', () => {
  beforeEach(() => localStorage.clear());

  it('keeps the first code for 30 days and cleans the address', () => {
    const replace = vi.fn();
    captureReferral(at('?ref=abcd1234&x=1', '/register', '#top'), localStorage, 1_000, replace);
    expect(pendingReferral(localStorage, 2_000)).toBe('ABCD1234');
    expect(replace).toHaveBeenCalledWith('/register?x=1#top');

    // A second link does not take over.
    captureReferral(at('?ref=ZZZZ9999'), localStorage, 5_000, vi.fn());
    expect(pendingReferral(localStorage, 6_000)).toBe('ABCD1234');

    // After 30 days it is gone, and a new link counts.
    expect(pendingReferral(localStorage, 1_000 + REFERRAL_TTL_MS)).toBeNull();
    captureReferral(at('?ref=ZZZZ9999'), localStorage, 1_000 + REFERRAL_TTL_MS, vi.fn());
    expect(pendingReferral(localStorage, 2_000 + REFERRAL_TTL_MS)).toBe('ZZZZ9999');

    clearReferral(localStorage);
    expect(pendingReferral(localStorage)).toBeNull();
  });

  it('ignores a malformed code but still cleans the address', () => {
    const replace = vi.fn();
    captureReferral(at('?ref=<script>'), localStorage, 1, replace);
    expect(pendingReferral(localStorage, 2)).toBeNull();
    expect(replace).toHaveBeenCalledWith('/');
  });

  it('does nothing without a ref', () => {
    const replace = vi.fn();
    captureReferral(at('?x=1'), localStorage, 1, replace);
    expect(replace).not.toHaveBeenCalled();
    expect(pendingReferral(localStorage)).toBeNull();
  });

  it('rejects a tampered stored value', () => {
    localStorage.setItem('xfiv.referral', JSON.stringify({ code: 'bad code!', at: Date.now() }));
    expect(pendingReferral(localStorage)).toBeNull();
  });
});
