import type { CSSProperties, ReactNode } from 'react';
import {
  ArrowDownToLine,
  ArrowLeftRight,
  ArrowUpFromLine,
  ArrowUpRight,
  CheckCircle2,
  Circle,
  Clock,
  Plus,
} from 'lucide-react';
import { cn } from '@/components/ui/cn';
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
import { ROUTES, useLinkClick } from '../router';
import { ErrorState, LoadingState, RevealText } from '../components/ui';
import { AccountCard } from '../components/AccountCard';
import { BigMoney, Spotlight, useFxRef } from '../components/fx';
import { errorMessage, errorReference } from '../components/format';
import { FreshnessBadge, StatusPill } from '../components/status';
import { t } from '../i18n';

/**
 * The first page after sign-in, laid out on the XFIV design system: one
 * black hero card with the money, the trading accounts as metal cards, lime
 * promo tiles, then activity and verification. Summary first, detail one
 * click away.
 */

const IMG = (name: string) => `/brand/imagery/${name}`;
const stagger = (i: number) => ({ ['--i' as string]: i }) as CSSProperties;

export default function DashboardPage() {
  const me = useMe();
  const accounts = useAccounts();
  const firstName = (me.data?.name ?? '').trim().split(/\s+/)[0] ?? '';
  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';

  return (
    <>
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="xf-rise mb-2 text-sm text-text-secondary" style={stagger(0)}>
            {new Date().toLocaleDateString(undefined, {
              weekday: 'long',
              day: 'numeric',
              month: 'long',
            })}
          </p>
          <h1 className="font-display text-[38px] leading-[44px] sm:text-[52px] sm:leading-[56px]">
            <RevealText text={firstName ? `${t(greeting)}, ${firstName}` : t('Welcome back')} />
          </h1>
        </div>
        <div className="xf-rise flex flex-wrap items-center gap-2" style={stagger(2)}>
          <FreshnessBadge
            updatedAt={accounts.dataUpdatedAt}
            fetching={accounts.isFetching}
            onRefresh={() => void accounts.refetch()}
          />
          <PillLink to={ROUTES.accounts} search="?open=1" icon={<Plus className="h-4 w-4" />}>
            {t('Open account')}
          </PillLink>
        </div>
      </div>

      {accounts.isPending && <LoadingState label="Loading your accounts…" />}
      {accounts.isError && (
        <ErrorState
          title="Could not load your accounts"
          description={errorMessage(accounts.error)}
          reference={errorReference(accounts.error)}
          onRetry={() => void accounts.refetch()}
        />
      )}

      {accounts.data && (
        <div className="grid gap-4 lg:grid-cols-12">
          <BalanceHero accounts={accounts.data} className="lg:col-span-5 xl:col-span-4" />
          <AccountsStrip accounts={accounts.data} className="lg:col-span-7 xl:col-span-5" />
          <div className="grid gap-4 sm:grid-cols-2 lg:col-span-12 xl:col-span-3 xl:grid-cols-1 xl:grid-rows-2">
            <PromoTile
              to={ROUTES.partnership}
              image="promo-referral.png"
              title={t('Invite friends, earn on every trade')}
              pill={t('Partners')}
              index={3}
            />
            <PromoTile
              to={ROUTES.copyTrading}
              image="promo-copy.png"
              title={t('Copy top traders')}
              pill={t('Copy trading')}
              dark
              wide
              index={4}
            />
          </div>
          <StatStrip accounts={accounts.data} className="lg:col-span-12" />
          <RecentActivity className="lg:col-span-7 xl:col-span-8" />
          <VerificationCard className="lg:col-span-5 xl:col-span-4" />
          <div className="grid gap-4 sm:grid-cols-3 lg:col-span-12">
            <PromoTile
              to={ROUTES.rewards}
              image="promo-rebate.png"
              title={t('Rebates on every lot you trade')}
              pill={t('Rewards')}
              compact
              index={9}
            />
            <PromoTile
              to={ROUTES.education}
              image="promo-education.png"
              title={t('Learn the markets step by step')}
              pill={t('Education')}
              compact
              dark
              index={10}
            />
            <PromoTile
              to={ROUTES.accounts}
              search="?open=1"
              image="promo-vip.png"
              title={t('Pro accounts with tighter spreads')}
              pill="VIP"
              compact
              index={11}
            />
          </div>
        </div>
      )}
    </>
  );
}

function PillLink({
  to,
  search = '',
  icon,
  children,
}: {
  to: string;
  search?: string;
  icon: ReactNode;
  children: ReactNode;
}) {
  const onClick = useLinkClick(to + search);
  return (
    <a
      href={to + search}
      onClick={onClick}
      className="inline-flex h-11 items-center gap-2 rounded-full bg-[var(--background-secondary)] px-5 text-sm font-semibold shadow-[var(--shadow-card)] transition-[transform,background-color,color] duration-300 hover:-translate-y-px hover:bg-[var(--text-primary)] hover:text-[var(--background-secondary)]"
    >
      {icon}
      {children}
    </a>
  );
}

/** The black hero card: everything the client owns, and the money actions. */
function BalanceHero({
  accounts,
  className,
}: {
  accounts: readonly ClientAccount[];
  className?: string;
}) {
  const wallet = useWallet();
  const ref = useFxRef<HTMLElement>('spot');
  const real = accounts.filter((a) => a.kind === 'real');
  const sum = (pick: (a: ClientAccount) => number) =>
    real.reduce((total, a) => total + (Number.isFinite(pick(a)) ? pick(a) : 0), 0);
  const balance = sum((a) => a.balance);
  const equity = sum((a) => a.equity);
  const free = sum((a) => a.marginFree);
  const floating = equity - balance;
  const total = balance + (wallet.data?.total ?? 0);
  const tone = floating > 0 ? 'up' : floating < 0 ? 'down' : 'flat';
  return (
    <section
      ref={ref}
      className={cn(
        'xf-inverse xf-glow xf-rise relative flex min-h-[340px] flex-col overflow-hidden rounded-[36px] p-6 sm:p-7',
        className,
      )}
      style={stagger(1)}
    >
      <Spotlight />
      <div className="flex items-center justify-between">
        <span className="text-sm text-[var(--on-inverse-muted)]">{t('Total balance')}</span>
        <span className={cn('xf-delta', `xf-delta--${tone}`)} dir="ltr">
          {tone === 'down' ? '↓' : '↑'}{' '}
          {ltr(`${floating >= 0 ? '+' : '−'}${formatMoney(Math.abs(floating))}`)}
        </span>
      </div>
      <div className="mt-3 font-display text-[44px] font-light leading-[48px] tracking-tight sm:text-[56px] sm:leading-[60px]">
        <BigMoney text={formatMoney(total)} />
      </div>
      <dl className="mt-4 grid grid-cols-2 gap-4 text-sm">
        <div>
          <dt className="text-[var(--on-inverse-muted)]">{t('Equity')}</dt>
          <dd className="mt-0.5 font-display text-lg font-medium tabular-nums" dir="ltr">
            {formatMoney(equity)}
          </dd>
        </div>
        <div>
          <dt className="text-[var(--on-inverse-muted)]">{t('Free margin')}</dt>
          <dd className="mt-0.5 font-display text-lg font-medium tabular-nums" dir="ltr">
            {formatMoney(free)}
          </dd>
        </div>
      </dl>
      <div className="relative z-10 mt-auto flex items-start gap-5 pt-7">
        <HeroAction to={ROUTES.deposit} icon={<ArrowDownToLine className="h-5 w-5" />} primary>
          {t('Deposit')}
        </HeroAction>
        <HeroAction to={ROUTES.withdrawal} icon={<ArrowUpFromLine className="h-5 w-5" />}>
          {t('Withdraw')}
        </HeroAction>
        <HeroAction to={ROUTES.transfer} icon={<ArrowLeftRight className="h-5 w-5" />}>
          {t('Transfer')}
        </HeroAction>
      </div>
    </section>
  );
}

function HeroAction({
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
      className="group flex flex-col items-center gap-2 text-xs font-medium"
    >
      <span
        className={cn(
          'grid h-14 w-14 place-items-center rounded-full transition-transform duration-300 [transition-timing-function:var(--ease-spring)] group-hover:-translate-y-1 group-active:scale-95',
          primary
            ? 'bg-[var(--brand-primary)] text-[var(--brand-primary-contrast)] group-hover:shadow-[var(--shadow-glow)]'
            : 'bg-white/10 text-white ring-1 ring-white/15 group-hover:bg-white group-hover:text-black',
        )}
      >
        {icon}
      </span>
      {children}
    </a>
  );
}

/** Real accounts first, as metal cards. */
function AccountsStrip({
  accounts,
  className,
}: {
  accounts: readonly ClientAccount[];
  className?: string;
}) {
  const toAccounts = useLinkClick(ROUTES.accounts);
  const toOpen = useLinkClick(`${ROUTES.accounts}?open=1`);
  const shown = [...accounts]
    .sort((a, b) => (a.kind === b.kind ? b.equity - a.equity : a.kind === 'real' ? -1 : 1))
    .slice(0, 2);
  return (
    <section
      className={cn(
        'xf-card xf-rise flex flex-col rounded-[28px] bg-[var(--background-secondary)] p-5 sm:p-6',
        className,
      )}
      style={stagger(2)}
    >
      <div className="mb-4 flex items-center justify-between">
        <h2 className="font-display text-[22px] font-medium">{t('Your accounts')}</h2>
        <a
          href={ROUTES.accounts}
          onClick={toAccounts}
          className="inline-flex items-center gap-2 text-sm font-semibold text-text-primary"
        >
          {t('All accounts')}
          <span className="xf-arrow !h-8 !w-8">
            <ArrowUpRight className="h-4 w-4" aria-hidden />
          </span>
        </a>
      </div>
      {shown.length === 0 ? (
        <a
          href={`${ROUTES.accounts}?open=1`}
          onClick={toOpen}
          className="flex flex-1 flex-col items-center justify-center gap-3 rounded-[24px] bg-[var(--background-tertiary)] p-6 text-center"
        >
          <img src={IMG('empty-accounts.png')} alt="" className="h-32 w-32 object-contain" />
          <span className="text-sm text-text-secondary">
            {t('You have no trading accounts yet. Open one to start trading.')}
          </span>
        </a>
      ) : (
        <div className="grid flex-1 gap-3 sm:grid-cols-2">
          {shown.map((account, i) => (
            <AccountCard key={account.login} account={account} index={3 + i} />
          ))}
        </div>
      )}
    </section>
  );
}

/** A lime (or black) tile with a black-and-white cut-out. */
function PromoTile({
  to,
  search = '',
  image,
  title,
  pill,
  dark,
  compact,
  wide,
  index,
}: {
  to: string;
  search?: string;
  image: string;
  title: string;
  pill: string;
  dark?: boolean;
  compact?: boolean;
  /** The cut-out enters from both sides: span the full width, arrow on top. */
  wide?: boolean;
  index: number;
}) {
  const ref = useFxRef<HTMLAnchorElement>('tilt', 6);
  const onClick = useLinkClick(to + search);
  return (
    <a
      ref={ref}
      href={to + search}
      onClick={onClick}
      className={cn(
        'xf-promo xf-rise flex flex-col p-5',
        dark && 'xf-promo--dark',
        compact ? 'min-h-[180px]' : 'min-h-[168px] xl:min-h-0 xl:flex-1',
      )}
      style={stagger(index)}
    >
      <img
        src={IMG(image)}
        alt=""
        className={cn('xf-promo__img', wide && 'xf-promo__img--wide')}
        loading="lazy"
      />
      <span
        className={cn(
          'relative w-fit rounded-full px-3 py-1 text-xs font-semibold',
          dark ? 'bg-white/10 text-white' : 'bg-[#121212] text-[#d7fe03]',
        )}
      >
        {pill}
      </span>
      <span
        className={cn(
          'relative mt-3 font-display text-[20px] font-medium leading-6',
          wide ? 'max-w-[75%]' : 'max-w-[48%]',
        )}
      >
        {title}
      </span>
      <span className={cn('xf-arrow', wide ? 'absolute end-5 top-5' : 'relative mt-auto')}>
        <ArrowUpRight className="h-5 w-5" aria-hidden />
      </span>
    </a>
  );
}

/** One row of figures with dividers, lumin style. */
function StatStrip({
  accounts,
  className,
}: {
  accounts: readonly ClientAccount[];
  className?: string;
}) {
  const demo = accounts.filter((a) => a.kind === 'demo');
  const real = accounts.filter((a) => a.kind === 'real');
  const sum = (list: readonly ClientAccount[], pick: (a: ClientAccount) => number) =>
    list.reduce((total, a) => total + (Number.isFinite(pick(a)) ? pick(a) : 0), 0);
  const items: { label: string; value: string; hint: string }[] = [
    {
      label: 'Live accounts',
      value: String(real.length),
      hint: t(demo.length === 1 ? '{n} demo account' : '{n} demo accounts', { n: demo.length }),
    },
    {
      label: 'Open positions',
      value: String(sum(accounts, (a) => a.openPositions)),
      hint: t('{n} pending orders', { n: sum(accounts, (a) => a.pendingOrders) }),
    },
    {
      label: 'Margin in use',
      value: formatMoney(sum(real, (a) => a.margin)),
      hint: t('Across live accounts'),
    },
    {
      label: 'Demo balance',
      value: formatMoney(sum(demo, (a) => a.balance)),
      hint: t('Practice money'),
    },
  ];
  return (
    <section
      className={cn(
        'xf-card xf-rise grid grid-cols-2 gap-y-5 rounded-[28px] bg-[var(--background-secondary)] p-5 sm:p-6 md:grid-cols-4 md:divide-x md:divide-[var(--border-default)] rtl:md:divide-x-reverse',
        className,
      )}
      style={stagger(5)}
    >
      {items.map((item) => (
        <div key={item.label} className="px-1 md:px-6 md:first:ps-0">
          <div className="text-[13px] font-medium text-text-secondary">{t(item.label)}</div>
          <div className="mt-1 font-display text-[30px] font-medium leading-9">
            <BigMoney text={item.value} />
          </div>
          <div className="mt-0.5 text-xs text-text-muted">{item.hint}</div>
        </div>
      ))}
    </section>
  );
}

function RecentActivity({ className }: { className?: string }) {
  const operations = useOperations();
  const transactions = useTransactions();
  const toHistory = useLinkClick(ROUTES.history);
  const toDeposit = useLinkClick(ROUTES.deposit);
  const recent = (financialRows(operations.data, transactions.data) ?? []).slice(0, 6);
  const loading = operations.isPending && transactions.isPending;
  const error = operations.error ?? transactions.error;
  return (
    <section
      className={cn(
        'xf-card xf-rise rounded-[28px] bg-[var(--background-secondary)] p-5 sm:p-6',
        className,
      )}
      style={stagger(6)}
    >
      <div className="mb-3 flex items-center justify-between">
        <h2 className="font-display text-[22px] font-medium">{t('Recent activity')}</h2>
        <a
          href={ROUTES.history}
          onClick={toHistory}
          className="inline-flex items-center gap-2 text-sm font-semibold text-text-primary"
        >
          {t('Full history')}
          <span className="xf-arrow !h-8 !w-8">
            <ArrowUpRight className="h-4 w-4" aria-hidden />
          </span>
        </a>
      </div>
      {loading && <LoadingState label="Loading…" />}
      {error && <p className="text-sm text-text-secondary">{errorMessage(error)}</p>}
      {!loading && !error && recent.length === 0 && (
        <div className="flex flex-col items-center gap-2 py-4 text-center sm:flex-row sm:gap-6 sm:text-start">
          <img src={IMG('empty-history.png')} alt="" className="h-36 w-36 object-contain" />
          <div>
            <p className="font-display text-lg font-medium">{t('No activity yet')}</p>
            <p className="mt-1 max-w-sm text-sm text-text-secondary">
              {t('No deposits, withdrawals or transfers yet.')}
            </p>
            <a
              href={ROUTES.deposit}
              onClick={toDeposit}
              className="mt-4 inline-flex h-11 items-center gap-2 bg-[var(--brand-primary)] px-5 text-sm text-[var(--brand-primary-contrast)]"
            >
              <ArrowDownToLine className="h-4 w-4" aria-hidden />
              {t('Make your first deposit')}
            </a>
          </div>
        </div>
      )}
      {recent.length > 0 && (
        <ul className="-mx-2">
          {recent.map((r) => (
            <li
              key={r.id}
              className="xf-row flex items-center gap-3 rounded-[18px] px-2 py-2.5 text-sm"
            >
              <span
                className={cn(
                  'grid h-11 w-11 shrink-0 place-items-center rounded-full',
                  r.direction === 'in'
                    ? 'bg-[var(--brand-primary)] text-[var(--brand-primary-contrast)]'
                    : 'bg-[var(--card-inverse)] text-white',
                )}
                aria-hidden
              >
                {r.direction === 'in' ? (
                  <ArrowDownToLine className="h-4 w-4" />
                ) : r.direction === 'out' ? (
                  <ArrowUpFromLine className="h-4 w-4" />
                ) : (
                  <ArrowLeftRight className="h-4 w-4" />
                )}
              </span>
              <span className="min-w-0 flex-1">
                <bdi className="block truncate font-semibold">{rowTitle(r)}</bdi>
                <span className="block text-xs text-text-muted">
                  {formatDateTime(r.date)}
                  {r.status === 'pending' && r.stage ? ` · ${rowStage(r)}` : ''}
                </span>
              </span>
              <span
                dir="ltr"
                className={cn(
                  'font-display text-[15px] font-semibold tabular-nums',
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
    </section>
  );
}

const STEP_IMAGE: Record<string, string> = {
  identity: 'verify-identity.png',
  address: 'verify-address.png',
  residen: 'verify-address.png',
  selfie: 'verify-selfie.png',
};

function VerificationCard({ className }: { className?: string }) {
  const verification = useVerification();
  const toVerification = useLinkClick(ROUTES.verification);
  const data = verification.data?.verification;
  const next = data?.steps.find((s) => s.status !== 'verified');
  const key = next
    ? Object.keys(STEP_IMAGE).find((k) => `${next.id} ${next.title}`.toLowerCase().includes(k))
    : undefined;
  const image = data?.verified
    ? 'verify-done.png'
    : (key && STEP_IMAGE[key]) || 'verify-identity.png';
  const pct = data ? (data.stepsComplete / Math.max(1, data.stepsTotal)) * 100 : 0;
  return (
    <section
      className={cn(
        'xf-card xf-rise relative overflow-hidden rounded-[28px] bg-[var(--background-secondary)] p-5 sm:p-6',
        className,
      )}
      style={stagger(7)}
    >
      {/* The cut-out sits on a lime tile, wrist on its bottom edge. */}
      <span
        className="pointer-events-none absolute end-5 top-5 h-[104px] w-[104px] overflow-hidden rounded-[24px] bg-[var(--brand-primary)] sm:end-6 sm:top-6"
        aria-hidden
      >
        <img
          src={IMG(image)}
          alt=""
          className="absolute inset-x-0 bottom-0 h-full w-full object-contain object-bottom"
        />
      </span>
      <h2 className="font-display text-[22px] font-medium">{t('Verification')}</h2>
      {verification.isPending && <LoadingState label="Loading…" />}
      {data && (
        <>
          <p className="mt-1 text-sm text-text-secondary">
            {data.fullyVerified
              ? t('Fully verified')
              : t('Level {level} of 3', { level: data.level })}
          </p>
          <div className="mb-2 mt-14 flex items-baseline justify-between">
            <span className="font-display text-[34px] font-medium leading-none tabular-nums">
              {data.stepsComplete}
              <span className="text-text-muted">/{data.stepsTotal}</span>
            </span>
            <span className="text-xs text-text-muted">{t('Steps done')}</span>
          </div>
          <div
            className="xf-meter"
            role="progressbar"
            aria-label={t('Verification progress')}
            aria-valuemin={0}
            aria-valuemax={data.stepsTotal}
            aria-valuenow={data.stepsComplete}
          >
            <div className="xf-meter__fill" style={{ width: `${pct}%` }} />
          </div>
          <ul className="mt-5 space-y-1">
            {data.steps.map((step) => (
              <StepLine key={step.id} step={step} />
            ))}
          </ul>
          <dl className="mt-4 grid grid-cols-2 gap-3 rounded-[20px] bg-[var(--background-tertiary)] p-4 text-xs">
            <div>
              <dt className="text-text-secondary">{t('Deposit limit')}</dt>
              <dd className="mt-0.5 font-display text-base font-semibold tabular-nums">
                {data.depositLimit === null ? t('No limit') : formatMoney(data.depositLimit)}
              </dd>
            </div>
            <div>
              <dt className="text-text-secondary">{t('Withdrawals')}</dt>
              <dd className="mt-0.5 font-display text-base font-semibold">
                {data.withdrawalsEnabled ? t('Enabled') : t('After verification')}
              </dd>
            </div>
          </dl>
          {!data.verified && (
            <a
              href={ROUTES.verification}
              onClick={toVerification}
              className="mt-4 flex h-12 items-center justify-between bg-[var(--brand-primary)] pe-1.5 ps-5 text-sm text-[var(--brand-primary-contrast)]"
            >
              {t('Continue verification')}
              <span className="grid h-9 w-9 place-items-center rounded-full bg-[#121212] text-[#d7fe03]">
                <ArrowUpRight className="h-4 w-4" aria-hidden />
              </span>
            </a>
          )}
        </>
      )}
    </section>
  );
}

function StepLine({ step }: { step: VerificationStep }) {
  const Icon =
    step.status === 'verified' ? CheckCircle2 : step.status === 'pending' ? Clock : Circle;
  return (
    <li className="flex items-center gap-3 py-1.5 text-sm">
      <Icon
        className={cn(
          'h-[18px] w-[18px] shrink-0',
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
