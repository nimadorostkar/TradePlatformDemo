import { describe, expect, it } from 'vitest';
import { assistantParts } from './assistant-text';

describe('assistantParts', () => {
  it('links the client-area pages an answer names', () => {
    expect(assistantParts('Go to /payments/withdrawal, then check /wallet.')).toEqual([
      { text: 'Go to ' },
      { text: '/payments/withdrawal', page: 'withdrawal' },
      { text: ', then check ' },
      { text: '/wallet', page: 'wallet' },
      { text: '.' },
    ]);
  });

  it('leaves other paths and addresses as text', () => {
    const text = 'See /admin/users or https://example.com/wallet and a/wallet.';
    expect(assistantParts(text)).toEqual([{ text }]);
  });

  it('links pages next to each other and in brackets', () => {
    expect(assistantParts('(/security) /profile').map((p) => p.page ?? null)).toEqual([
      null,
      'security',
      null,
      'profile',
    ]);
  });
});
