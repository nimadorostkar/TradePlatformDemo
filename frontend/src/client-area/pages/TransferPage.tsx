import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { useMutation } from '@tanstack/react-query';
import { ArrowRight } from 'lucide-react';
import { Button, Field } from '@/components/ui/primitives';
import type { MoneyOperation } from '../api';
import {
  formatMoney,
  useAccounts,
  useClientAreaApi,
  useInvalidateMoney,
  useOperation,
  useWallet,
} from '../hooks';
import { useSearchParam } from '../router';
import { amountProblem, latestOperation, newIdempotencyKey } from '../money';
import { AmountField, EndpointSelect, OperationCard } from '../components/money-ui';
import { Card, ErrorNotice, Notice, PageHeader, SectionTitle } from '../components/ui';
import { t } from '../i18n';

/**
 * Transfer between the wallet and the client's own accounts. Each one is
 * a two-step operation on the server (held, moved on the trading server,
 * settled), so it either happens once or not at all.
 */
export default function TransferPage() {
  const api = useClientAreaApi();
  const accounts = useAccounts();
  const wallet = useWallet();
  const invalidate = useInvalidateMoney();
  const preselected = useSearchParam('account');
  const [from, setFrom] = useState(preselected ?? 'wallet');
  const [to, setTo] = useState('');
  const [amount, setAmount] = useState('');
  const [result, setResult] = useState<MoneyOperation | null>(null);
  const followed = useOperation(result?.id ?? null).data;
  const shown = latestOperation(result, followed);
  const key = useRef(newIdempotencyKey());

  const all = useMemo(() => accounts.data ?? [], [accounts.data]);
  const source = all.find((a) => a.login === from) ?? null;
  const sourceDemo = source?.kind === 'demo';
  // Real money stays with real accounts and the wallet; demo with demo.
  const targets = useMemo(
    () =>
      all.filter((a) => a.login !== from && (sourceDemo ? a.kind === 'demo' : a.kind === 'real')),
    [all, from, sourceDemo],
  );
  const walletAsTarget = from !== 'wallet' && !sourceDemo;

  useEffect(() => {
    if (accounts.data && from !== 'wallet' && !source) setFrom('wallet');
  }, [accounts.data, from, source]);
  useEffect(() => {
    const valid = (to === 'wallet' && walletAsTarget) || targets.some((a) => a.login === to);
    if (!valid) setTo(walletAsTarget ? 'wallet' : (targets[0]?.login ?? ''));
  }, [targets, to, walletAsTarget]);

  const transfer = useMutation({
    mutationFn: (input: { source: string; target: string; amount: number }) =>
      api.createTransfer(input, key.current),
    onSuccess: async (op) => {
      key.current = newIdempotencyKey();
      setResult(op);
      setAmount('');
      await invalidate();
    },
    onError: () => {
      key.current = newIdempotencyKey();
    },
  });

  const available =
    from === 'wallet' ? (wallet.data?.available ?? null) : (source?.marginFree ?? null);
  const amountError = amountProblem(amount, {
    max: available,
    maxLabel:
      from === 'wallet'
        ? t('Available in your wallet')
        : t('Free margin on #{login}', { login: from }),
  });
  const canSubmit = !!to && amount !== '' && !amountError && !transfer.isPending;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!canSubmit) return;
    setResult(null);
    transfer.mutate({ source: from, target: to, amount: Math.round(Number(amount) * 100) / 100 });
  };

  return (
    <>
      <PageHeader
        title="Transfer"
        description="Move money between your wallet and your own trading accounts. No fee."
      />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <Card as="form" className="p-5" onSubmit={submit}>
          {all.length === 0 && accounts.data ? (
            <Notice tone="info">{t('Open a trading account to transfer money to it.')}</Notice>
          ) : (
            <div className="space-y-5">
              <div className="grid items-end gap-3 sm:grid-cols-[1fr_auto_1fr]">
                <Field label={t('From')} htmlFor="transfer-from">
                  <EndpointSelect
                    id="transfer-from"
                    accounts={all}
                    value={from}
                    onChange={(value) => {
                      setFrom(value);
                      setResult(null);
                    }}
                    wallet
                    walletAvailable={wallet.data?.available ?? null}
                  />
                </Field>
                <ArrowRight
                  className="mx-auto mb-2 hidden h-5 w-5 text-text-muted rtl:-scale-x-100 sm:block"
                  aria-hidden
                />
                <Field label={t('To')} htmlFor="transfer-to">
                  <EndpointSelect
                    id="transfer-to"
                    accounts={targets}
                    value={to}
                    onChange={setTo}
                    wallet={walletAsTarget}
                    emptyLabel={sourceDemo ? t('No other demo account') : t('No live account')}
                  />
                </Field>
              </div>
              <AmountField
                id="transfer-amount"
                value={amount}
                onChange={setAmount}
                error={amountError}
                max={available}
                hint={
                  available === null
                    ? null
                    : from === 'wallet'
                      ? t('Available: {amount}', { amount: formatMoney(available) })
                      : t('Free margin: {amount}', { amount: formatMoney(available) })
                }
              />
              {transfer.isError && <ErrorNotice error={transfer.error} />}
              {shown && <OperationCard op={shown} />}
              <Button
                type="submit"
                variant="primary"
                size="lg"
                disabled={!canSubmit}
                loading={transfer.isPending}
              >
                {t('Transfer')}
              </Button>
            </div>
          )}
        </Card>
        <Card className="h-fit p-5">
          <SectionTitle>Rules</SectionTitle>
          <ul className="list-disc space-y-1.5 ps-4 text-sm text-text-secondary">
            <li>
              {t(
                'Real money moves between your wallet and live accounts; demo money between demo accounts.',
              )}
            </li>
            <li>{t('Only free margin can leave a trading account.')}</li>
            <li>
              {t(
                'A transfer happens once or not at all: if the trading server refuses, nothing moves.',
              )}
            </li>
          </ul>
        </Card>
      </div>
    </>
  );
}
