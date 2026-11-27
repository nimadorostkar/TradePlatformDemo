import type { ReactNode } from 'react';
import {
  ArrowDownToLine,
  ArrowLeftRight,
  ArrowUpFromLine,
  CheckCircle2,
  Circle,
  Clock,
  ExternalLink,
  Plus,
} from 'lucide-react';
import { cn } from '@/components/ui/cn';
import { useBrand } from '@/app/providers/brand-provider';
import { rowStage, rowTitle, type ClientAccount, type VerificationStep } from '../api';
import {
  formatDateTime,
  formatMoney,
  useAccounts,
  useMe,
  useOperations,
  useTransactions,
  useVerification,
  useWallet,
} from '../hooks';
import { financialRows, ltr } from '../money';
import { ROUTES, terminalUrl, useLinkClick } from '../router';
import {
  Card,
  ErrorState,
  KindBadge,
  LoadingState,
  PageHeader,
  SectionTitle,
  Stat,
} from '../components/ui';
import { errorMessage, errorReference } from '../components/format';
import { FreshnessBadge, StatusPill } from '../components/status';
import { t } from '../i18n';

/**
 * The first page after sign-in: what the client has (balances across live
 * accounts, open exposure), what needs doing (verification), what happened
 * last, and one click to each common action.
 */
export default function DashboardPage() {
  const me = useMe();
  const accounts = useAccounts();
  const firstName = (me.data?.name ?? '').trim().split(/\s+/)[0] ?? '';

  return (
    <>
      <PageHeader
        title={firstName ? t('Welcome back, {name}', { name: firstName }) : 'Welcome back'}
        description="Your accounts and balances at a glance."
        actions={
          <FreshnessBadge
            updatedAt={accounts.dataUpdatedAt}
            fetching={accounts.isFetching}
            onRefresh={() => void accounts.refetch()}
          />
        }
      />
      <QuickActions />
      {accounts.isPending && <LoadingState label="Loading your accounts…" />}
      {accounts.isError && (
        <ErrorState
          title="Could not load your accounts"
          description={errorMessage(accounts.error)}
          reference={errorReference(accounts.error)}
          onRetry={() => void accounts.refetch()}
        />
      )}
      {accounts.data && <Summary accounts={accounts.data} />}
      <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="space-y-6">
          {accounts.data && <AccountsPreview accounts={accounts.data} />}
          <RecentActivity />
        </div>
        <VerificationProgress />
      </div>
    </>
  );
}

function QuickActions() {
  return (
    <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
      <Action to={ROUTES.deposit} icon={<ArrowDownToLine className="h-5 w-5" />} primary>
        {t('Deposit')}
      </Action>
      <Action to={ROUTES.withdrawal} icon={<ArrowUpFromLine className="h-5 w-5" />}>
        {t('Withdraw')}
      </Action>
      <Action to={ROUTES.transfer} icon={<ArrowLeftRight className="h-5 w-5" />}>
        {t('Transfer')}
      </Action>
      <Action to={ROUTES.accounts} search="?open=1" icon={<Plus className="h-5 w-5" />}>
        {t('Open account')}
      </Action>
    </div>
  );
}

function Action({
  to,
  search = '',
  icon,
  primary,
  children,
}: {
  to: string;
  search?: string;
  icon: ReactNode;
  primary?: boolean;
  children: ReactNode;
}) {
  const onClick = useLinkClick(to + search);
  return (
    <a
      href={to + search}
      onClick={onClick}
      className={cn(
        'flex items-center justify-center gap-2 rounded-lg border px-4 py-3 text-sm font-medium transition-colors',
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

function Summary({ accounts }: { accounts: readonly ClientAccount[] }) {
  const wallet = useWallet();
  const real = accounts.filter((a) => a.kind === 'real');
  const demo = accounts.filter((a) => a.kind === 'demo');
  const sum = (list: readonly ClientAccount[], pick: (a: ClientAccount) => number) =>
    list.reduce((total, a) => total + (Number.isFinite(pick(a)) ? pick(a) : 0), 0);
  const balance = sum(real, (a) => a.balance);
  const equity = sum(real, (a) => a.equity);
  const floating = equity - balance;
  const positions = sum(accounts, (a) => a.openPositions);
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      <Card className="p-5">
        <Stat
          label="Live funds"
          value={formatMoney(balance + (wallet.data?.total ?? 0))}
          hint={t(
            real.length === 1
              ? 'Wallet {amount} · {n} live account'
              : 'Wallet {amount} · {n} live accounts',
            { amount: formatMoney(wallet.data?.total ?? 0), n: real.length },
          )}
        />
      </Card>
      <Card className="p-5">
        <Stat
          label="Live equity"
          value={formatMoney(equity)}
          tone={floating > 0 ? 'positive' : floating < 0 ? 'negative' : undefined}
          hint={t('Floating {amount}', {
            amount: ltr(`${floating >= 0 ? '+' : '−'}${formatMoney(Math.abs(floating))}`),
          })}
        />
      </Card>
      <Card className="p-5">
        <Stat
          label="Open positions"
          value={String(positions)}
          hint={t('{n} pending orders', { n: sum(accounts, (a) => a.pendingOrders) })}
        />
      </Card>
      <Card className="p-5">
        <Stat
          label="Demo balance"
          value={formatMoney(sum(demo, (a) => a.balance))}
          tone="muted"
          hint={t(demo.length === 1 ? '{n} demo account' : '{n} demo accounts', {
            n: demo.length,
          })}
        />
      </Card>
    </div>
  );
}

function AccountsPreview({ accounts }: { accounts: readonly ClientAccount[] }) {
  const brand = useBrand();
  const toAccounts = useLinkClick(ROUTES.accounts);
  const shown = [...accounts]
    .sort((a, b) => (a.kind === b.kind ? b.equity - a.equity : a.kind === 'real' ? -1 : 1))
    .slice(0, 4);
  return (
    <Card className="p-5">
      <div className="mb-3 flex items-center justify-between">
        <SectionTitle>Accounts</SectionTitle>
        <a
          href={ROUTES.accounts}
          onClick={toAccounts}
          className="text-sm text-[var(--brand-text)] hover:underline"
        >
          {t('All accounts')}
        </a>
      </div>
      {shown.length === 0 ? (
        <p className="text-sm text-text-secondary">
          {t('You have no trading accounts yet. Open one to start trading.')}
        </p>
      ) : (
        <ul className="divide-y divide-[var(--border-default)]">
          {shown.map((a) => {
            const level = a.margin > 0 ? (a.equity / a.margin) * 100 : null;
            return (
              <li key={a.login} className="flex flex-wrap items-center gap-x-6 gap-y-2 py-3">
                <div className="min-w-40 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="font-medium tabular-nums">#{a.login}</span>
                    <KindBadge kind={a.kind} />
                  </div>
                  <div className="text-xs text-text-muted">
                    {a.type.platform} {a.type.title} · 1:{a.leverage}
                  </div>
                </div>
                <Figure label="Balance" value={formatMoney(a.balance, a.currency)} />
                <Figure label="Equity" value={formatMoney(a.equity, a.currency)} />
                <Figure label="Free margin" value={formatMoney(a.marginFree, a.currency)} />
                <Figure
                  label="Margin level"
                  value={level === null ? '—' : `${level.toFixed(0)}%`}
                />
                <a
                  href={terminalUrl(a.login)}
                  className="inline-flex items-center gap-1 rounded border border-[var(--border-default)] px-3 py-1.5 text-sm hover:bg-[var(--surface-raised)]"
                  aria-label={t('Trade account {login} in {product}', {
                    login: a.login,
                    product: `${brand.brokerName} Trade`,
                  })}
                >
                  {t('Trade')}
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden />
                </a>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}

function Figure({ label, value }: { label: string; value: string }) {
  return (
    <div className="text-end">
      <div className="text-2xs text-text-muted">{t(label)}</div>
      <div className="text-sm font-medium tabular-nums">{value}</div>
    </div>
  );
}

function RecentActivity() {
  const operations = useOperations();
  const transactions = useTransactions();
  const toHistory = useLinkClick(ROUTES.history);
  const recent = (financialRows(operations.data, transactions.data) ?? []).slice(0, 5);
  const loading = operations.isPending && transactions.isPending;
  const error = operations.error ?? transactions.error;
  return (
    <Card className="p-5">
      <div className="mb-3 flex items-center justify-between">
        <SectionTitle>Recent activity</SectionTitle>
        <a
          href={ROUTES.history}
          onClick={toHistory}
          className="text-sm text-[var(--brand-text)] hover:underline"
        >
          {t('Full history')}
        </a>
      </div>
      {loading && <LoadingState label="Loading…" />}
      {error && <p className="text-sm text-text-secondary">{errorMessage(error)}</p>}
      {!loading && !error && recent.length === 0 && (
        <p className="text-sm text-text-secondary">
          {t('No deposits, withdrawals or transfers yet.')}
        </p>
      )}
      {recent.length > 0 && (
        <ul className="divide-y divide-[var(--border-default)]">
          {recent.map((r) => (
            <li key={r.id} className="flex items-center gap-3 py-2.5 text-sm">
              <span className="flex-1">
                <bdi className="font-medium">{rowTitle(r)}</bdi>
                <span className="block text-xs text-text-muted">
                  {formatDateTime(r.date)}
                  {r.status === 'pending' && r.stage ? ` · ${rowStage(r)}` : ''}
                </span>
              </span>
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
              <StatusPill status={r.status} />
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function VerificationProgress() {
  const verification = useVerification();
  const toVerification = useLinkClick(ROUTES.verification);
  const data = verification.data?.verification;
  return (
    <Card className="h-fit p-5">
      <SectionTitle>Verification</SectionTitle>
      {verification.isPending && <LoadingState label="Loading…" />}
      {data && (
        <>
          <div className="mb-1 flex items-baseline justify-between text-sm">
            <span className="text-text-secondary">
              {data.fullyVerified
                ? t('Fully verified')
                : t('Level {level} of 3', { level: data.level })}
            </span>
            <span className="tabular-nums text-text-muted">
              {data.stepsComplete}/{data.stepsTotal}
            </span>
          </div>
          <div
            className="mb-4 h-2 overflow-hidden rounded-full bg-[var(--surface-raised)]"
            role="progressbar"
            aria-label={t('Verification progress')}
            aria-valuemin={0}
            aria-valuemax={data.stepsTotal}
            aria-valuenow={data.stepsComplete}
          >
            <div
              className="h-full rounded-full bg-[var(--positive)]"
              style={{ width: `${(data.stepsComplete / Math.max(1, data.stepsTotal)) * 100}%` }}
            />
          </div>
          <ul className="space-y-2.5">
            {data.steps.map((step) => (
              <StepLine key={step.id} step={step} />
            ))}
          </ul>
          <dl className="mt-4 space-y-1 border-t border-[var(--border-default)] pt-3 text-xs">
            <div className="flex justify-between">
              <dt className="text-text-secondary">{t('Deposit limit')}</dt>
              <dd className="tabular-nums">
                {data.depositLimit === null ? t('No limit') : formatMoney(data.depositLimit)}
              </dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-text-secondary">{t('Withdrawals')}</dt>
              <dd>{data.withdrawalsEnabled ? t('Enabled') : t('After verification')}</dd>
            </div>
          </dl>
          {!data.verified && (
            <a
              href={ROUTES.verification}
              onClick={toVerification}
              className="mt-4 flex justify-center rounded bg-[var(--brand-primary)] px-4 py-2 text-sm font-medium text-[var(--brand-primary-contrast)] hover:brightness-110"
            >
              {t('Continue verification')}
            </a>
          )}
        </>
      )}
    </Card>
  );
}

function StepLine({ step }: { step: VerificationStep }) {
  const Icon =
    step.status === 'verified' ? CheckCircle2 : step.status === 'pending' ? Clock : Circle;
  return (
    <li className="flex items-center gap-2 text-sm">
      <Icon
        className={cn(
          'h-4 w-4 shrink-0',
          step.status === 'verified' && 'text-[var(--positive)]',
          step.status === 'pending' && 'text-[var(--warning)]',
          step.status === 'unverified' && 'text-text-muted',
        )}
        aria-hidden
      />
      <span className="flex-1">{t(step.title)}</span>
      <StatusPill
        status={step.status === 'unverified' ? 'not_started' : step.status}
        label={step.status === 'unverified' ? 'To do' : undefined}
      />
    </li>
  );
}
