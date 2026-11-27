import { TradingError } from '@/domain/common/errors';
import type { ClientAccount } from '../api';
import { formatMoney } from '../hooks';

export function accountLabel(a: ClientAccount): string {
  return `#${a.login} · ${a.type.platform} ${a.type.title} · ${formatMoney(a.balance, a.currency)}`;
}

export function errorMessage(error: unknown): string {
  return TradingError.from(error).message;
}

/**
 * The server's correlation ID for a failed request, or null. Only an ID the
 * server minted (16 hex characters) is a reference support can look up; one
 * generated in the browser is not.
 */
export function errorReference(error: unknown): string | null {
  if (!(error instanceof TradingError)) return null;
  return /^[0-9a-f]{16}$/.test(error.requestId) ? error.requestId : null;
}
