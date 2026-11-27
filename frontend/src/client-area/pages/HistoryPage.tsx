import { PageHeader, Segmented } from '../components/ui';
import { useQueryState } from '../router';
import { FinancialHistory } from './history/FinancialHistory';
import { TradingHistory } from './history/TradingHistory';
import { OrderHistory } from './history/OrderHistory';

const TABS = ['financial', 'trading', 'orders'] as const;
type Tab = (typeof TABS)[number];

const DESCRIPTION: Record<Tab, string> = {
  financial: 'Every deposit, withdrawal and transfer on your profile.',
  trading: "Closed-trade results from the trading server's deal history.",
  orders: 'Filled, cancelled, rejected and expired orders.',
};

/** Financial and trading history in one place, one tab each. */
export default function HistoryPage() {
  const [tab, setTab] = useQueryState<Tab>('tab', TABS, 'financial');
  return (
    <>
      <PageHeader title="History" description={DESCRIPTION[tab]} />
      <div className="mb-5">
        <Segmented
          label="History"
          value={tab}
          onChange={setTab}
          options={[
            { value: 'financial', label: 'Financial' },
            { value: 'trading', label: 'Trading' },
            { value: 'orders', label: 'Orders' },
          ]}
        />
      </div>
      {tab === 'financial' && <FinancialHistory />}
      {tab === 'trading' && <TradingHistory />}
      {tab === 'orders' && <OrderHistory />}
    </>
  );
}
