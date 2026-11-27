import { useEffect, useState } from 'react';
import { TradingError } from '@/domain/common/errors';
import { t } from '../i18n';

/** The logic behind the status components (status.tsx). */

export type Tone = 'pending' | 'applied' | 'failed' | 'neutral';

export const STATUS: Record<string, { tone: Tone; label: string }> = {
  pending: { tone: 'pending', label: 'Pending' },
  processing: { tone: 'pending', label: 'Processing' },
  awaiting_approval: { tone: 'pending', label: 'Awaiting approval' },
  approved: { tone: 'pending', label: 'Approved' },
  held: { tone: 'pending', label: 'On hold' },
  applied: { tone: 'applied', label: 'Applied' },
  completed: { tone: 'applied', label: 'Completed' },
  verified: { tone: 'applied', label: 'Verified' },
  filled: { tone: 'applied', label: 'Filled' },
  active: { tone: 'applied', label: 'Active' },
  failed: { tone: 'failed', label: 'Failed' },
  rejected: { tone: 'failed', label: 'Rejected' },
  declined: { tone: 'failed', label: 'Declined' },
  canceled: { tone: 'neutral', label: 'Canceled' },
  cancelled: { tone: 'neutral', label: 'Cancelled' },
  expired: { tone: 'neutral', label: 'Expired' },
  paused: { tone: 'neutral', label: 'Paused' },
  stopped: { tone: 'neutral', label: 'Stopped' },
  closed: { tone: 'neutral', label: 'Closed' },
};

export function statusTone(status: string): Tone {
  return STATUS[status.toLowerCase()]?.tone ?? 'neutral';
}

/** A value shown as •••• plus its last few characters until revealed. */
export function maskValue(value: string, visibleTail = 4): string {
  if (!value) return '';
  if (value.length <= visibleTail) return '•'.repeat(value.length);
  return `${'•'.repeat(Math.min(6, value.length - visibleTail))}${value.slice(-visibleTail)}`;
}

/** Re-renders every `everyMs` so relative times stay true. */
export function useNow(everyMs = 1_000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), everyMs);
    return () => window.clearInterval(id);
  }, [everyMs]);
  return now;
}

export function relativeAge(updatedAt: number, now: number): string {
  const seconds = Math.max(0, Math.round((now - updatedAt) / 1000));
  if (seconds < 5) return t('just now');
  if (seconds < 60) return t('{n}s ago', { n: seconds });
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return t('{n} min ago', { n: minutes });
  return t('{n} h ago', { n: Math.round(minutes / 60) });
}

export function useOnline(): boolean {
  const [online, setOnline] = useState(() =>
    typeof navigator === 'undefined' ? true : navigator.onLine,
  );
  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, []);
  return online;
}

/** Whether an error means the service is down (as opposed to a refused request). */
export function isServiceDown(error: unknown): boolean {
  if (!error) return false;
  const kind = TradingError.from(error).kind;
  return kind === 'network' || kind === 'unavailable' || kind === 'timeout';
}
