import { Fragment, useState, type FormEvent, type ReactNode } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Award, Gift } from 'lucide-react';
import { Button, Field, Input } from '@/components/ui/primitives';
import { Modal } from '@/components/ui/Modal';
import { cn } from '@/components/ui/cn';
import { TradingError } from '@/domain/common/errors';
import { serverText, type PointsEntry, type Promotion, type RewardsView } from '../api';
import {
  formatDateTime,
  formatMoney,
  formatNumber,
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
import {
  Card,
  ErrorNotice,
  ErrorState,
  LoadingState,
  Notice,
  PageHeader,
  SectionTitle,
} from '../components/ui';
import { t } from '../i18n';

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
          <Award className="h-8 w-8 text-[var(--brand-text)]" aria-hidden />
          <div>
            <div className="text-xs text-text-secondary">{t('Your tier')}</div>
            <div className="text-2xl font-semibold">{t(tier.name)}</div>
          </div>
        </div>
        <div className="text-end">
          <div className="text-xs text-text-secondary">{t('Lifetime points')}</div>
          <div className="text-2xl font-semibold tabular-nums">{formatNumber(points, 0)}</div>
          <div className="text-xs text-text-muted">
            {t('{n} points a lot', { n: view.pointsPerLot })}
          </div>
        </div>
      </div>
      <div className="mt-4">
        <div
          className="h-2 overflow-hidden rounded-full bg-[var(--surface-raised)]"
          role="progressbar"
          aria-label={
            next ? t('Progress to {tier}', { tier: t(next.name) }) : t('Top tier reached')
          }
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
            ? t('{n} more points to {tier}.', {
                n: formatNumber(next.remaining, 0),
                tier: t(next.name),
              })
            : t('You are at the top tier.')}
        </p>
      </div>
      <ol className="mt-4 grid gap-2 sm:grid-cols-4" aria-label={t('Tiers')}>
        {tiers.map((step) => (
          <li
            key={step.id}
            aria-current={step.id === tier.id ? 'step' : undefined}
            className={cn(
              'rounded border px-3 py-2 text-sm',
              step.id === tier.id
                ? 'border-[var(--brand-primary)] font-medium'
                : 'border-[var(--border-default)] text-text-secondary',
            )}
          >
            <div>{t(step.name)}</div>
            <div className="text-xs text-text-muted">
              {step.min === 0
                ? t('From the start')
                : t('{n} points', { n: formatNumber(step.min, 0) })}
            </div>
          </li>
        ))}
      </ol>
    </Card>
  );
}

/** A tier's name in the current language (tier names are ours, not the server's words). */
function tierName(view: Enabled, id: string) {
  return t(view.tiers.find((step) => step.id === id)?.name ?? id);
}

/** A translated sentence with nodes in place of its {slots}. */
function fill(text: string, slots: Record<string, ReactNode>): ReactNode[] {
  return text
    .split(/\{(\w+)\}/)
    .map((part, i) =>
      i % 2 === 1 ? <Fragment key={i}>{slots[part] ?? `{${part}}`}</Fragment> : part,
    );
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
        <Gift className="h-5 w-5 text-[var(--brand-text)]" aria-hidden />
        {p.redeemed ? (
          <StatusPill status="completed" label="Taken" />
        ) : p.minTier ? (
          <span className="text-2xs text-text-muted">
            {t('{tier} and above', { tier: tierName(view, p.minTier) })}
          </span>
        ) : null}
      </div>
      <h3 dir="auto" className="font-semibold">
        {t(p.title)}
      </h3>
      <p dir="auto" className="mt-1 flex-1 text-sm text-text-secondary">
        {t(p.description)}
      </p>
      <div className="mt-3 text-lg font-semibold tabular-nums">
        {t('{amount} bonus', { amount: formatMoney(p.bonus) })}
      </div>
      <div className="mt-1 font-mono text-xs text-text-muted">
        {fill(t('Code {code}'), { code: <bdi dir="ltr">{p.code}</bdi> })}
      </div>
      {p.redeemed ? (
        <p className="mt-3 text-xs text-text-muted">
          {t('Taken {date} under terms version {version}', {
            date: formatDateTime(p.redeemedAt),
            version: p.termsVersion ?? '',
          })}{' '}
          · <bdi dir="ltr">{p.reference}</bdi>
        </p>
      ) : p.eligible ? (
        <Button type="button" variant="primary" size="md" className="mt-3" onClick={onTake}>
          {t('Take it')}
        </Button>
      ) : (
        <p dir="auto" className="mt-3 text-xs text-text-muted">
          {p.reasonTemplate
            ? serverText(p.reason ?? '', p.reasonTemplate, p.vars)
            : t(p.reason ?? '')}
        </p>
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
      <Field label={t('Have a code?')} htmlFor="promo-code">
        <Input
          id="promo-code"
          value={code}
          onChange={(e) => setCode(e.target.value)}
          maxLength={32}
          autoComplete="off"
          dir="ltr"
          className="h-9 w-40 text-sm uppercase"
        />
      </Field>
      <Button type="submit" size="md" disabled={!code.trim()}>
        {t('Apply')}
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
      title={promotion ? t(promotion.title) : t('Promotion {code}', { code })}
      titleId="promo-title"
      onClose={onClose}
      className="flex max-h-[85vh] max-w-2xl flex-col"
    >
      {redeem.isSuccess ? (
        <>
          <Notice tone="success" className="mt-3">
            {fill(
              t(
                '{amount} bonus credit was added to your bonus balance ({reference}). You accepted the Bonus and Promotion Terms version {version}.',
              ),
              {
                amount: formatMoney(redeem.data.bonus),
                reference: <bdi dir="ltr">{redeem.data.reference}</bdi>,
                version: <bdi dir="ltr">{redeem.data.termsVersion}</bdi>,
              },
            )}
          </Notice>
          <div className="mt-4 flex justify-end">
            <Button type="button" variant="primary" size="md" onClick={onClose}>
              {t('Done')}
            </Button>
          </div>
        </>
      ) : (
        <>
          <p className="mt-1 text-sm text-text-secondary">
            {promotion
              ? t('{amount} bonus credit, under these terms.', {
                  amount: formatMoney(promotion.bonus),
                })
              : fill(t('Code {code}, under these terms.'), {
                  code: <bdi dir="ltr">{code}</bdi>,
                })}{' '}
            {t('Bonus credit is kept apart from your own money.')}
          </p>
          <div className="mt-3 min-h-0 flex-1 overflow-y-auto rounded border border-[var(--border-default)] p-3 text-sm leading-relaxed">
            <h3 className="mb-2 font-semibold">
              {view.terms.title} · {t('version {version}', { version })}
            </h3>
            {text.isPending ? (
              <LoadingState label="Loading the terms…" />
            ) : text.isError ? (
              <ErrorNotice error={text.error} />
            ) : (
              agreementBlocks(text.data.text).map((block, i) =>
                block.kind === 'template' ? (
                  <Notice key={i} tone="info" className="mb-3">
                    <strong>{t('Template text.')}</strong> {block.text}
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
              {t('I have read and accept the {title}, version {version}.', {
                title: view.terms.title,
                version,
              })}
            </span>
          </label>
          {redeem.isError && <ErrorNotice error={redeem.error} className="mt-3" />}
          <div className="mt-4 flex justify-end gap-2">
            <Button type="button" size="md" onClick={onClose}>
              {t('Cancel')}
            </Button>
            <Button
              type="button"
              variant="primary"
              size="md"
              loading={redeem.isPending}
              disabled={!agreed || text.isPending || text.isError}
              onClick={() => redeem.mutate()}
            >
              {t('Accept and take it')}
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
    cell: (e) => {
      const detail = serverText(e.detail, e.detailTemplate, e.vars);
      return e.reason === 'trade' ? t('Trade: {detail}', { detail }) : detail;
    },
    csv: (e) => e.detail,
  },
  {
    key: 'points',
    header: 'Points',
    cell: (e) => (
      <span dir="ltr" className="font-medium text-[var(--positive)]">
        +{formatNumber(e.points, 0)}
      </span>
    ),
    sortValue: (e) => e.points,
    csv: (e) => e.points,
    align: 'end',
  },
];
