import { useMemo, useState } from 'react';
import { ArrowDownToLine, ArrowLeftRight, ArrowUpFromLine, Gift, HandCoins } from 'lucide-react';
import { cn } from '@/components/ui/cn';
import { formatDateTime, formatMoney, useOperations, useTransactions } from '../../hooks';
import { financialRows, type FinancialRow } from '../../money';
import { Segmented } from '../../components/ui';
import { DataTable, type Column } from '../../components/DataTable';
import { StatusPill } from '../../components/status';
import { rowDetail, rowStage, rowTitle } from '../../api';

type Filter = 'all' | 'deposit' | 'withdrawal' | 'transfer' | 'rewards';

const ICON = {
  deposit: ArrowDownToLine,
  withdrawal: ArrowUpFromLine,
  transfer: ArrowLeftRight,
  rebate: HandCoins,
  bonus: Gift,
};

const matches = (r: FinancialRow, filter: Filter) =>
  filter === 'all' ||
  (filter === 'rewards' ? r.kind === 'rebate' || r.kind === 'bonus' : r.kind === filter);

const sign = (r: FinancialRow) => (r.direction === 'out' ? -1 : r.direction === 'in' ? 1 : 0);

const COLUMNS: Column<FinancialRow>[] = [
  {
    key: 'date',
    header: 'Date',
    cell: (r) => (
      <span className="whitespace-nowrap text-text-secondary">{formatDateTime(r.date)}</span>
    ),
    sortValue: (r) => Date.parse(r.date) || 0,
    csv: (r) => r.date,
  },
  {
    key: 'operation',
    header: 'Operation',
    cell: (r) => {
      const Icon = ICON[r.kind];
      return (
        <span className="inline-flex items-start gap-2">
          <Icon className="mt-0.5 h-4 w-4 shrink-0 text-text-muted" aria-hidden />
          <span>
            <bdi>{rowTitle(r)}</bdi>
            {r.detail && (
              <span dir="auto" className="block text-xs text-text-muted">
                {rowDetail(r)}
              </span>
            )}
          </span>
        </span>
      );
    },
    sortValue: (r) => rowTitle(r),
    csv: (r) => r.title,
  },
  {
    key: 'reference',
    header: 'Reference',
    cell: (r) => <span className="font-mono text-xs text-text-secondary">{r.reference}</span>,
    sortValue: (r) => r.reference,
    csv: (r) => r.reference,
  },
  {
    key: 'amount',
    header: 'Amount',
    align: 'end',
    cell: (r) => (
      <span
        dir="ltr"
        className={cn(
          'font-medium tabular-nums',
          r.direction === 'out' && 'text-[var(--negative)]',
          r.direction === 'in' && 'text-[var(--positive)]',
        )}
      >
        {r.direction === 'out' ? '−' : r.direction === 'in' ? '+' : ''}
        {formatMoney(r.amount, r.currency)}
      </span>
    ),
    sortValue: (r) => sign(r) * r.amount,
    csv: (r) => (sign(r) * r.amount || r.amount).toFixed(2),
  },
  {
    key: 'status',
    header: 'Status',
    cell: (r) => (
      <span className="inline-flex flex-col items-start gap-0.5">
        <StatusPill status={r.status} />
        {r.status === 'pending' && r.stage && (
          <span className="text-2xs text-text-muted">{rowStage(r)}</span>
        )}
      </span>
    ),
    sortValue: (r) => r.status,
    csv: (r) => r.status,
  },
  {
    key: 'detail',
    header: 'Detail',
    cell: (r) => rowDetail(r),
    csv: (r) => r.detail,
    hidden: true,
  },
];

/** Every deposit, withdrawal and transfer on the profile, newest first. */
export function FinancialHistory() {
  const operations = useOperations();
  const transactions = useTransactions();
  const [filter, setFilter] = useState<Filter>('all');
  const all = useMemo(
    () => financialRows(operations.data, transactions.data),
    [operations.data, transactions.data],
  );
  const rows = useMemo(() => all?.filter((r) => matches(r, filter)), [all, filter]);
  return (
    <DataTable
      rows={rows}
      columns={COLUMNS}
      rowKey={(r) => r.id}
      searchText={(r) =>
        `${rowTitle(r)} ${r.title} ${r.reference} ${rowDetail(r)} ${r.status} ${rowStage(r)}`
      }
      isLoading={operations.isPending || transactions.isPending}
      error={operations.error ?? transactions.error}
      onRetry={() => {
        void operations.refetch();
        void transactions.refetch();
      }}
      loadingLabel="Loading your history…"
      errorTitle="Could not load your history"
      emptyText="No deposits, withdrawals or transfers yet."
      exportName="financial-history"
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
            { value: 'rewards', label: 'Rebates and bonuses' },
          ]}
        />
      }
    />
  );
}
