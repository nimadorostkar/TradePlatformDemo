import { describe, expect, it } from 'vitest';
import { TradingError } from '@/domain/common/errors';
import { isServiceDown, maskValue, relativeAge, statusTone } from './status-utils';

describe('status helpers', () => {
  it('maps operation states to Pending / Applied / Failed', () => {
    expect(statusTone('pending')).toBe('pending');
    expect(statusTone('Completed')).toBe('applied');
    expect(statusTone('rejected')).toBe('failed');
    expect(statusTone('something-new')).toBe('neutral');
  });

  it('masks all but the tail', () => {
    expect(maskValue('DE89370400440532013000', 4)).toBe('••••••3000');
    expect(maskValue('123', 4)).toBe('•••');
    expect(maskValue('', 4)).toBe('');
  });

  it('says how old figures are', () => {
    expect(relativeAge(1_000, 3_000)).toBe('just now');
    expect(relativeAge(0, 42_000)).toBe('42s ago');
    expect(relativeAge(0, 5 * 60_000)).toBe('5 min ago');
  });

  it('tells a service outage from a refused request', () => {
    expect(isServiceDown(new TradingError({ kind: 'unavailable', message: 'down' }))).toBe(true);
    expect(isServiceDown(new TradingError({ kind: 'network', message: 'offline' }))).toBe(true);
    expect(isServiceDown(new TradingError({ kind: 'validation', message: 'no' }))).toBe(false);
    expect(isServiceDown(null)).toBe(false);
  });
});
