import { intlLocale, t } from '../i18n';
import type { CopyAccount, CopyLink, CopyStrategy } from '../api';

/** "+3.25%", "−1.10%", "0.00%"; unsigned when the sign is implied ("12.40%"). */
export function formatPercent(value: number, signed = false): string {
  if (!Number.isFinite(value)) return '—';
  const text = new Intl.NumberFormat(intlLocale(), {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Math.abs(value));
  const sign = value < 0 ? '−' : signed && value > 0 ? '+' : '';
  return `${sign}${text}%`;
}

export interface SparkGeometry {
  /** The line through every point, starting from 0 % at the strategy's start. */
  path: string;
  /** Where 0 % sits, when the line crosses or touches it. */
  zeroY: number | null;
  /** The latest point, where the accent dot goes. */
  last: { x: number; y: number };
}

/**
 * The geometry of a return sparkline in a width × height box. The series
 * starts at 0 % (the strategy's first day) so the first trade shows as a
 * move. Null when there is nothing to draw.
 */
export function sparkline(
  values: readonly number[],
  width: number,
  height: number,
  pad = 4,
): SparkGeometry | null {
  if (values.length === 0) return null;
  const series = [0, ...values];
  const min = Math.min(...series);
  const max = Math.max(...series);
  const span = max - min;
  const x = (i: number) => (i / (series.length - 1)) * width;
  const y = (v: number) =>
    span === 0 ? height / 2 : pad + (1 - (v - min) / span) * (height - 2 * pad);
  const r = (n: number) => Math.round(n * 100) / 100;
  const path = series.map((v, i) => `${i === 0 ? 'M' : 'L'}${r(x(i))},${r(y(v))}`).join(' ');
  const lastIndex = series.length - 1;
  return {
    path,
    zeroY: min <= 0 && max >= 0 ? r(y(0)) : null,
    last: { x: r(x(lastIndex)), y: r(y(series[lastIndex] ?? 0)) },
  };
}

/** Accounts that may copy a strategy: same environment, not offering or copying already. */
export function accountsToCopyWith(
  accounts: readonly CopyAccount[],
  strategy: Pick<CopyStrategy, 'kind'>,
): CopyAccount[] {
  return accounts.filter((a) => a.kind === strategy.kind && a.role === '');
}

/** Accounts that may be offered as a strategy: not offering or copying already. */
export function accountsToOffer(accounts: readonly CopyAccount[]): CopyAccount[] {
  return accounts.filter((a) => a.role === '');
}

/** How a link sizes its trades, in the current language. */
export function sizingText(link: Pick<CopyLink, 'mode' | 'multiplier' | 'lots'>): string {
  if (link.mode === 'fixed') {
    return link.lots === 1
      ? t('{lots} lot each trade', { lots: link.lots })
      : t('{lots} lots each trade', { lots: link.lots });
  }
  return t('In proportion, × {multiplier}', { multiplier: link.multiplier });
}

/** Why a link stopped, in the current language. */
export function stopReasonText(reason: string): string {
  switch (reason) {
    case 'client':
      return t('You stopped it');
    case 'max_loss':
      return t('Loss limit reached');
    case 'strategy_closed':
      return t('The provider ended the strategy');
    default:
      return t('Stopped');
  }
}

/** The loss limit in money, from a percentage of the starting equity. */
export function lossLimitAmount(percent: number, equity: number): number {
  return Math.round(equity * percent) / 100;
}
