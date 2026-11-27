import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Button, Field } from '@/components/ui/primitives';
import type { MoneyOperation } from '../api';
import {
  formatDateTime,
  formatMoney,
  paKeys,
  useAccounts,
  useClientAreaApi,
  useInvalidateMoney,
  useOperation,
  usePaymentMethods,
  useSecurity,
  useVerification,
  useWallet,
} from '../hooks';
import { ROUTES, useLinkClick, useSearchParam } from '../router';
import { amountProblem, latestOperation, newIdempotencyKey } from '../money';
import { AmountField, EndpointSelect, OperationCard } from '../components/money-ui';
import { Card, ErrorNotice, Notice, PageHeader, Row, SectionTitle } from '../components/ui';
import { t } from '../i18n';

/**
 * Where part of a withdrawal goes, as the server labels it: a card ("Card",
 * the test card) or a bank account ("HSBC •••• 1234", or "Bank account
 * •••• 1234" when it has no name). The server's own words are translated;
 * a bank's name and the masked number stay as they are.
 */
function allocationLabel(label: string) {
  const unnamedBank = /^Bank account( •••• \S+)$/.exec(label);
  return unnamedBank ? t('Bank account') + unnamedBank[1] : t(label);
}

/** The preview's message when no verified bank account can take the rest. */
const BANK_NEEDED =
  '{amount} USD of this withdrawal goes to a bank account, and there is no verified bank account in your name yet. Add one under Wallet.';

/** The preview's message in the current language when it is the one we know. */
function previewMessage(message: string) {
  const tail = BANK_NEEDED.replace('{amount}', '');
  return message.endsWith(tail)
    ? t(BANK_NEEDED, { amount: message.slice(0, -tail.length) })
    : message;
}

/**
 * Withdrawal: from the wallet or a live account. The money goes back where
 * it came from (card deposits to the card, the rest to the client's own
 * verified bank account); the preview shows the split before anything is
 * asked for. The money is held from the request until it is sent.
 */
export default function WithdrawalPage() {
  const api = useClientAreaApi();
  const accounts = useAccounts();
  const wallet = useWallet();
  const methods = usePaymentMethods();
  const verification = useVerification();
  const security = useSecurity();
  const invalidate = useInvalidateMoney();
  const preselected = useSearchParam('account');

  const [source, setSource] = useState(preselected ?? 'wallet');
  const [amount, setAmount] = useState('');
  const [result, setResult] = useState<MoneyOperation | null>(null);
  // The result follows the operation as it is reviewed and sent.
  const followed = useOperation(result?.id ?? null).data;
  const shown = latestOperation(result, followed);
  const key = useRef(newIdempotencyKey());

  const live = useMemo(
    () => (accounts.data ?? []).filter((a) => a.kind === 'real'),
    [accounts.data],
  );
  const account = live.find((a) => a.login === source) ?? null;
  useEffect(() => {
    if (accounts.data && source !== 'wallet' && !account) setSource('wallet');
  }, [accounts.data, account, source]);

  const limits = methods.data?.withdrawal[0];
  const available =
    source === 'wallet' ? (wallet.data?.available ?? null) : (account?.marginFree ?? null);
  const max = Math.min(limits?.max ?? Infinity, available ?? Infinity);
  const amountError = amountProblem(amount, {
    min: limits?.min,
    max: Number.isFinite(max) ? max : null,
    maxLabel: source === 'wallet' ? t('Available in your wallet') : t('Free margin'),
  });

  // The preview follows the typing, a moment behind it.
  const [settled, setSettled] = useState('');
  useEffect(() => {
    const id = window.setTimeout(() => setSettled(amountError ? '' : amount), 350);
    return () => window.clearTimeout(id);
  }, [amount, amountError]);
  const preview = useQuery({
    queryKey: [...paKeys.wallet, 'preview', source, settled],
    queryFn: ({ signal }) => api.previewWithdrawal({ amount: Number(settled), source }, signal),
    enabled: settled !== '' && Number(settled) > 0,
    retry: false,
  });

  const withdraw = useMutation({
    mutationFn: (input: { amount: number; source: string }) =>
      api.createWithdrawal(input, key.current),
    onSuccess: async (op) => {
      key.current = newIdempotencyKey();
      setResult(op);
      setAmount('');
      await invalidate();
    },
    onError: (error) => {
      // A refusal is final for this attempt; a cancelled confirmation can be
      // tried again as the same request.
      if ((error as { kind?: string }).kind !== 'canceled') key.current = newIdempotencyKey();
    },
  });
  const cancel = useMutation({
    mutationFn: (id: number) => api.cancelWithdrawal(id),
    onSuccess: async (op) => {
      setResult(op);
      await invalidate();
    },
  });

  const v = verification.data?.verification;
  const heldUntil = security.data?.withdrawalsHeldUntil ?? null;
  const goVerify = useLinkClick(ROUTES.verification);
  const goSecurity = useLinkClick(ROUTES.security);
  const goWallet = useLinkClick(ROUTES.wallet + '#bank-accounts');
  const needsBank = preview.data?.needsBankAccount ?? false;
  const canSubmit =
    amount !== '' && !amountError && !needsBank && !withdraw.isPending && !heldUntil;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!canSubmit) return;
    setResult(null);
    withdraw.mutate({ amount: Math.round(Number(amount) * 100) / 100, source });
  };

  const [beforeLink, afterLink = ''] = heldUntil
    ? t(
        'Withdrawals are paused until {date} after a recent change to how you sign in, how we contact you or where we pay you. If that was not you, {link}.',
        { date: formatDateTime(heldUntil) },
      ).split('{link}')
    : [];
  const blocked = heldUntil ? (
    <span>
      {beforeLink}
      <a href={ROUTES.security} onClick={goSecurity} className="font-medium underline">
        {t('secure your account')}
      </a>
      {afterLink}
    </span>
  ) : v && !v.withdrawalsEnabled ? (
    <span>
      {t('Withdrawals unlock after the first verification step.')}{' '}
      <a href={ROUTES.verification} onClick={goVerify} className="font-medium underline">
        {t('Complete your profile')}
      </a>
      .
    </span>
  ) : null;

  return (
    <>
      <PageHeader
        title="Withdrawal"
        description="Take money out of your wallet or a live account. It goes back the way it came in."
      />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <Card as="form" className="p-5" onSubmit={submit}>
          {blocked ? (
            <Notice tone="info">{blocked}</Notice>
          ) : (
            <div className="space-y-5">
              <Field label={t('From')} htmlFor="withdraw-source">
                <EndpointSelect
                  id="withdraw-source"
                  accounts={live}
                  value={source}
                  onChange={(value) => {
                    setSource(value);
                    setResult(null);
                  }}
                  wallet
                  walletAvailable={wallet.data?.available ?? null}
                />
              </Field>
              <AmountField
                id="withdraw-amount"
                value={amount}
                onChange={setAmount}
                error={amountError}
                max={Number.isFinite(max) ? max : null}
                hint={
                  available === null
                    ? null
                    : source === 'wallet'
                      ? t('Available: {amount}', { amount: formatMoney(available) })
                      : t('Free margin: {amount}', { amount: formatMoney(available) })
                }
              />
              {preview.data && settled === amount && (
                <div className="rounded-lg border border-[var(--border-default)] p-3">
                  <div className="mb-2 text-xs font-medium text-text-secondary">
                    {t('Where it goes')}
                  </div>
                  <div className="space-y-1.5">
                    {preview.data.allocations.map((a) => (
                      <Row
                        key={a.label}
                        label={allocationLabel(a.label)}
                        value={formatMoney(a.amount)}
                      />
                    ))}
                    {needsBank && (
                      <Row label="Your bank account" value={formatMoney(preview.data.bankAmount)} />
                    )}
                  </div>
                  {needsBank && (
                    <Notice tone="info" className="mt-3">
                      {previewMessage(preview.data.message ?? '')}{' '}
                      <a
                        href={ROUTES.wallet + '#bank-accounts'}
                        onClick={goWallet}
                        className="font-medium underline"
                      >
                        {t('Add a bank account')}
                      </a>
                    </Notice>
                  )}
                </div>
              )}
              {preview.isError && <ErrorNotice error={preview.error} />}
              {withdraw.isError && <ErrorNotice error={withdraw.error} />}
              {shown && (
                <OperationCard
                  op={shown}
                  onCancel={
                    shown.status === 'pending' && shown.phase === 'review'
                      ? () => cancel.mutate(shown.id)
                      : undefined
                  }
                  cancelling={cancel.isPending}
                />
              )}
              {cancel.isError && <ErrorNotice error={cancel.error} />}
              <Button
                type="submit"
                variant="primary"
                size="lg"
                disabled={!canSubmit}
                loading={withdraw.isPending}
              >
                {t('Withdraw')}
              </Button>
            </div>
          )}
        </Card>
        <Card className="h-fit p-5">
          <SectionTitle>How withdrawals work</SectionTitle>
          <ul className="list-disc space-y-1.5 ps-4 text-sm text-text-secondary">
            <li>{t('Each withdrawal asks you to confirm it is you.')}</li>
            <li>
              {t(
                'Card deposits are paid back to the card in proportion to how you paid in; the rest goes to a verified bank account in your name.',
              )}
            </li>
            <li>
              {t('The amount is held as soon as you ask.')}{' '}
              {methods.data && methods.data.withdrawalReviewSeconds > 0
                ? t('It is reviewed and sent within about {n} minute(s) here.', {
                    n: Math.max(1, Math.round(methods.data.withdrawalReviewSeconds / 60)),
                  })
                : t('Our team reviews it before it is sent.')}{' '}
              {t('Until then you can cancel it.')}
            </li>
            <li>
              {t('If a withdrawal is cancelled or rejected, the money returns to your wallet.')}
            </li>
            <li>{t('Demo accounts hold virtual money and cannot be withdrawn from.')}</li>
          </ul>
        </Card>
      </div>
    </>
  );
}
