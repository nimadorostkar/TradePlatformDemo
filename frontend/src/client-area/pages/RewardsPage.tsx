import { useState, type FormEvent } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Award, Gift } from 'lucide-react';
import { Button, ErrorState, Field, Input, LoadingState } from '@/components/ui/primitives';
import { Modal } from '@/components/ui/Modal';
import { cn } from '@/components/ui/cn';
import { TradingError } from '@/domain/common/errors';
import type { PointsEntry, Promotion, RewardsView } from '../api';
import {
  formatDateTime,
  formatMoney,
  paKeys,
  useAgreementText,
  useClientAreaApi,
  useInvalidateMoney,
  useRewards,
} from '../hooks';
import { DataTable, type Column } from '../components/DataTable';
import { StatusPill } from '../components/status';
import { errorMessage, errorReference } from '../components/format';
import { agreementBlocks } from '../components/agreement-text';
import { Card, ErrorNotice, Notice, PageHeader, SectionTitle } from '../components/ui';

type Enabled = Extract<RewardsView, { enabled: true }>;

/**
 * Rewards: points for every lot traded on a live account, the tier they
 * reach, and promotions. A promotion credits a bonus to the separate bonus
 * balance, under the Bonus and Promotion Terms at the version the client
 * accepts here.
 */
export default function RewardsPage() {
  const view = useRewards();
  return (
    <>
      <PageHeader
        title="Rewards"
        description="Earn points on every lot you trade on a live account, climb the tiers, and take the promotions open to you."
      />
      {view.isPending && <LoadingState label="Loading your rewards…" />}
      {view.isError && (
        <ErrorState
          title="Could not load your rewards"
          description={errorMessage(view.error)}
          reference={errorReference(view.error)}
          onRetry={() => void view.refetch()}
        />
      )}
      {view.data && !view.data.enabled && (
        <Notice tone="info">Rewards are not available right now.</Notice>
      )}
      {view.data?.enabled && <Rewards view={view.data} />}
    </>
  );
}

function Rewards({ view }: { view: Enabled }) {
  const [taking, setTaking] = useState<string | null>(null);
  return (
    <div className="space-y-6">
      <TierCard view={view} />
      <section>
        <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
          <SectionTitle>Promotions</SectionTitle>
          <CodeForm onCode={setTaking} />
        </div>
        <div className="grid gap-4 md:grid-cols-3">
          {view.promotions.map((p) => (
            <PromotionCard
              key={p.code}
              promotion={p}
              view={view}
              onTake={() => setTaking(p.code)}
            />
          ))}
        </div>
      </section>
      <section>
        <SectionTitle>Points history</SectionTitle>
        <DataTable
          rows={view.history}
          columns={HISTORY_COLUMNS}
          rowKey={(e) => String(e.id)}
          emptyText="Points appear here when you close trades on a live account."
          exportName="reward-points"
          caption="Points history"
          initialSort={{ key: 'date', direction: 'desc' }}
        />
      </section>
      {taking && <TermsDialog code={taking} view={view} onClose={() => setTaking(null)} />}
    </div>
  );
}

function TierCard({ view }: { view: Enabled }) {
  const { tier, next, points, tiers } = view;
  const progress = next ? Math.min(100, ((points - tier.min) / (next.min - tier.min)) * 100) : 100;
  return (
    <Card className="p-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-center gap-3">
          <Award className="h-8 w-8 text-[var(--brand-primary)]" aria-hidden />
          <div>
            <div className="text-xs text-text-secondary">Your tier</div>
            <div className="text-2xl font-semibold">{tier.name}</div>
          </div>
        </div>
        <div className="text-end">
          <div className="text-xs text-text-secondary">Lifetime points</div>
          <div className="text-2xl font-semibold tabular-nums">{points.toLocaleString()}</div>
          <div className="text-xs text-text-muted">{view.pointsPerLot} points a lot</div>
        </div>
      </div>
      <div className="mt-4">
        <div
          className="h-2 overflow-hidden rounded-full bg-[var(--surface-raised)]"
          role="progressbar"
          aria-label={next ? `Progress to ${next.name}` : 'Top tier reached'}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(progress)}
        >
          <div
            className="h-full rounded-full bg-[var(--brand-primary)]"
            style={{ width: `${progress}%` }}
          />
        </div>
        <p className="mt-2 text-sm text-text-secondary">
          {next
            ? `${next.remaining.toLocaleString()} more points to ${next.name}.`
            : 'You are at the top tier.'}
        </p>
      </div>
      <ol className="mt-4 grid gap-2 sm:grid-cols-4" aria-label="Tiers">
        {tiers.map((t) => (
          <li
            key={t.id}
            aria-current={t.id === tier.id ? 'step' : undefined}
            className={cn(
              'rounded border px-3 py-2 text-sm',
              t.id === tier.id
                ? 'border-[var(--brand-primary)] font-medium'
                : 'border-[var(--border-default)] text-text-secondary',
            )}
          >
            <div>{t.name}</div>
            <div className="text-xs text-text-muted">
              {t.min === 0 ? 'From the start' : `${t.min.toLocaleString()} points`}
            </div>
          </li>
        ))}
      </ol>
    </Card>
  );
}

function tierName(view: Enabled, id: string) {
  return view.tiers.find((t) => t.id === id)?.name ?? id;
}

function PromotionCard({
  promotion: p,
  view,
  onTake,
}: {
  promotion: Promotion;
  view: Enabled;
  onTake: () => void;
}) {
  return (
    <Card className="flex flex-col p-5">
      <div className="mb-2 flex items-start justify-between gap-2">
        <Gift className="h-5 w-5 text-[var(--brand-primary)]" aria-hidden />
        {p.redeemed ? (
          <StatusPill status="completed" label="Taken" />
        ) : p.minTier ? (
          <span className="text-2xs text-text-muted">{tierName(view, p.minTier)} and above</span>
        ) : null}
      </div>
      <h3 className="font-semibold">{p.title}</h3>
      <p className="mt-1 flex-1 text-sm text-text-secondary">{p.description}</p>
      <div className="mt-3 text-lg font-semibold tabular-nums">{formatMoney(p.bonus)} bonus</div>
      <div className="mt-1 font-mono text-xs text-text-muted">Code {p.code}</div>
      {p.redeemed ? (
        <p className="mt-3 text-xs text-text-muted">
          Taken {formatDateTime(p.redeemedAt)} under terms version {p.termsVersion} · {p.reference}
        </p>
      ) : p.eligible ? (
        <Button type="button" variant="primary" size="md" className="mt-3" onClick={onTake}>
          Take it
        </Button>
      ) : (
        <p className="mt-3 text-xs text-text-muted">{p.reason}</p>
      )}
    </Card>
  );
}

function CodeForm({ onCode }: { onCode: (code: string) => void }) {
  const [code, setCode] = useState('');
  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (code.trim()) onCode(code.trim().toUpperCase());
  };
  return (
    <form onSubmit={onSubmit} className="flex items-end gap-2">
      <Field label="Have a code?" htmlFor="promo-code">
        <Input
          id="promo-code"
          value={code}
          onChange={(e) => setCode(e.target.value)}
          maxLength={32}
          autoComplete="off"
          className="h-9 w-40 text-sm uppercase"
        />
      </Field>
      <Button type="submit" size="md" disabled={!code.trim()}>
        Apply
      </Button>
    </form>
  );
}

/** Shows the Bonus and Promotion Terms; taking the promotion accepts them. */
function TermsDialog({
  code,
  view,
  onClose,
}: {
  code: string;
  view: Enabled;
  onClose: () => void;
}) {
  const api = useClientAreaApi();
  const queryClient = useQueryClient();
  const invalidateMoney = useInvalidateMoney();
  const text = useAgreementText(view.terms.id);
  const [agreed, setAgreed] = useState(false);
  // Accept the version actually shown.
  const version = text.data?.agreement.version ?? view.terms.version;
  const promotion = view.promotions.find((p) => p.code === code);
  const redeem = useMutation({
    mutationFn: () => api.redeemPromotion(code, version),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: paKeys.rewards });
      void queryClient.invalidateQueries({ queryKey: paKeys.agreements });
      void invalidateMoney();
    },
    onError: (error) => {
      if (error instanceof TradingError && error.code === 'terms_changed') {
        setAgreed(false);
        void queryClient.invalidateQueries({ queryKey: paKeys.agreements });
        void queryClient.invalidateQueries({ queryKey: paKeys.rewards });
      }
    },
  });
  return (
    <Modal
      title={promotion ? promotion.title : `Promotion ${code}`}
      titleId="promo-title"
      onClose={onClose}
      className="flex max-h-[85vh] max-w-2xl flex-col"
    >
      {redeem.isSuccess ? (
        <>
          <Notice tone="success" className="mt-3">
            {formatMoney(redeem.data.bonus)} bonus credit was added to your bonus balance (
            {redeem.data.reference}). You accepted the Bonus and Promotion Terms version{' '}
            {redeem.data.termsVersion}.
          </Notice>
          <div className="mt-4 flex justify-end">
            <Button type="button" variant="primary" size="md" onClick={onClose}>
              Done
            </Button>
          </div>
        </>
      ) : (
        <>
          <p className="mt-1 text-sm text-text-secondary">
            {promotion
              ? `${formatMoney(promotion.bonus)} bonus credit, under these terms.`
              : `Code ${code}, under these terms.`}{' '}
            Bonus credit is kept apart from your own money.
          </p>
          <div className="mt-3 min-h-0 flex-1 overflow-y-auto rounded border border-[var(--border-default)] p-3 text-sm leading-relaxed">
            <h3 className="mb-2 font-semibold">
              {view.terms.title} · version {version}
            </h3>
            {text.isPending ? (
              <LoadingState label="Loading the terms…" />
            ) : text.isError ? (
              <ErrorNotice error={text.error} />
            ) : (
              agreementBlocks(text.data.text).map((block, i) =>
                block.kind === 'template' ? (
                  <Notice key={i} tone="info" className="mb-3">
                    <strong>Template text.</strong> {block.text}
                  </Notice>
                ) : block.kind === 'heading' ? (
                  <h4 key={i} className="mb-1 mt-3 font-semibold">
                    {block.text}
                  </h4>
                ) : (
                  <p key={i} className="mb-2">
                    {block.text}
                  </p>
                ),
              )
            )}
          </div>
          <label className="mt-3 flex items-start gap-2 text-sm">
            <input
              type="checkbox"
              checked={agreed}
              onChange={(e) => setAgreed(e.target.checked)}
              className="mt-0.5"
            />
            <span>
              I have read and accept the {view.terms.title}, version {version}.
            </span>
          </label>
          {redeem.isError && <ErrorNotice error={redeem.error} className="mt-3" />}
          <div className="mt-4 flex justify-end gap-2">
            <Button type="button" size="md" onClick={onClose}>
              Cancel
            </Button>
            <Button
              type="button"
              variant="primary"
              size="md"
              loading={redeem.isPending}
              disabled={!agreed || text.isPending || text.isError}
              onClick={() => redeem.mutate()}
            >
              Accept and take it
            </Button>
          </div>
        </>
      )}
    </Modal>
  );
}

const HISTORY_COLUMNS: Column<PointsEntry>[] = [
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
    key: 'detail',
    header: 'For',
    cell: (e) => (e.reason === 'trade' ? `Trade: ${e.detail}` : e.detail),
    csv: (e) => e.detail,
  },
  {
    key: 'points',
    header: 'Points',
    cell: (e) => (
      <span className="font-medium text-[var(--positive)]">+{e.points.toLocaleString()}</span>
    ),
    sortValue: (e) => e.points,
    csv: (e) => e.points,
    align: 'end',
  },
];
