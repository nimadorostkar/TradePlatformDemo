import { TradingError } from '@/domain/common/errors';
import type { ClientAccount } from '../api';
import { formatMoney } from '../hooks';
import { t } from '../i18n';

export function accountLabel(a: ClientAccount): string {
  return `#${a.login} · ${a.type.platform} ${a.type.title} · ${formatMoney(a.balance, a.currency)}`;
}

/**
 * The error's message in the client's language. Messages written by the
 * client area are in the dictionaries; anything else the server sent stays
 * as it came (English).
 */
export function errorMessage(error: unknown): string {
  return t(TradingError.from(error).message);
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
