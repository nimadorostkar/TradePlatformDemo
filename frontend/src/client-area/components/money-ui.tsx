import { ExternalLink } from 'lucide-react';
import { Button, Field, Input } from '@/components/ui/primitives';
import { cn } from '@/components/ui/cn';
import {
  operationFailure,
  operationStage,
  operationTitle,
  type ClientAccount,
  type MoneyOperation,
} from '../api';
import { formatDateTime, formatMoney, formatNumber } from '../hooks';
import { endpointLabel, goToCheckout } from '../money';
import { t } from '../i18n';
import { accountLabel } from './format';
import { StatusPill } from './status';
import { Notice, Row, Select } from './ui';

/**
 * Pieces every money page shares: where the money goes from or to (the
 * wallet or an account), the amount, and an operation's state, which is
 * always one of Pending, Applied or Failed in words and colour, with what is
 * happening now underneath.
 */

export function EndpointSelect({
  id,
  accounts,
  value,
  onChange,
  wallet,
  walletAvailable,
  emptyLabel = 'No accounts',
}: {
  id: string;
  accounts: readonly ClientAccount[];
  value: string;
  onChange: (value: string) => void;
  /** Offer the wallet as one of the choices. */
  wallet?: boolean;
  walletAvailable?: number | null;
  emptyLabel?: string;
}) {
  return (
    <Select id={id} value={value} onChange={(event) => onChange(event.target.value)}>
      {wallet && (
        <option value="wallet">
          {walletAvailable !== null && walletAvailable !== undefined
            ? t('Wallet · {amount} available', { amount: formatMoney(walletAvailable) })
            : t('Wallet')}
        </option>
      )}
      {!wallet && accounts.length === 0 && <option value="">{t(emptyLabel)}</option>}
      {accounts.map((a) => (
        <option key={a.login} value={a.login}>
          {accountLabel(a)}
          {a.kind === 'demo' ? ` (${t('demo')})` : ''}
        </option>
      ))}
    </Select>
  );
}

const QUICK_AMOUNTS = [100, 500, 1000, 5000];

export function AmountField({
  id,
  value,
  onChange,
  currency = 'USD',
  error,
  hint,
  max,
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
  currency?: string;
  error?: string | null;
  hint?: string | null;
  /** Offers a Max button when known. */
  max?: number | null;
}) {
  return (
    <Field
      label={t('Amount ({currency})', { currency })}
      htmlFor={id}
      error={error}
      hint={error ? null : hint}
    >
      <Input
        id={id}
        inputMode="decimal"
        placeholder="0.00"
        value={value}
        onChange={(event) => onChange(event.target.value.replace(/[^0-9.]/g, ''))}
        className="h-11 text-lg"
      />
      <div className="mt-2 flex flex-wrap gap-2">
        {QUICK_AMOUNTS.map((q) => (
          <button
            key={q}
            type="button"
            onClick={() => onChange(String(q))}
            className={cn(
              'rounded border border-[var(--border-default)] px-2.5 py-1 text-xs hover:bg-[var(--surface-raised)]',
              Number(value) === q && 'bg-[var(--surface-raised)] font-medium',
            )}
          >
            {formatNumber(q)}
          </button>
        ))}
        {max !== null && max !== undefined && max > 0 && (
          <button
            type="button"
            onClick={() => onChange(String(Math.floor(max * 100) / 100))}
            className="rounded border border-[var(--border-default)] px-2.5 py-1 text-xs hover:bg-[var(--surface-raised)]"
          >
            {t('Max')}
          </button>
        )}
      </div>
    </Field>
  );
}

export function OperationCard({
  op,
  onCancel,
  cancelling,
  className,
}: {
  op: MoneyOperation;
  onCancel?: () => void;
  cancelling?: boolean;
  className?: string;
}) {
  const failed = op.status === 'failed' || op.status === 'rejected';
  return (
    <div
      className={cn(
        'rounded-lg border border-[var(--border-default)] bg-[var(--background-secondary)] p-4',
        className,
      )}
    >
      <div className="flex flex-wrap items-center gap-2">
        <bdi className="font-medium">{operationTitle(op)}</bdi>
        <StatusPill status={op.status} />
        <span className="ms-auto font-mono text-xs text-text-muted">{op.reference}</span>
      </div>
      <p className="mt-1 text-sm text-text-secondary">{operationStage(op)}</p>
      <div className="mt-3 space-y-1.5">
        <Row label="Amount" value={formatMoney(op.amount, op.currency)} />
        {op.fee > 0 && <Row label="Fee" value={formatMoney(op.fee, op.currency)} />}
        {op.kind !== 'deposit' && <Row label="From" value={endpointLabel(op.source)} />}
        {op.kind !== 'withdrawal' && <Row label="To" value={endpointLabel(op.target)} />}
        {op.card && <Row label="Paid with" value={t(op.card)} />}
        <Row label="Requested" value={formatDateTime(op.createdAt)} />
        {op.status === 'pending' && op.phase === 'review' && op.dueAt && (
          <Row label="Sent automatically after" value={formatDateTime(op.dueAt)} />
        )}
      </div>
      {op.allocations.length > 0 && (
        <div className="mt-3">
          <div className="mb-1 text-xs font-medium text-text-secondary">{t('Where it goes')}</div>
          <div className="space-y-1.5">
            {op.allocations.map((a) => (
              <Row key={a.label} label={a.label} value={formatMoney(a.amount, op.currency)} />
            ))}
          </div>
        </div>
      )}
      {op.wire && <WireInstructions wire={op.wire} amount={op.amount} />}
      {op.failure && (
        <Notice tone={failed ? 'error' : 'info'} className="mt-3">
          {operationFailure(op)}
        </Notice>
      )}
      {(op.checkoutPath || onCancel) && (
        <div className="mt-4 flex flex-wrap gap-2">
          {op.checkoutPath && (
            <Button variant="primary" size="md" onClick={() => goToCheckout(op)}>
              {t('Continue to payment')}
              <ExternalLink className="h-4 w-4" aria-hidden />
            </Button>
          )}
          {onCancel && (
            <Button variant="secondary" size="md" onClick={onCancel} loading={cancelling}>
              {t('Cancel withdrawal')}
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

function WireInstructions({
  wire,
  amount,
}: {
  wire: NonNullable<MoneyOperation['wire']>;
  amount: number;
}) {
  return (
    <div className="mt-3 rounded border border-dashed border-[var(--border-default)] p-3">
      <div className="mb-2 text-xs font-medium text-text-secondary">
        {t('Send {amount} by bank transfer to', { amount: formatMoney(amount) })}
      </div>
      <div className="space-y-1.5">
        <Row label="Beneficiary" value={wire.beneficiary} />
        <Row label="IBAN" value={<span className="font-mono">{wire.iban}</span>} />
        <Row label="BIC" value={<span className="font-mono">{wire.bic}</span>} />
        <Row label="Bank" value={wire.bank} />
        <Row label="Reference" value={<span className="font-mono">{wire.reference}</span>} />
      </div>
      <p className="mt-2 text-xs text-text-muted">
        {t(
          'Quote the reference exactly so the transfer is matched to you. These are test details: do not send real money.',
        )}
      </p>
    </div>
  );
}
