import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ArrowDownToLine, ArrowLeftRight, ArrowUpFromLine, Landmark, Trash2 } from 'lucide-react';
import { Button, Field, Input } from '@/components/ui/primitives';
import { cn } from '@/components/ui/cn';
import { serverText, type BankAccount, type WalletEntry } from '../api';
import {
  formatDateTime,
  formatMoney,
  paKeys,
  useBankAccounts,
  useClientAreaApi,
  useInvalidateMoney,
  useInvalidateSecurity,
  useMe,
  useOperations,
  useWallet,
} from '../hooks';
import { ROUTES, useLinkClick } from '../router';
import { OperationCard } from '../components/money-ui';
import { DataTable, type Column } from '../components/DataTable';
import { StatusPill } from '../components/status';
import { errorMessage, errorReference } from '../components/format';
import {
  Card,
  ErrorNotice,
  ErrorState,
  LoadingState,
  Notice,
  PageHeader,
  SectionTitle,
  Stat,
} from '../components/ui';
import { t } from '../i18n';

/**
 * The wallet: the client's money outside the trading accounts. What is
 * available, what is held while an operation is on its way, the operations
 * still in progress, the bank accounts withdrawals are paid to, and every
 * line of the ledger behind the balance.
 */
export default function WalletPage() {
  const wallet = useWallet();
  return (
    <>
      <PageHeader
        title="Wallet"
        description="Money held for you outside your trading accounts. Deposit into it, withdraw from it, or move it to an account."
      />
      <Actions />
      {wallet.isPending && <LoadingState label="Loading your wallet…" />}
      {wallet.isError && (
        <ErrorState
          title="Could not load your wallet"
          description={errorMessage(wallet.error)}
          reference={errorReference(wallet.error)}
          onRetry={() => void wallet.refetch()}
        />
      )}
      {wallet.data && (
        <div
          className={cn(
            'mb-6 grid gap-4 sm:grid-cols-3',
            wallet.data.bonus > 0 && 'sm:grid-cols-2 lg:grid-cols-4',
          )}
        >
          <Card className="p-5">
            <Stat
              label="Available"
              value={formatMoney(wallet.data.available, wallet.data.currency)}
              hint="Ready to withdraw or transfer"
            />
          </Card>
          <Card className="p-5">
            <Stat
              label="Held"
              value={formatMoney(wallet.data.held, wallet.data.currency)}
              tone={wallet.data.held > 0 ? undefined : 'muted'}
              hint="Set aside for operations on their way"
            />
          </Card>
          <Card className="p-5">
            <Stat
              label="Total"
              value={formatMoney(wallet.data.total, wallet.data.currency)}
              hint="Available and held together"
            />
          </Card>
          {wallet.data.bonus > 0 && (
            <Card className="p-5">
              <Stat
                label="Bonus"
                value={formatMoney(wallet.data.bonus, wallet.data.currency)}
                hint="From promotions; kept apart from your own money"
              />
            </Card>
          )}
        </div>
      )}
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="min-w-0 space-y-6">
          <InProgress />
          <Ledger entries={wallet.data?.entries} loading={wallet.isPending} />
        </div>
        <BankAccounts />
      </div>
    </>
  );
}

function Actions() {
  return (
    <div className="mb-6 flex flex-wrap gap-3">
      <ActionLink to={ROUTES.deposit} icon={<ArrowDownToLine className="h-4 w-4" />} primary>
        {t('Deposit')}
      </ActionLink>
      <ActionLink to={ROUTES.withdrawal} icon={<ArrowUpFromLine className="h-4 w-4" />}>
        {t('Withdraw')}
      </ActionLink>
      <ActionLink to={ROUTES.transfer} icon={<ArrowLeftRight className="h-4 w-4" />}>
        {t('Transfer')}
      </ActionLink>
    </div>
  );
}

function ActionLink({
  to,
  icon,
  primary,
  children,
}: {
  to: string;
  icon: ReactNode;
  primary?: boolean;
  children: ReactNode;
}) {
  const onClick = useLinkClick(to);
  return (
    <a
      href={to}
      onClick={onClick}
      className={cn(
        'inline-flex items-center gap-2 rounded-lg border px-4 py-2 text-sm font-medium',
        primary
          ? 'border-transparent bg-[var(--brand-primary)] text-[var(--brand-primary-contrast)] hover:brightness-110'
          : 'border-[var(--border-default)] bg-[var(--background-secondary)] hover:bg-[var(--surface-raised)]',
      )}
    >
      {icon}
      {children}
    </a>
  );
}

function InProgress() {
  const api = useClientAreaApi();
  const operations = useOperations();
  const invalidate = useInvalidateMoney();
  const cancel = useMutation({
    mutationFn: (id: number) => api.cancelWithdrawal(id),
    onSuccess: () => invalidate(),
  });
  const pending = (operations.data ?? []).filter((op) => op.status === 'pending');
  if (pending.length === 0) return null;
  return (
    <Card className="p-5">
      <SectionTitle>In progress</SectionTitle>
      <div className="space-y-3">
        {pending.map((op) => (
          <OperationCard
            key={op.id}
            op={op}
            onCancel={
              op.kind === 'withdrawal' && op.phase === 'review'
                ? () => cancel.mutate(op.id)
                : undefined
            }
            cancelling={cancel.isPending && cancel.variables === op.id}
          />
        ))}
      </div>
      {cancel.isError && <ErrorNotice error={cancel.error} className="mt-3" />}
    </Card>
  );
}

const ACCOUNT_TEXT: Record<WalletEntry['account'], string> = {
  wallet: 'Available',
  hold: 'Held',
  bonus: 'Bonus',
};

/** A ledger entry's description in the client's language. */
const entryText = (e: WalletEntry) =>
  serverText(e.description ?? '', e.descriptionTemplate, e.vars);

const LEDGER_COLUMNS: Column<WalletEntry>[] = [
  {
    key: 'date',
    header: 'Date',
    cell: (e) => (
      <span className="whitespace-nowrap text-text-secondary">{formatDateTime(e.createdAt)}</span>
    ),
    sortValue: (e) => Date.parse(e.createdAt) || 0,
    csv: (e) => e.createdAt,
  },
  {
    key: 'description',
    header: 'Description',
    cell: (e) => (e.description ? <bdi>{entryText(e)}</bdi> : e.reference),
    sortValue: (e) => entryText(e),
    csv: (e) => e.description ?? '',
  },
  {
    key: 'reference',
    header: 'Reference',
    cell: (e) => <span className="font-mono text-xs text-text-secondary">{e.reference}</span>,
    sortValue: (e) => e.opId,
    csv: (e) => e.reference,
  },
  {
    key: 'balance',
    header: 'Balance',
    cell: (e) => <span className="text-text-secondary">{t(ACCOUNT_TEXT[e.account])}</span>,
    sortValue: (e) => e.account,
    csv: (e) => ACCOUNT_TEXT[e.account],
  },
  {
    key: 'amount',
    header: 'Amount',
    align: 'end',
    cell: (e) => (
      <span
        dir="ltr"
        className={cn(
          'font-medium tabular-nums',
          e.amount < 0 ? 'text-[var(--negative)]' : 'text-[var(--positive)]',
        )}
      >
        {e.amount < 0 ? '−' : '+'}
        {formatMoney(Math.abs(e.amount), e.currency)}
      </span>
    ),
    sortValue: (e) => e.amount,
    csv: (e) => e.amount.toFixed(2),
  },
];

function Ledger({ entries, loading }: { entries: WalletEntry[] | undefined; loading: boolean }) {
  return (
    <Card className="p-5">
      <SectionTitle>Wallet ledger</SectionTitle>
      <p className="-mt-2 mb-3 text-sm text-text-secondary">
        {t(
          'Every movement behind your balance. A held amount shows twice: when it is set aside, and when it is released or sent.',
        )}
      </p>
      <DataTable
        rows={entries}
        columns={LEDGER_COLUMNS}
        rowKey={(e) => String(e.id)}
        searchText={(e) => `${entryText(e)} ${e.description ?? ''} ${e.reference}`}
        isLoading={loading}
        loadingLabel="Loading the ledger…"
        emptyText="Nothing has moved through your wallet yet."
        exportName="wallet-ledger"
        caption="Wallet ledger"
        pageSize={10}
      />
    </Card>
  );
}

// ── Bank accounts ───────────────────────────────────────────────────────────

function BankAccounts() {
  const banks = useBankAccounts();
  const me = useMe();
  const [adding, setAdding] = useState(false);

  // Arriving from the withdrawal page's "Add a bank account" link.
  useEffect(() => {
    if (window.location.hash === '#bank-accounts') {
      document.getElementById('bank-accounts')?.scrollIntoView({ block: 'start' });
      setAdding(true);
    }
  }, []);

  return (
    <Card className="h-fit p-5">
      <div id="bank-accounts" className="scroll-mt-4" />
      <SectionTitle>Bank accounts</SectionTitle>
      <p className="-mt-2 mb-3 text-sm text-text-secondary">
        {t(
          'Withdrawals that do not go back to a card are paid to a verified bank account in your own name.',
        )}
      </p>
      {banks.isPending && <LoadingState label="Loading…" />}
      {banks.isError && <ErrorNotice error={banks.error} />}
      {banks.data && banks.data.length === 0 && !adding && (
        <p className="mb-3 text-sm text-text-muted">{t('No bank account yet.')}</p>
      )}
      {banks.data && banks.data.length > 0 && (
        <ul className="mb-3 divide-y divide-[var(--border-default)]">
          {banks.data.map((b) => (
            <BankRow key={b.id} bank={b} />
          ))}
        </ul>
      )}
      {adding ? (
        <AddBankForm holder={me.data?.name ?? ''} onDone={() => setAdding(false)} />
      ) : (
        <Button variant="secondary" size="md" onClick={() => setAdding(true)}>
          <Landmark className="h-4 w-4" aria-hidden />
          {t('Add a bank account')}
        </Button>
      )}
    </Card>
  );
}

function BankRow({ bank }: { bank: BankAccount }) {
  const api = useClientAreaApi();
  const queryClient = useQueryClient();
  const [confirming, setConfirming] = useState(false);
  const remove = useMutation({
    mutationFn: () => api.removeBankAccount(bank.id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: paKeys.bankAccounts }),
  });
  return (
    <li className="py-3 text-sm">
      <div className="flex items-center gap-2">
        <span className="flex-1 font-medium">{bank.label}</span>
        <StatusPill status={bank.status} />
      </div>
      <div className="text-xs text-text-muted">{bank.holder}</div>
      {bank.reason && (
        <p dir="auto" className="mt-1 text-xs text-text-secondary">
          {t(bank.reason)}
        </p>
      )}
      {confirming ? (
        <div className="mt-2 flex items-center gap-2">
          <span className="text-xs">{t('Remove this bank account?')}</span>
          <Button
            variant="danger"
            size="sm"
            loading={remove.isPending}
            onClick={() => remove.mutate()}
          >
            {t('Remove')}
          </Button>
          <Button variant="ghost" size="sm" onClick={() => setConfirming(false)}>
            {t('Keep')}
          </Button>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setConfirming(true)}
          className="mt-1 inline-flex items-center gap-1 text-xs text-text-secondary hover:text-[var(--negative)]"
          aria-label={t('Remove {name}', { name: bank.label })}
        >
          <Trash2 className="h-3.5 w-3.5" aria-hidden />
          {t('Remove')}
        </button>
      )}
      {remove.isError && <ErrorNotice error={remove.error} className="mt-2" />}
    </li>
  );
}

function AddBankForm({ holder: defaultHolder, onDone }: { holder: string; onDone: () => void }) {
  const api = useClientAreaApi();
  const queryClient = useQueryClient();
  const invalidateSecurity = useInvalidateSecurity();
  const [holder, setHolder] = useState(defaultHolder);
  const [iban, setIban] = useState('');
  const [bankName, setBankName] = useState('');
  const [heldUntil, setHeldUntil] = useState<string | null>(null);
  useEffect(() => {
    if (!holder && defaultHolder) setHolder(defaultHolder);
  }, [defaultHolder, holder]);
  const add = useMutation({
    mutationFn: () => api.addBankAccount({ holder, iban, bankName }),
    onSuccess: async (added) => {
      setHeldUntil(added.withdrawalsHeldUntil);
      setIban('');
      setBankName('');
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: paKeys.bankAccounts }),
        invalidateSecurity(),
      ]);
    },
  });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!holder.trim() || !iban.trim()) return;
    add.mutate();
  };
  return (
    <form
      onSubmit={submit}
      className="space-y-3 rounded-lg border border-[var(--border-default)] p-3"
    >
      <Field
        label={t('Account holder')}
        htmlFor="bank-holder"
        hint={t('As on your bank statement: it must be your own name.')}
      >
        <Input
          id="bank-holder"
          value={holder}
          onChange={(e) => setHolder(e.target.value)}
          maxLength={80}
          required
          className="h-9 text-sm"
        />
      </Field>
      <Field
        label="IBAN"
        htmlFor="bank-iban"
        hint={t('For a test, {iban} is a valid example.', {
          iban: 'GB82 WEST 1234 5698 7654 32',
        })}
      >
        <Input
          id="bank-iban"
          value={iban}
          onChange={(e) => setIban(e.target.value.toUpperCase())}
          autoComplete="off"
          spellCheck={false}
          required
          className="h-9 font-mono text-sm"
        />
      </Field>
      <Field label={t('Bank name (optional)')} htmlFor="bank-name">
        <Input
          id="bank-name"
          value={bankName}
          onChange={(e) => setBankName(e.target.value)}
          maxLength={80}
          className="h-9 text-sm"
        />
      </Field>
      <p className="text-xs text-text-muted">
        {t(
          'You will be asked to confirm it is you. As a precaution, withdrawals pause for a while after a bank account is added.',
        )}
      </p>
      {add.isError && <ErrorNotice error={add.error} />}
      {add.isSuccess && (
        <Notice tone="success">
          {heldUntil
            ? t('Bank account added. Withdrawals are paused until {date}.', {
                date: formatDateTime(heldUntil),
              })
            : t('Bank account added.')}
        </Notice>
      )}
      <div className="flex gap-2">
        <Button type="submit" variant="primary" size="md" loading={add.isPending}>
          {t('Add bank account')}
        </Button>
        <Button type="button" variant="ghost" size="md" onClick={onDone}>
          {add.isSuccess ? t('Done') : t('Cancel')}
        </Button>
      </div>
    </form>
  );
}
