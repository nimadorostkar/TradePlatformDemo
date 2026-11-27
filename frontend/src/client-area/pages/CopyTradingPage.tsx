import { useState, type FormEvent } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Copy, ShieldAlert, Users } from 'lucide-react';
import { Modal } from '@/components/ui/Modal';
import { Button, ErrorState, Field, Input, LoadingState } from '@/components/ui/primitives';
import type { CopyAccount, CopyLink, CopyStrategy, CopyTradingView } from '../api';
import {
  formatDateTime,
  formatMoney,
  formatSignedMoney,
  paKeys,
  useClientAreaApi,
  useCopyTrading,
  useInvalidateMoney,
} from '../hooks';
import { ROUTES, useLinkClick } from '../router';
import { StatusPill } from '../components/status';
import { errorMessage, errorReference } from '../components/format';
import {
  Card,
  ErrorNotice,
  KindBadge,
  Notice,
  PageHeader,
  Row,
  SectionTitle,
  Segmented,
  Select,
  Stat,
} from '../components/ui';
import {
  accountsToCopyWith,
  accountsToOffer,
  formatPercent,
  lossLimitAmount,
  sizingText,
  sparkline,
  stopReasonText,
} from '../components/copy-trading';

/**
 * Copy trading. Browse the strategies other clients offer and copy one onto
 * an account of your own (demo with demo, live with live), manage what you
 * copy, or offer one of your accounts as a strategy. Only a strategy's
 * name, description and results are public.
 */

type Tab = 'discover' | 'copying' | 'offer';

export default function CopyTradingPage() {
  const view = useCopyTrading();
  const [tab, setTab] = useState<Tab>('discover');
  const live = view.data?.links.filter((l) => l.status !== 'stopped').length ?? 0;
  return (
    <>
      <PageHeader
        title="Copy trading"
        description="Copy the trades of other XFIV clients onto your own account, or let others copy yours."
      />
      <div className="mb-5">
        <Segmented<Tab>
          label="Copy trading sections"
          value={tab}
          onChange={setTab}
          options={[
            { value: 'discover', label: 'Strategies' },
            { value: 'copying', label: live > 0 ? `My copying (${live})` : 'My copying' },
            { value: 'offer', label: 'Offer a strategy' },
          ]}
        />
      </div>
      {view.isPending && <LoadingState label="Loading copy trading…" />}
      {view.isError && (
        <ErrorState
          title="Could not load copy trading"
          description={errorMessage(view.error)}
          reference={errorReference(view.error)}
          onRetry={() => void view.refetch()}
        />
      )}
      {view.data && tab === 'discover' && <Discover view={view.data} />}
      {view.data && tab === 'copying' && (
        <Copying view={view.data} onBrowse={() => setTab('discover')} />
      )}
      {view.data && tab === 'offer' && <Offer view={view.data} />}
    </>
  );
}

// ── Strategies on offer ─────────────────────────────────────────────────────

function Discover({ view }: { view: CopyTradingView }) {
  const [kind, setKind] = useState<'all' | 'real' | 'demo'>('all');
  const [following, setFollowing] = useState<CopyStrategy | null>(null);
  const shown = view.strategies.filter((s) => kind === 'all' || s.kind === kind);
  return (
    <div className="space-y-4">
      <Notice tone="info">
        Copied trades open and close on your account automatically and can lose money. Results are
        from closed trades since each strategy started; past results do not promise future ones. No
        fee is charged for copying.
      </Notice>
      <Segmented<'all' | 'real' | 'demo'>
        label="Environment"
        value={kind}
        onChange={setKind}
        options={[
          { value: 'all', label: 'All' },
          { value: 'real', label: 'Live' },
          { value: 'demo', label: 'Demo' },
        ]}
      />
      {shown.length === 0 ? (
        <Card className="p-8 text-center text-sm text-text-secondary">
          No strategies are offered here yet.
        </Card>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {shown.map((s) => (
            <li key={s.id} className="flex">
              <StrategyCard
                strategy={s}
                action={
                  s.mine ? (
                    <span className="text-sm text-text-muted">Your strategy</span>
                  ) : (
                    <Button
                      type="button"
                      variant="primary"
                      size="md"
                      onClick={() => setFollowing(s)}
                    >
                      <Copy className="h-4 w-4" aria-hidden />
                      Copy
                    </Button>
                  )
                }
              />
            </li>
          ))}
        </ul>
      )}
      {following && (
        <FollowDialog view={view} strategy={following} onClose={() => setFollowing(null)} />
      )}
    </div>
  );
}

const dateOnly = (iso: string | null | undefined) =>
  iso
    ? new Intl.DateTimeFormat(undefined, {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
      }).format(new Date(iso))
    : '—';

function StrategyCard({
  strategy: s,
  action,
  extra,
}: {
  strategy: CopyStrategy;
  action?: React.ReactNode;
  extra?: React.ReactNode;
}) {
  const followers = `${s.followers} ${s.followers === 1 ? 'follower' : 'followers'}`;
  return (
    <Card as="article" className="flex w-full flex-col p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="truncate font-semibold">{s.name}</h3>
          <p className="text-xs text-text-muted">
            Since {dateOnly(s.since)} · {followers}
          </p>
        </div>
        <span className="flex shrink-0 items-center gap-2">
          {s.status === 'closed' && <StatusPill status="closed" label="Ended" />}
          <KindBadge kind={s.kind} />
        </span>
      </div>
      {s.description && (
        <p className="mt-2 line-clamp-3 whitespace-pre-line text-sm text-text-secondary">
          {s.description}
        </p>
      )}
      <div className="mt-4 flex items-end justify-between gap-4">
        <Stat
          label="Return"
          value={s.trades > 0 ? formatPercent(s.return, true) : '—'}
          tone={
            s.trades === 0
              ? 'muted'
              : s.return > 0
                ? 'positive'
                : s.return < 0
                  ? 'negative'
                  : undefined
          }
          hint={
            s.trades > 0
              ? `${s.trades} closed ${s.trades === 1 ? 'trade' : 'trades'}`
              : 'No closed trades yet'
          }
        />
        <Sparkline values={s.growth} />
      </div>
      <dl className="mt-4 grid grid-cols-3 gap-3 border-t border-[var(--border-default)] pt-3 text-sm">
        <Figure label="Max drawdown" value={s.trades > 0 ? formatPercent(s.maxDrawdown) : '—'} />
        <Figure label="Win rate" value={s.trades > 0 ? formatPercent(s.winRate) : '—'} />
        <Figure
          label="Minimum"
          value={s.minFollow > 0 ? formatMoney(s.minFollow, s.currency, 0) : 'None'}
        />
      </dl>
      {extra}
      {action && <div className="mt-auto flex items-center justify-end gap-2 pt-4">{action}</div>}
    </Card>
  );
}

function Figure({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-text-muted">{label}</dt>
      <dd className="truncate font-medium tabular-nums">{value}</dd>
    </div>
  );
}

const SPARK_W = 120;
const SPARK_H = 40;

/**
 * The return after each closed trade, as a trend beside the figure it
 * supports: a muted line, the latest point in the accent, a faint zero line.
 * Decorative: the numbers are printed beside it.
 */
function Sparkline({ values }: { values: readonly number[] }) {
  const g = sparkline(values, SPARK_W, SPARK_H);
  if (!g) return null;
  return (
    <div className="relative h-10 w-32 shrink-0" aria-hidden>
      <svg
        viewBox={`0 0 ${SPARK_W} ${SPARK_H}`}
        preserveAspectRatio="none"
        className="absolute inset-0 h-full w-full overflow-visible"
      >
        {g.zeroY !== null && (
          <line
            x1={0}
            x2={SPARK_W}
            y1={g.zeroY}
            y2={g.zeroY}
            stroke="var(--border-default)"
            strokeWidth={1}
            strokeDasharray="2 3"
            vectorEffect="non-scaling-stroke"
          />
        )}
        <path
          d={g.path}
          fill="none"
          stroke="var(--text-muted)"
          strokeWidth={2}
          strokeLinejoin="round"
          strokeLinecap="round"
          vectorEffect="non-scaling-stroke"
        />
      </svg>
      <span
        className="absolute h-2 w-2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[var(--brand-primary)] ring-2 ring-[var(--background-secondary)]"
        style={{ left: `${(g.last.x / SPARK_W) * 100}%`, top: `${(g.last.y / SPARK_H) * 100}%` }}
      />
    </div>
  );
}

// ── Starting to copy ────────────────────────────────────────────────────────

function FollowDialog({
  view,
  strategy,
  onClose,
}: {
  view: CopyTradingView;
  strategy: CopyStrategy;
  onClose: () => void;
}) {
  const api = useClientAreaApi();
  const queryClient = useQueryClient();
  const eligible = accountsToCopyWith(view.accounts, strategy);
  const [login, setLogin] = useState(eligible[0]?.login ?? '');
  const [mode, setMode] = useState<'proportional' | 'fixed'>('proportional');
  const [multiplier, setMultiplier] = useState('1');
  const [lots, setLots] = useState('0.1');
  const [limit, setLimit] = useState('');
  const [accepted, setAccepted] = useState(false);
  const { limits } = view;
  const account = eligible.find((a) => a.login === login);
  const limitPercent = Number(limit);
  const follow = useMutation({
    mutationFn: () =>
      api.followStrategy({
        strategyId: strategy.id,
        login,
        mode,
        multiplier: mode === 'proportional' ? Number(multiplier) : undefined,
        lots: mode === 'fixed' ? Number(lots) : undefined,
        maxDrawdown: limit.trim() === '' ? 0 : limitPercent,
        acceptRisk: accepted,
      }),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: paKeys.copyTrading }),
  });
  const kindWord = strategy.kind === 'demo' ? 'demo' : 'live';
  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    follow.mutate();
  };
  return (
    <Modal
      title={`Copy ${strategy.name}`}
      titleId="copy-follow-title"
      onClose={onClose}
      className="max-w-lg"
    >
      {follow.isSuccess ? (
        <>
          <Notice tone="success" className="mt-3">
            Account {follow.data.login} now copies {strategy.name}. New trades the provider opens
            appear on it automatically; see them under My copying.
          </Notice>
          <div className="mt-4 flex justify-end">
            <Button type="button" variant="primary" size="md" onClick={onClose}>
              Done
            </Button>
          </div>
        </>
      ) : eligible.length === 0 ? (
        <NoAccount kindWord={kindWord} onClose={onClose} />
      ) : (
        <form onSubmit={onSubmit} className="mt-3 space-y-4">
          <Field
            label="Copy onto account"
            htmlFor="copy-account"
            hint={
              strategy.minFollow > 0
                ? `This strategy needs at least ${formatMoney(strategy.minFollow, strategy.currency, 0)} of equity.`
                : `One of your ${kindWord} accounts that is not copying or offering a strategy.`
            }
          >
            <Select id="copy-account" value={login} onChange={(e) => setLogin(e.target.value)}>
              {eligible.map((a) => (
                <option key={a.login} value={a.login}>
                  {a.kindLabel} {a.login} · {formatMoney(a.equity, a.currency)}
                </option>
              ))}
            </Select>
          </Field>
          <div className="space-y-2">
            <span className="block text-xs text-text-secondary">Trade size</span>
            <Segmented<'proportional' | 'fixed'>
              label="Trade size"
              value={mode}
              onChange={setMode}
              options={[
                { value: 'proportional', label: 'In proportion' },
                { value: 'fixed', label: 'Fixed size' },
              ]}
            />
            {mode === 'proportional' ? (
              <Field
                label="Multiplier"
                htmlFor="copy-multiplier"
                hint="Each trade is the provider's size × your equity ÷ theirs × this, rounded down to 0.1 lot. 1 copies at the same scale."
              >
                <Input
                  id="copy-multiplier"
                  type="number"
                  inputMode="decimal"
                  min={limits.multiplierMin}
                  max={limits.multiplierMax}
                  step={0.1}
                  value={multiplier}
                  onChange={(e) => setMultiplier(e.target.value)}
                  required
                  className="h-9 text-sm"
                />
              </Field>
            ) : (
              <Field
                label="Lots each trade"
                htmlFor="copy-lots"
                hint={`${limits.lotsMin} to ${limits.lotsMax} lots, in steps of 0.1.`}
              >
                <Input
                  id="copy-lots"
                  type="number"
                  inputMode="decimal"
                  min={limits.lotsMin}
                  max={limits.lotsMax}
                  step={0.1}
                  value={lots}
                  onChange={(e) => setLots(e.target.value)}
                  required
                  className="h-9 text-sm"
                />
              </Field>
            )}
          </div>
          <Field
            label="Loss limit, % of equity (optional)"
            htmlFor="copy-limit"
            hint={
              limit.trim() !== '' && account && Number.isFinite(limitPercent) && limitPercent > 0
                ? `Copying stops and its trades are closed once they have lost ${formatMoney(lossLimitAmount(limitPercent, account.equity), account.currency)}.`
                : `${limits.drawdownMin}% to ${limits.drawdownMax}% of the account's equity now. Leave empty for no limit.`
            }
          >
            <Input
              id="copy-limit"
              type="number"
              inputMode="decimal"
              min={limits.drawdownMin}
              max={limits.drawdownMax}
              step={1}
              placeholder="No limit"
              value={limit}
              onChange={(e) => setLimit(e.target.value)}
              className="h-9 text-sm"
            />
          </Field>
          <label className="flex items-start gap-2 text-sm">
            <input
              type="checkbox"
              checked={accepted}
              onChange={(e) => setAccepted(e.target.checked)}
              className="mt-0.5"
            />
            <span>
              I understand that trades will open and close on account {login || '—'} without asking
              me, that I can lose money, and that past results do not promise future ones.
            </span>
          </label>
          {follow.isError && <ErrorNotice error={follow.error} />}
          <div className="flex justify-end gap-2">
            <Button type="button" size="md" onClick={onClose}>
              Cancel
            </Button>
            <Button
              type="submit"
              variant="primary"
              size="md"
              loading={follow.isPending}
              disabled={!accepted || !login}
            >
              Start copying
            </Button>
          </div>
        </form>
      )}
    </Modal>
  );
}

function NoAccount({ kindWord, onClose }: { kindWord: string; onClose: () => void }) {
  const onClick = useLinkClick(ROUTES.accounts);
  return (
    <>
      <p className="mt-3 text-sm text-text-secondary">
        You need a {kindWord} account that is not already copying or offering a strategy.
      </p>
      <div className="mt-4 flex justify-end gap-2">
        <Button type="button" size="md" onClick={onClose}>
          Close
        </Button>
        <a
          href={ROUTES.accounts}
          onClick={(e) => {
            onClose();
            onClick(e);
          }}
          className="inline-flex h-8 items-center rounded bg-[var(--brand-primary)] px-3 text-sm font-medium text-[var(--brand-primary-contrast)]"
        >
          Open an account
        </a>
      </div>
    </>
  );
}

// ── What the client copies ──────────────────────────────────────────────────

function Copying({ view, onBrowse }: { view: CopyTradingView; onBrowse: () => void }) {
  const live = view.links.filter((l) => l.status !== 'stopped');
  const ended = view.links.filter((l) => l.status === 'stopped');
  return (
    <div className="space-y-6">
      {live.length === 0 ? (
        <Card className="p-8 text-center text-sm text-text-secondary">
          <p>You are not copying a strategy.</p>
          <Button type="button" variant="primary" size="md" className="mt-3" onClick={onBrowse}>
            Browse strategies
          </Button>
        </Card>
      ) : (
        <ul className="grid gap-4 lg:grid-cols-2">
          {live.map((l) => (
            <li key={l.id} className="flex">
              <LinkCard link={l} />
            </li>
          ))}
        </ul>
      )}
      {ended.length > 0 && (
        <section>
          <SectionTitle>Ended</SectionTitle>
          <Card className="divide-y divide-[var(--border-default)]">
            {ended.map((l) => (
              <div
                key={l.id}
                className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm"
              >
                <span className="min-w-0">
                  <span className="font-medium">{l.strategyName}</span>{' '}
                  <span className="text-text-muted">on account {l.login}</span>
                </span>
                <span className="flex items-center gap-3 text-text-secondary">
                  <span>{stopReasonText(l.reason)}</span>
                  <span className="whitespace-nowrap text-text-muted">
                    {formatDateTime(l.updatedAt)}
                  </span>
                </span>
              </div>
            ))}
          </Card>
        </section>
      )}
    </div>
  );
}

function LinkCard({ link }: { link: CopyLink }) {
  const api = useClientAreaApi();
  const queryClient = useQueryClient();
  const [stopping, setStopping] = useState(false);
  const pause = useMutation({
    mutationFn: () => api.setCopyPaused(link.id, link.status === 'active'),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: paKeys.copyTrading }),
  });
  const profit = link.profit ?? 0;
  return (
    <Card as="article" className="w-full p-5">
      <div className="mb-3 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="truncate font-semibold">{link.strategyName}</h3>
          <p className="text-xs text-text-muted">Since {formatDateTime(link.since)}</p>
        </div>
        <span className="flex shrink-0 items-center gap-2">
          <StatusPill status={link.status} />
          <KindBadge kind={link.kind} />
        </span>
      </div>
      <Stat
        label="Copied trades so far"
        value={formatSignedMoney(profit)}
        tone={profit > 0 ? 'positive' : profit < 0 ? 'negative' : 'muted'}
        hint={`${link.openCopies} open now · closed and open together`}
      />
      <div className="mt-4 space-y-2">
        <Row label="Account" value={link.login} />
        <Row label="Trade size" value={sizingText(link)} />
        <Row
          label="Loss limit"
          value={
            link.maxDrawdown > 0
              ? `${link.maxDrawdown}% (${formatMoney(lossLimitAmount(link.maxDrawdown, link.startEquity))})`
              : 'None'
          }
        />
      </div>
      {link.status === 'paused' && (
        <p className="mt-3 text-xs text-text-muted">
          Paused: no new trades are copied. Trades already copied still close when the provider
          closes them.
        </p>
      )}
      {pause.isError && <ErrorNotice error={pause.error} className="mt-3" />}
      <div className="mt-4 flex justify-end gap-2">
        <Button type="button" size="md" loading={pause.isPending} onClick={() => pause.mutate()}>
          {link.status === 'active' ? 'Pause' : 'Resume'}
        </Button>
        <Button type="button" variant="danger" size="md" onClick={() => setStopping(true)}>
          Stop copying
        </Button>
      </div>
      {stopping && <StopDialog link={link} onClose={() => setStopping(false)} />}
    </Card>
  );
}

function StopDialog({ link, onClose }: { link: CopyLink; onClose: () => void }) {
  const api = useClientAreaApi();
  const queryClient = useQueryClient();
  const invalidateMoney = useInvalidateMoney();
  const [close, setClose] = useState(false);
  const stop = useMutation({
    mutationFn: () => api.stopCopying(link.id, close),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: paKeys.copyTrading });
      void invalidateMoney();
    },
  });
  return (
    <Modal
      title={`Stop copying ${link.strategyName}?`}
      titleId="copy-stop-title"
      onClose={onClose}
      className="max-w-md"
    >
      {stop.isSuccess ? (
        <>
          <Notice tone="success" className="mt-3">
            Account {link.login} stopped copying.
            {close &&
              ` ${stop.data.closed ?? 0} copied ${stop.data.closed === 1 ? 'trade was' : 'trades were'} closed.`}
            {(stop.data.left ?? 0) > 0 &&
              ` ${stop.data.left} could not be closed because their market is closed; close them yourself when it opens.`}
          </Notice>
          <div className="mt-4 flex justify-end">
            <Button type="button" variant="primary" size="md" onClick={onClose}>
              Done
            </Button>
          </div>
        </>
      ) : (
        <>
          <fieldset className="mt-3 space-y-2 text-sm">
            <legend className="mb-1 text-text-secondary">
              {link.openCopies > 0
                ? `Account ${link.login} has ${link.openCopies} copied ${link.openCopies === 1 ? 'trade' : 'trades'} open.`
                : 'No copied trades are open.'}
            </legend>
            <label className="flex items-start gap-2">
              <input
                type="radio"
                name="copy-stop"
                checked={!close}
                onChange={() => setClose(false)}
                className="mt-0.5"
              />
              <span>Leave them open. They become your own trades to manage.</span>
            </label>
            <label className="flex items-start gap-2">
              <input
                type="radio"
                name="copy-stop"
                checked={close}
                onChange={() => setClose(true)}
                className="mt-0.5"
              />
              <span>Close them now at the market price.</span>
            </label>
          </fieldset>
          {stop.isError && <ErrorNotice error={stop.error} className="mt-3" />}
          <div className="mt-4 flex justify-end gap-2">
            <Button type="button" size="md" onClick={onClose}>
              Keep copying
            </Button>
            <Button
              type="button"
              variant="danger"
              size="md"
              loading={stop.isPending}
              onClick={() => stop.mutate()}
            >
              Stop copying
            </Button>
          </div>
        </>
      )}
    </Modal>
  );
}

// ── Offering a strategy ─────────────────────────────────────────────────────

function Offer({ view }: { view: CopyTradingView }) {
  return (
    <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_380px]">
      <div className="min-w-0 space-y-4">
        <SectionTitle>Your strategies</SectionTitle>
        {view.mine.length === 0 ? (
          <Card className="p-6 text-sm text-text-secondary">You do not offer a strategy yet.</Card>
        ) : (
          <ul className="grid gap-4 lg:grid-cols-2">
            {view.mine.map((s) => (
              <li key={s.id} className="flex">
                <OwnStrategy strategy={s} />
              </li>
            ))}
          </ul>
        )}
      </div>
      <OfferForm accounts={accountsToOffer(view.accounts)} maxMinimum={view.limits.minFollowMax} />
    </div>
  );
}

function OwnStrategy({ strategy }: { strategy: CopyStrategy }) {
  const [closing, setClosing] = useState(false);
  return (
    <>
      <StrategyCard
        strategy={strategy}
        extra={
          <div className="mt-3 space-y-2">
            <Row label="Account" value={strategy.login ?? '—'} />
            {strategy.closedAt && <Row label="Ended" value={formatDateTime(strategy.closedAt)} />}
          </div>
        }
        action={
          strategy.status === 'active' ? (
            <Button type="button" variant="danger" size="md" onClick={() => setClosing(true)}>
              End strategy
            </Button>
          ) : undefined
        }
      />
      {closing && <CloseStrategyDialog strategy={strategy} onClose={() => setClosing(false)} />}
    </>
  );
}

function CloseStrategyDialog({
  strategy,
  onClose,
}: {
  strategy: CopyStrategy;
  onClose: () => void;
}) {
  const api = useClientAreaApi();
  const queryClient = useQueryClient();
  const end = useMutation({
    mutationFn: () => api.closeStrategy(strategy.id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: paKeys.copyTrading });
      onClose();
    },
  });
  return (
    <Modal
      title={`End ${strategy.name}?`}
      titleId="copy-end-title"
      onClose={onClose}
      className="max-w-md"
    >
      <p className="mt-2 text-sm text-text-secondary">
        It disappears from the list and its {strategy.followers}{' '}
        {strategy.followers === 1 ? 'follower stops' : 'followers stop'} copying. Trades already
        copied stay open on their accounts. Your own account and trades are not touched.
      </p>
      {end.isError && <ErrorNotice error={end.error} className="mt-3" />}
      <div className="mt-4 flex justify-end gap-2">
        <Button type="button" size="md" onClick={onClose}>
          Keep it
        </Button>
        <Button
          type="button"
          variant="danger"
          size="md"
          loading={end.isPending}
          onClick={() => end.mutate()}
        >
          End strategy
        </Button>
      </div>
    </Modal>
  );
}

const TEXTAREA =
  'w-full rounded border border-[var(--border-default)] bg-[var(--background-primary)] px-3 py-2 text-sm focus-visible:outline-2 focus-visible:outline-[var(--focus-ring)]';

function OfferForm({ accounts, maxMinimum }: { accounts: CopyAccount[]; maxMinimum: number }) {
  const api = useClientAreaApi();
  const queryClient = useQueryClient();
  const [login, setLogin] = useState(accounts[0]?.login ?? '');
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [minimum, setMinimum] = useState('0');
  const create = useMutation({
    mutationFn: () =>
      api.createStrategy({
        login,
        name: name.trim(),
        description: description.trim(),
        minFollow: Number(minimum) || 0,
      }),
    onSuccess: () => {
      setName('');
      setDescription('');
      void queryClient.invalidateQueries({ queryKey: paKeys.copyTrading });
    },
  });
  const chosen = accounts.find((a) => a.login === login) ?? accounts[0];
  return (
    <Card
      as="form"
      onSubmit={(event) => {
        event.preventDefault();
        create.mutate();
      }}
      className="h-fit space-y-4 p-5"
    >
      <div className="flex items-center gap-2">
        <Users className="h-4 w-4 text-[var(--brand-primary)]" aria-hidden />
        <h2 className="font-semibold">Offer a strategy</h2>
      </div>
      <p className="text-sm text-text-secondary">
        Others copy the trades of the account you choose. They see the name, description and results
        only: never your name, account number or balance. No fee is charged.
      </p>
      {accounts.length === 0 ? (
        <Notice tone="info">Every account of yours already copies or offers a strategy.</Notice>
      ) : (
        <>
          <Field
            label="Account"
            htmlFor="offer-account"
            hint={
              chosen
                ? `A ${chosen.kindLabel.toLowerCase()} strategy: ${chosen.kindLabel.toLowerCase()} accounts can copy it.`
                : undefined
            }
          >
            <Select
              id="offer-account"
              value={chosen?.login ?? ''}
              onChange={(e) => setLogin(e.target.value)}
            >
              {accounts.map((a) => (
                <option key={a.login} value={a.login}>
                  {a.kindLabel} {a.login}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Name" htmlFor="offer-name" hint="3 to 40 characters.">
            <Input
              id="offer-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              minLength={3}
              maxLength={40}
              required
              className="h-9 text-sm"
            />
          </Field>
          <Field
            label="Description (optional)"
            htmlFor="offer-description"
            hint="How you trade: markets, style, how long you hold."
          >
            <textarea
              id="offer-description"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              maxLength={500}
              rows={3}
              className={TEXTAREA}
            />
          </Field>
          <Field label="Minimum equity to copy (USD)" htmlFor="offer-minimum" hint="0 for none.">
            <Input
              id="offer-minimum"
              type="number"
              inputMode="decimal"
              min={0}
              max={maxMinimum}
              step={1}
              value={minimum}
              onChange={(e) => setMinimum(e.target.value)}
              className="h-9 text-sm"
            />
          </Field>
          <p className="flex items-start gap-2 text-xs text-text-muted">
            <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
            Your followers&apos; money moves with your trades. Trade as you describe.
          </p>
          {create.isError && <ErrorNotice error={create.error} />}
          {create.isSuccess && <Notice tone="success">{create.data.name} is now offered.</Notice>}
          <Button
            type="submit"
            variant="primary"
            size="md"
            loading={create.isPending}
            disabled={name.trim().length < 3}
          >
            Offer strategy
          </Button>
        </>
      )}
    </Card>
  );
}
