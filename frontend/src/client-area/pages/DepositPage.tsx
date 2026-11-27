import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { useMutation } from '@tanstack/react-query';
import { Button, Field } from '@/components/ui/primitives';
import { cn } from '@/components/ui/cn';
import type { MoneyOperation } from '../api';
import {
  formatMoney,
  useAccounts,
  useClientAreaApi,
  useInvalidateMoney,
  useOperation,
  usePaymentMethods,
  useVerification,
} from '../hooks';
import { ROUTES, navigate, useLinkClick, useSearchParam } from '../router';
import { amountProblem, goToCheckout, newIdempotencyKey } from '../money';
import { AmountField, EndpointSelect, OperationCard } from '../components/money-ui';
import { Card, ErrorNotice, Notice, PageHeader, Row, SectionTitle } from '../components/ui';
import { t } from '../i18n';

/**
 * Deposit: into the wallet or straight into a trading account. A card
 * payment happens on the payment provider's page (test mode in this build)
 * and the client comes back here with ?op= to see how it went; a wire shows
 * where to send the money. A demo account is topped up at once.
 */
export default function DepositPage() {
  const api = useClientAreaApi();
  const accounts = useAccounts();
  const methods = usePaymentMethods();
  const verification = useVerification();
  const invalidate = useInvalidateMoney();
  const preselected = useSearchParam('account');
  const returned = Number(useSearchParam('op')) || null;

  const [target, setTarget] = useState(preselected ?? 'wallet');
  const [method, setMethod] = useState('card');
  const [amount, setAmount] = useState('');
  const [result, setResult] = useState<MoneyOperation | null>(null);
  // One key per intended deposit: a retry of the same submission reuses it.
  const key = useRef(newIdempotencyKey());

  const all = useMemo(() => accounts.data ?? [], [accounts.data]);
  const account = all.find((a) => a.login === target) ?? null;
  const demo = account?.kind === 'demo';
  const chosen = methods.data?.deposit.find((m) => m.id === method) ?? null;
  const room = methods.data?.depositRemaining ?? null;

  useEffect(() => {
    if (accounts.data && target !== 'wallet' && !all.some((a) => a.login === target)) {
      setTarget('wallet');
    }
  }, [accounts.data, all, target]);

  const deposit = useMutation({
    mutationFn: (input: { amount: number; method: string; target: string }) =>
      api.createDeposit({ ...input, returnPath: ROUTES.deposit }, key.current),
    onSuccess: async (op) => {
      key.current = newIdempotencyKey();
      if (op.checkoutPath) {
        goToCheckout(op);
        return;
      }
      setResult(op);
      setAmount('');
      await invalidate();
    },
  });

  const max = demo ? null : Math.min(chosen?.max ?? Infinity, room ?? Infinity);
  const amountError = amountProblem(amount, {
    min: demo ? null : chosen?.min,
    max: Number.isFinite(max) ? max : null,
    maxLabel:
      room !== null && max === room ? t('What your verification level allows') : t('The maximum'),
  });
  const blocked = !demo && room === 0;
  const canSubmit = amount !== '' && !amountError && !deposit.isPending && !blocked;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!canSubmit) return;
    setResult(null);
    deposit.mutate({
      amount: Math.round(Number(amount) * 100) / 100,
      method: demo ? 'demo' : method,
      target,
    });
  };

  const v = verification.data?.verification;
  const goVerify = useLinkClick(ROUTES.verification);
  const [beforeLink, afterLink = ''] = t(
    'Your verification level allows no more deposits for now. {link} to raise the limit. Demo accounts can be topped up at any time.',
  ).split('{link}');

  return (
    <>
      <PageHeader
        title="Deposit"
        description="Add money to your wallet or straight to a trading account."
      />
      {returned !== null && <Returned id={returned} />}
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <Card as="form" className="p-5" onSubmit={submit}>
          <div className="space-y-5">
            <Field label={t('To')} htmlFor="deposit-target">
              <EndpointSelect
                id="deposit-target"
                accounts={all}
                value={target}
                onChange={(value) => {
                  setTarget(value);
                  setResult(null);
                }}
                wallet
              />
            </Field>
            {demo ? (
              <Notice tone="info">
                {t(
                  'Demo accounts hold virtual money: the top-up is added at once and no payment is taken.',
                )}
              </Notice>
            ) : (
              <fieldset>
                <legend className="mb-1.5 text-sm font-medium">{t('Payment method')}</legend>
                <div className="grid gap-3 sm:grid-cols-2">
                  {(methods.data?.deposit ?? []).map((m) => (
                    <label
                      key={m.id}
                      className={cn(
                        'cursor-pointer rounded-lg border p-3 text-sm transition-colors',
                        method === m.id
                          ? 'border-[var(--brand-primary)] bg-[var(--surface-raised)]'
                          : 'border-[var(--border-default)] hover:bg-[var(--surface-raised)]',
                      )}
                    >
                      <input
                        type="radio"
                        name="deposit-method"
                        value={m.id}
                        checked={method === m.id}
                        onChange={() => setMethod(m.id)}
                        className="sr-only"
                      />
                      <span className="flex items-center gap-2 font-medium">
                        {t(m.name)}
                        {m.testMode && (
                          <span className="rounded bg-[rgba(var(--warning-rgb),0.14)] px-1.5 text-2xs font-semibold uppercase text-[var(--warning)]">
                            {t('Test')}
                          </span>
                        )}
                      </span>
                      <span className="mt-0.5 block text-xs text-text-secondary">
                        {t(m.description)}
                      </span>
                      <span className="mt-1.5 block text-xs text-text-muted">
                        {t(m.timing)} ·{' '}
                        <bdi>
                          {formatMoney(m.min)}–{formatMoney(m.max)}
                        </bdi>
                        {m.feeFixed > 0 || m.feePercent > 0 ? '' : ` · ${t('no fee')}`}
                      </span>
                    </label>
                  ))}
                </div>
              </fieldset>
            )}
            {blocked ? (
              <Notice tone="info">
                {beforeLink}
                <a href={ROUTES.verification} onClick={goVerify} className="font-medium underline">
                  {t('Complete the next step')}
                </a>
                {afterLink}
              </Notice>
            ) : (
              <AmountField
                id="deposit-amount"
                value={amount}
                onChange={setAmount}
                error={amountError}
                hint={
                  !demo && room !== null
                    ? t('Your verification level allows {amount} more.', {
                        amount: formatMoney(room),
                      })
                    : null
                }
              />
            )}
            {deposit.isError && <ErrorNotice error={deposit.error} />}
            {result && <OperationCard op={result} />}
            <Button
              type="submit"
              variant="primary"
              size="lg"
              disabled={!canSubmit}
              loading={deposit.isPending}
            >
              {demo
                ? t('Top up')
                : method === 'card'
                  ? t('Continue to payment')
                  : t('Get transfer details')}
            </Button>
          </div>
        </Card>
        <div className="space-y-4">
          <Card className="p-5">
            <SectionTitle>Deposit limit</SectionTitle>
            <div className="space-y-2">
              <Row
                label="Verification level"
                value={
                  v
                    ? t('{done}/{total} steps', { done: v.stepsComplete, total: v.stepsTotal })
                    : '—'
                }
              />
              <Row
                label="Limit"
                value={
                  v ? (v.depositLimit === null ? t('Unlimited') : formatMoney(v.depositLimit)) : '—'
                }
              />
              <Row label="Deposited so far" value={v ? formatMoney(v.depositedTotal) : '—'} />
              <Row
                label="Remaining"
                value={room === null ? (methods.data ? t('Unlimited') : '—') : formatMoney(room)}
              />
            </div>
            {v && !v.verified && (
              <a
                href={ROUTES.verification}
                onClick={goVerify}
                className="mt-4 inline-block text-sm font-medium text-[var(--brand-text)] hover:underline"
              >
                {t('Raise your limit →')}
              </a>
            )}
          </Card>
          <Card className="p-5">
            <SectionTitle>Test mode</SectionTitle>
            <p className="text-sm text-text-secondary">
              {t(
                'Payments here go through a test payment page: no card is charged and no real money moves. Approve or decline the payment there to see both outcomes.',
              )}
            </p>
          </Card>
        </div>
      </div>
    </>
  );
}

/** The client is back from the payment page: how did it go? */
function Returned({ id }: { id: number }) {
  const op = useOperation(id);
  const invalidate = useInvalidateMoney();
  const status = op.data?.status;
  useEffect(() => {
    if (status && status !== 'pending') void invalidate();
    // Only when the outcome arrives.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status]);
  if (op.isError) return <ErrorNotice error={op.error} className="mb-5" />;
  if (!op.data) return null;
  return (
    <div className="mb-6">
      <OperationCard op={op.data} />
      <button
        type="button"
        className="mt-2 text-sm text-text-secondary hover:underline"
        onClick={() => navigate(ROUTES.deposit, { replace: true })}
      >
        {t('Dismiss')}
      </button>
    </div>
  );
}
