import { useMemo, useState } from 'react';
import { ArrowDownToLine, ArrowLeftRight, ArrowUpFromLine } from 'lucide-react';
import { cn } from '@/components/ui/cn';
import type { ClientTransaction } from '../../api';
import { formatDateTime, formatMoney, useTransactions } from '../../hooks';
import { Segmented } from '../../components/ui';
import { DataTable, type Column } from '../../components/DataTable';
import { StatusPill } from '../../components/status';

type Filter = 'all' | 'deposit' | 'withdrawal' | 'transfer';

const LABEL: Record<ClientTransaction['kind'], string> = {
  deposit: 'Deposit',
  withdrawal: 'Withdrawal',
  transfer_in: 'Transfer in',
  transfer_out: 'Transfer out',
};

const outgoing = (t: ClientTransaction) => t.kind === 'withdrawal' || t.kind === 'transfer_out';
const signed = (t: ClientTransaction) => (outgoing(t) ? -t.amount : t.amount);

const COLUMNS: Column<ClientTransaction>[] = [
  {
    key: 'date',
    header: 'Date',
    cell: (t) => (
      <span className="whitespace-nowrap text-text-secondary">{formatDateTime(t.createdAt)}</span>
    ),
    sortValue: (t) => Date.parse(t.createdAt) || 0,
    csv: (t) => t.createdAt,
  },
  {
    key: 'type',
    header: 'Type',
    cell: (t) => {
      const Icon =
        t.kind === 'deposit'
          ? ArrowDownToLine
          : t.kind === 'withdrawal'
            ? ArrowUpFromLine
            : ArrowLeftRight;
      return (
        <span className="inline-flex items-center gap-2">
          <Icon className="h-4 w-4 text-text-muted" aria-hidden />
          {LABEL[t.kind]}
        </span>
      );
    },
    sortValue: (t) => LABEL[t.kind],
    csv: (t) => LABEL[t.kind],
  },
  {
    key: 'account',
    header: 'Account',
    cell: (t) => (
      <span className="tabular-nums">
        #{t.login}
        {t.kind.startsWith('transfer') && t.counterpart !== '0' && (
          <span className="text-text-muted">
            {' '}
            {t.kind === 'transfer_out' ? '→' : '←'} #{t.counterpart}
          </span>
        )}
      </span>
    ),
    sortValue: (t) => t.login,
    csv: (t) => t.login,
  },
  {
    key: 'method',
    header: 'Method',
    cell: (t) => <span className="text-text-secondary">{t.method}</span>,
    sortValue: (t) => t.method,
    csv: (t) => t.method,
  },
  {
    key: 'amount',
    header: 'Amount',
    align: 'end',
    cell: (t) => (
      <span
        className={cn(
          'font-medium',
          outgoing(t) ? 'text-[var(--negative)]' : 'text-[var(--positive)]',
        )}
      >
        {outgoing(t) ? '−' : '+'}
        {formatMoney(t.amount, t.currency)}
      </span>
    ),
    sortValue: signed,
    csv: (t) => signed(t).toFixed(2),
  },
  {
    key: 'currency',
    header: 'Currency',
    cell: (t) => t.currency,
    csv: (t) => t.currency,
    hidden: true,
  },
  {
    key: 'status',
    header: 'Status',
    cell: (t) => <StatusPill status={t.status} />,
    sortValue: (t) => t.status,
    csv: (t) => t.status,
  },
];

/** Every deposit, withdrawal and transfer on the profile, newest first. */
export function FinancialHistory() {
  const transactions = useTransactions();
  const [filter, setFilter] = useState<Filter>('all');
  const rows = useMemo(
    () =>
      transactions.data?.filter((t) =>
        filter === 'all'
          ? true
          : filter === 'transfer'
            ? t.kind.startsWith('transfer')
            : t.kind === filter,
      ),
    [transactions.data, filter],
  );
  return (
    <DataTable
      rows={rows}
      columns={COLUMNS}
      rowKey={(t) => String(t.id)}
      searchText={(t) =>
        `${LABEL[t.kind]} ${t.login} ${t.counterpart} ${t.method} ${t.comment} ${t.status}`
      }
      isLoading={transactions.isPending}
      error={transactions.error}
      onRetry={() => void transactions.refetch()}
      loadingLabel="Loading transactions…"
      errorTitle="Could not load transactions"
      emptyText="No transactions yet."
      exportName="transactions"
      caption="Financial history"
      toolbar={
        <Segmented
          label="Type"
          value={filter}
          onChange={setFilter}
          options={[
            { value: 'all', label: 'All' },
            { value: 'deposit', label: 'Deposits' },
            { value: 'withdrawal', label: 'Withdrawals' },
            { value: 'transfer', label: 'Transfers' },
          ]}
        />
      }
    />
  );
}
