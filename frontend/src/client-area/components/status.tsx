import { useState } from 'react';
import { Eye, EyeOff, RefreshCw, WifiOff } from 'lucide-react';
import { cn } from '@/components/ui/cn';
import {
  STATUS,
  isServiceDown,
  maskValue,
  relativeAge,
  useNow,
  useOnline,
  type Tone,
} from './status-utils';
import { t } from '../i18n';

/**
 * Small status pieces the blueprint asks every page to use (p55): explicit
 * Pending / Applied / Failed for asynchronous operations, sensitive values
 * masked by default, how fresh the figures are, and a banner when the
 * services behind the page are degraded.
 */

const TONE_CLASS: Record<Tone, string> = {
  pending: 'bg-[rgba(var(--warning-rgb),0.14)] text-[var(--warning)]',
  applied: 'bg-[rgba(var(--positive-rgb),0.12)] text-[var(--positive)]',
  failed: 'bg-[rgba(var(--negative-rgb),0.12)] text-[var(--negative)]',
  neutral: 'bg-[var(--surface-raised)] text-text-secondary',
};

/** The state of an operation, in words and colour — never a guess. */
export function StatusPill({ status, label }: { status: string; label?: string }) {
  const known = STATUS[status.toLowerCase()];
  const tone = known?.tone ?? 'neutral';
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-1 text-2xs font-semibold',
        TONE_CLASS[tone],
      )}
    >
      {tone === 'pending' && (
        <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-current" aria-hidden />
      )}
      {t(label ?? known?.label ?? status.replace(/_/g, ' '))}
    </span>
  );
}

export function Masked({
  value,
  visibleTail = 4,
  label,
  className,
}: {
  value: string;
  visibleTail?: number;
  /** What the value is, for the reveal button's accessible name. */
  label: string;
  className?: string;
}) {
  const [shown, setShown] = useState(false);
  if (!value) return <span className={className}>—</span>;
  return (
    <span className={cn('inline-flex items-center gap-1.5', className)}>
      <span className="tabular-nums">{shown ? value : maskValue(value, visibleTail)}</span>
      <button
        type="button"
        aria-pressed={shown}
        aria-label={
          shown ? t('Hide {what}', { what: t(label) }) : t('Show {what}', { what: t(label) })
        }
        onClick={() => setShown((s) => !s)}
        className="rounded p-0.5 text-text-muted hover:text-text-primary"
      >
        {shown ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
      </button>
    </span>
  );
}

/**
 * How old the figures on screen are. Turns into a warning once they are
 * older than `staleAfterMs`, so nobody acts on a balance that stopped moving.
 */
export function FreshnessBadge({
  updatedAt,
  staleAfterMs = 30_000,
  fetching = false,
  onRefresh,
}: {
  updatedAt: number;
  staleAfterMs?: number;
  fetching?: boolean;
  onRefresh?: () => void;
}) {
  const now = useNow();
  if (!updatedAt) return null;
  const stale = now - updatedAt > staleAfterMs;
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 text-xs',
        stale ? 'text-[var(--warning)]' : 'text-text-muted',
      )}
      role="status"
    >
      <span
        className={cn(
          'h-1.5 w-1.5 rounded-full',
          stale ? 'bg-[var(--warning)]' : 'bg-[var(--positive)]',
        )}
        aria-hidden
      />
      {t(stale ? 'May be out of date · {age}' : 'Updated {age}', {
        age: relativeAge(updatedAt, now),
      })}
      {onRefresh && (
        <button
          type="button"
          onClick={onRefresh}
          aria-label={t('Refresh')}
          className="rounded p-0.5 hover:text-text-primary"
        >
          <RefreshCw className={cn('h-3 w-3', fetching && 'animate-spin')} aria-hidden />
        </button>
      )}
    </span>
  );
}

/**
 * Degraded mode, said plainly across the top of the page: offline, or the
 * account service not answering. What still works is named, and nothing
 * pretends the figures are live.
 */
export function StatusBanner({ serviceError }: { serviceError?: unknown }) {
  const online = useOnline();
  const down = isServiceDown(serviceError);
  if (online && !down) return null;
  return (
    <div
      role="status"
      className="flex items-center gap-3 border-b border-[rgba(var(--negative-rgb),0.35)] bg-[var(--negative-wash)] px-4 py-2.5 text-sm sm:px-6 lg:px-10"
    >
      <WifiOff className="h-4 w-4 shrink-0 text-[var(--negative)]" aria-hidden />
      <p>
        {t(
          online
            ? 'The account service is not answering right now. Figures may be out of date, and deposits, withdrawals and transfers will wait until it is back. Your open positions are not affected.'
            : 'You are offline. Figures may be out of date until the connection is back.',
        )}
      </p>
    </div>
  );
}
