import { describe, expect, it } from 'vitest';
import type { CopyAccount } from '../api';
import {
  accountsToCopyWith,
  accountsToOffer,
  formatPercent,
  lossLimitAmount,
  sizingText,
  sparkline,
  stopReasonText,
} from './copy-trading';

const account = (login: string, kind: 'real' | 'demo', role: CopyAccount['role']): CopyAccount => ({
  login,
  kind,
  kindLabel: kind === 'demo' ? 'Demo' : 'Live',
  equity: 1000,
  currency: 'USD',
  role,
});

describe('copy trading helpers', () => {
  it('formats percentages with a real minus sign', () => {
    expect(formatPercent(3.254, true)).toBe('+3.25%');
    expect(formatPercent(-1.1, true)).toBe('−1.10%');
    expect(formatPercent(0, true)).toBe('0.00%');
    expect(formatPercent(12.4)).toBe('12.40%');
    expect(formatPercent(Number.NaN)).toBe('—');
  });

  it('draws the sparkline from 0 % and marks the last point', () => {
    expect(sparkline([], 100, 40)).toBeNull();
    const g = sparkline([10, -10], 100, 40, 0);
    expect(g?.path).toBe('M0,20 L50,0 L100,40');
    expect(g?.zeroY).toBe(20);
    expect(g?.last).toEqual({ x: 100, y: 40 });
    // Never below zero: the zero line is the floor.
    expect(sparkline([5, 8], 100, 40)?.zeroY).toBe(36);
    // Flat: drawn through the middle.
    expect(sparkline([0, 0], 100, 40)?.path).toBe('M0,20 L50,20 L100,20');
  });

  it('offers only free accounts in the right environment', () => {
    const accounts = [
      account('1', 'demo', ''),
      account('2', 'demo', 'following'),
      account('3', 'real', ''),
      account('4', 'demo', 'provider'),
    ];
    expect(accountsToCopyWith(accounts, { kind: 'demo' }).map((a) => a.login)).toEqual(['1']);
    expect(accountsToCopyWith(accounts, { kind: 'real' }).map((a) => a.login)).toEqual(['3']);
    expect(accountsToOffer(accounts).map((a) => a.login)).toEqual(['1', '3']);
  });

  it('describes links in words', () => {
    expect(sizingText({ mode: 'fixed', multiplier: 0, lots: 0.3 })).toBe('0.3 lots each trade');
    expect(sizingText({ mode: 'fixed', multiplier: 0, lots: 1 })).toBe('1 lot each trade');
    expect(sizingText({ mode: 'proportional', multiplier: 0.5, lots: 0 })).toBe(
      'In proportion, × 0.5',
    );
    expect(stopReasonText('max_loss')).toBe('Loss limit reached');
    expect(stopReasonText('anything')).toBe('Stopped');
    expect(lossLimitAmount(10, 12_345.67)).toBe(1234.57);
  });
});
