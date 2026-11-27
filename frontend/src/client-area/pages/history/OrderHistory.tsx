import { useQuery } from '@tanstack/react-query';
import { useServices } from '@/app/providers/services';
import { cn } from '@/components/ui/cn';
import type { HistoricalOrder } from '@/domain/common/models';
import { formatDateTime } from '../../hooks';
import { AccountPeriodBar } from '../../components/AccountPeriodBar';
import { rangeFor, useAccountPeriod } from '../../components/use-account-period';
import { DataTable, type Column } from '../../components/DataTable';
import { StatusPill } from '../../components/status';
import { LoadingState } from '../../components/ui';
import { t } from '../../i18n';

const time = (o: HistoricalOrder) => o.updateTime ?? o.setupTime ?? 0;

const COLUMNS: Column<HistoricalOrder>[] = [
  {
    key: 'time',
    header: 'Time',
    cell: (o) => (
      <span className="whitespace-nowrap text-text-secondary">{formatDateTime(time(o))}</span>
    ),
    sortValue: time,
    csv: (o) => new Date(time(o)).toISOString(),
  },
  {
    key: 'order',
    header: 'Order',
    cell: (o) => <span className="tabular-nums">#{o.id}</span>,
    sortValue: (o) => Number(o.id) || 0,
    csv: (o) => o.id,
  },
  {
    key: 'symbol',
    header: 'Symbol',
    cell: (o) => <span className="font-medium">{o.displaySymbol}</span>,
    sortValue: (o) => o.displaySymbol,
    csv: (o) => o.displaySymbol,
  },
  {
    key: 'type',
    header: 'Type',
    cell: (o) => (
      <>
        <span
          className={cn(
            'font-medium capitalize',
            o.side === 'buy' ? 'text-[var(--positive)]' : 'text-[var(--negative)]',
          )}
        >
          {t(o.side)}
        </span>{' '}
        <span className="text-text-secondary">{t(o.kind)}</span>
      </>
    ),
    sortValue: (o) => `${o.side} ${o.kind}`,
    csv: (o) => `${o.side} ${o.kind}`,
  },
  {
    key: 'volume',
    header: 'Volume',
    align: 'end',
    cell: (o) => `${o.filledLots ?? '0'} / ${o.volumeLots ?? '—'}`,
    sortValue: (o) => Number(o.volumeLots ?? 0),
    csv: (o) => o.volumeLots ?? '',
  },
  {
    key: 'filled',
    header: 'Filled',
    cell: (o) => o.filledLots ?? '0',
    csv: (o) => o.filledLots ?? '0',
    hidden: true,
  },
  {
    key: 'price',
    header: 'Price',
    align: 'end',
    cell: (o) => o.price ?? t('market'),
    csv: (o) => o.price ?? 'market',
  },
  {
    key: 'sl',
    header: 'S/L',
    align: 'end',
    cell: (o) => <span className="text-text-secondary">{o.stopLoss ?? '—'}</span>,
    csv: (o) => o.stopLoss ?? '',
  },
  {
    key: 'tp',
    header: 'T/P',
    align: 'end',
    cell: (o) => <span className="text-text-secondary">{o.takeProfit ?? '—'}</span>,
    csv: (o) => o.takeProfit ?? '',
  },
  {
    key: 'status',
    header: 'Status',
    cell: (o) => <StatusPill status={o.status} />,
    sortValue: (o) => o.status,
    csv: (o) => o.status,
  },
];

/** Every order that reached a final state, from the trading server. */
export function OrderHistory() {
  const services = useServices();
  const { accounts, list, login, setLogin, period, setPeriod, suffix } = useAccountPeriod();
  const history = useQuery({
    queryKey: ['pa', 'order-history', login, period],
    enabled: login !== '',
    queryFn: ({ signal }) =>
      services.trading.orderHistory(login, rangeFor(period), suffix, {}, signal),
  });

  return (
    <>
      <AccountPeriodBar
        list={list}
        login={login}
        setLogin={setLogin}
        period={period}
        setPeriod={setPeriod}
      />
      {accounts.isPending && <LoadingState label="Loading accounts…" />}
      {login !== '' && (
        <DataTable
          rows={history.data?.orders}
          columns={COLUMNS}
          rowKey={(o) => o.id}
          searchText={(o) => `${o.id} ${o.displaySymbol} ${o.side} ${o.kind} ${o.status}`}
          isLoading={history.isPending}
          error={history.error}
          onRetry={() => void history.refetch()}
          loadingLabel="Loading orders…"
          errorTitle="Could not load order history"
          emptyText="No orders in this period."
          exportName={`orders-${login}`}
          initialSort={{ key: 'time', direction: 'desc' }}
          caption="Order history"
        />
      )}
    </>
  );
}
