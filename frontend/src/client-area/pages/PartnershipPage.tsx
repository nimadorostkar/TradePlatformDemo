import { useEffect, useState, type FormEvent } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Check, Copy, Handshake } from 'lucide-react';
import { Button, ErrorState, Field, Input, LoadingState } from '@/components/ui/primitives';
import type { Partner, PartnerRebate, PartnerView, ReferredClient } from '../api';
import { formatDateTime, formatMoney, paKeys, useClientAreaApi, usePartners } from '../hooks';
import { ROUTES, useLinkClick } from '../router';
import { DataTable, type Column } from '../components/DataTable';
import { StatusPill } from '../components/status';
import { errorMessage, errorReference } from '../components/format';
import {
  Card,
  ErrorNotice,
  Notice,
  PageHeader,
  Row,
  SectionTitle,
  Select,
  Stat,
} from '../components/ui';

/**
 * The partner programme. A fully verified client applies; once staff
 * approve, they get a referral link. Clients who register through it are
 * theirs, and every lot those clients trade on a live account earns a
 * rebate, paid to the partner's wallet or a live account of theirs.
 * Referred clients are shown masked.
 */
export default function PartnershipPage() {
  const view = usePartners();
  return (
    <>
      <PageHeader
        title="Partnership"
        description="Introduce clients to XFIV and earn a rebate on every lot they trade."
      />
      {view.isPending && <LoadingState label="Loading the partner programme…" />}
      {view.isError && (
        <ErrorState
          title="Could not load the partner programme"
          description={errorMessage(view.error)}
          reference={errorReference(view.error)}
          onRetry={() => void view.refetch()}
        />
      )}
      {view.data && <Programme view={view.data} />}
    </>
  );
}

function Programme({ view }: { view: PartnerView }) {
  const partner = view.partner;
  if (partner?.status === 'approved') return <PartnerDashboard view={view} partner={partner} />;
  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
      <div className="min-w-0 space-y-4">
        {partner?.status === 'pending' && <Pending partner={partner} />}
        {partner?.status === 'rejected' && (
          <Notice tone="error">
            <p className="font-medium">Your application was not approved.</p>
            {partner.reason && <p className="mt-1">{partner.reason}</p>}
            <p className="mt-1">You can apply again below.</p>
          </Notice>
        )}
        {partner?.status !== 'pending' &&
          (view.programme.eligible ? <ApplyForm previous={partner} /> : <VerifyFirst />)}
      </div>
      <HowItWorks view={view} />
    </div>
  );
}

function HowItWorks({ view }: { view: PartnerView }) {
  const { rebatePerLot, minimumPayout, currency } = view.programme;
  return (
    <Card className="h-fit p-5">
      <div className="mb-3 flex items-center gap-2">
        <Handshake className="h-4 w-4 text-[var(--brand-primary)]" aria-hidden />
        <h2 className="font-semibold">How it works</h2>
      </div>
      <ol className="list-decimal space-y-2 ps-5 text-sm text-text-secondary">
        <li>Apply below. The team reviews every application.</li>
        <li>Once approved, share your referral link.</li>
        <li>Clients who register through it are yours. The first link they use counts.</li>
        <li>
          You earn {formatMoney(rebatePerLot, currency)} for every lot they trade on a live account.
          Demo trades do not count.
        </li>
        <li>
          Rebates are paid automatically once they reach {formatMoney(minimumPayout, currency)}.
        </li>
      </ol>
    </Card>
  );
}

function VerifyFirst() {
  const onClick = useLinkClick(ROUTES.verification);
  return (
    <Card className="p-5">
      <SectionTitle>Apply to become a partner</SectionTitle>
      <p className="text-sm text-text-secondary">
        Partners must be fully verified: identity, address, and the questionnaire with your tax
        details.
      </p>
      <a
        href={ROUTES.verification}
        onClick={onClick}
        className="mt-3 inline-block text-sm font-medium text-[var(--brand-primary)] underline"
      >
        Complete verification
      </a>
    </Card>
  );
}

function Pending({ partner }: { partner: Partner }) {
  return (
    <Card className="p-5">
      <div className="mb-3 flex items-center justify-between gap-3">
        <SectionTitle>Your application</SectionTitle>
        <StatusPill status="pending" label="In review" />
      </div>
      <div className="space-y-2">
        <Row label="Sent" value={formatDateTime(partner.appliedAt)} />
        {partner.website && <Row label="Website" value={partner.website} />}
      </div>
      <p className="mt-3 text-sm text-text-secondary">
        We will let you know the decision in your notifications.
      </p>
    </Card>
  );
}

const TEXTAREA =
  'w-full rounded border border-[var(--border-default)] bg-[var(--background-primary)] px-3 py-2 text-sm focus-visible:outline-2 focus-visible:outline-[var(--focus-ring)]';

function ApplyForm({ previous }: { previous: Partner | null }) {
  const api = useClientAreaApi();
  const queryClient = useQueryClient();
  const [website, setWebsite] = useState(previous?.website ?? '');
  const [promotion, setPromotion] = useState(previous?.promotion ?? '');
  const [audience, setAudience] = useState(previous?.audience ?? '');
  const apply = useMutation({
    mutationFn: () =>
      api.applyAsPartner({
        website: website.trim(),
        promotion: promotion.trim(),
        audience: audience.trim(),
      }),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: paKeys.partners }),
  });
  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    apply.mutate();
  };
  return (
    <Card as="form" onSubmit={onSubmit} className="space-y-4 p-5">
      <SectionTitle>Apply to become a partner</SectionTitle>
      <Field
        label="Website or channel (optional)"
        htmlFor="ib-website"
        hint="The full address, like https://example.com."
      >
        <Input
          id="ib-website"
          type="url"
          value={website}
          onChange={(e) => setWebsite(e.target.value)}
          maxLength={200}
          className="h-9 text-sm"
        />
      </Field>
      <Field label="How will you introduce clients?" htmlFor="ib-promotion">
        <textarea
          id="ib-promotion"
          value={promotion}
          onChange={(e) => setPromotion(e.target.value)}
          required
          maxLength={500}
          rows={3}
          className={TEXTAREA}
        />
      </Field>
      <Field
        label="Who is your audience?"
        htmlFor="ib-audience"
        hint="For example, where they live and how much they trade."
      >
        <textarea
          id="ib-audience"
          value={audience}
          onChange={(e) => setAudience(e.target.value)}
          required
          maxLength={500}
          rows={3}
          className={TEXTAREA}
        />
      </Field>
      {apply.isError && <ErrorNotice error={apply.error} />}
      <Button
        type="submit"
        variant="primary"
        size="md"
        loading={apply.isPending}
        disabled={!promotion.trim() || !audience.trim()}
      >
        Send application
      </Button>
    </Card>
  );
}

function PartnerDashboard({ view, partner }: { view: PartnerView; partner: Partner }) {
  const stats = view.stats;
  const currency = view.programme.currency;
  return (
    <div className="space-y-6">
      <ReferralLink partner={partner} />
      {stats && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Card className="p-5">
            <Stat
              label="Referred clients"
              value={stats.referred}
              hint={`${stats.trading} trading on a live account`}
            />
          </Card>
          <Card className="p-5">
            <Stat
              label="Lots traded"
              value={stats.lots.toLocaleString(undefined, { maximumFractionDigits: 2 })}
            />
          </Card>
          <Card className="p-5">
            <Stat
              label="Earned"
              value={formatMoney(stats.earned, currency)}
              hint={`${formatMoney(view.programme.rebatePerLot, currency)} a lot`}
            />
          </Card>
          <Card className="p-5">
            <Stat
              label="Waiting to be paid"
              value={formatMoney(stats.unpaid, currency)}
              tone={stats.unpaid > 0 ? undefined : 'muted'}
              hint={`Paid from ${formatMoney(view.programme.minimumPayout, currency)}; ${formatMoney(stats.paid, currency)} paid so far`}
            />
          </Card>
        </div>
      )}
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0 space-y-6">
          <section>
            <SectionTitle>Referred clients</SectionTitle>
            <DataTable
              rows={view.referrals}
              columns={REFERRAL_COLUMNS}
              rowKey={(r) => `${r.email}-${r.joinedAt}`}
              emptyText="No one has registered through your link yet."
              exportName="referred-clients"
              caption="Referred clients"
              initialSort={{ key: 'joined', direction: 'desc' }}
            />
          </section>
          <section>
            <SectionTitle>Rebates</SectionTitle>
            <DataTable
              rows={view.rebates}
              columns={REBATE_COLUMNS}
              rowKey={(r) => String(r.id)}
              emptyText="Rebates appear here when your clients close trades on live accounts."
              exportName="partner-rebates"
              caption="Partner rebates"
              initialSort={{ key: 'date', direction: 'desc' }}
            />
          </section>
        </div>
        <Payout partner={partner} options={view.payoutOptions ?? []} />
      </div>
    </div>
  );
}

function ReferralLink({ partner }: { partner: Partner }) {
  const [copied, setCopied] = useState<'link' | 'code' | null>(null);
  useEffect(() => {
    if (!copied) return;
    const t = window.setTimeout(() => setCopied(null), 1_500);
    return () => window.clearTimeout(t);
  }, [copied]);
  const copy = (what: 'link' | 'code', value: string) =>
    void navigator.clipboard?.writeText(value).then(() => setCopied(what));
  const link = partner.link ?? '';
  const code = partner.code ?? '';
  return (
    <Card className="p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <SectionTitle>Your referral link</SectionTitle>
        <StatusPill status="active" label="Approved partner" />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <code className="min-w-0 flex-1 truncate rounded border border-[var(--border-default)] bg-[var(--background-primary)] px-3 py-2 text-sm">
          {link}
        </code>
        <Button type="button" size="md" onClick={() => copy('link', link)}>
          {copied === 'link' ? (
            <Check className="h-4 w-4" aria-hidden />
          ) : (
            <Copy className="h-4 w-4" aria-hidden />
          )}
          {copied === 'link' ? 'Copied' : 'Copy link'}
        </Button>
      </div>
      <p className="mt-3 text-sm text-text-secondary">
        Your code is{' '}
        <button
          type="button"
          onClick={() => copy('code', code)}
          className="font-mono font-semibold text-text-primary underline decoration-dotted"
          aria-label={copied === 'code' ? 'Code copied' : `Copy code ${code}`}
        >
          {code}
        </button>
        {copied === 'code' ? ' (copied)' : ''}. A client who registers within 30 days of opening
        your link is yours.
      </p>
    </Card>
  );
}

function Payout({
  partner,
  options,
}: {
  partner: Partner;
  options: Array<{ value: string; label: string }>;
}) {
  const api = useClientAreaApi();
  const queryClient = useQueryClient();
  const [payout, setPayout] = useState(partner.payout);
  useEffect(() => setPayout(partner.payout), [partner.payout]);
  const save = useMutation({
    mutationFn: () => api.setPartnerPayout(payout),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: paKeys.partners }),
  });
  return (
    <Card
      as="form"
      onSubmit={(event) => {
        event.preventDefault();
        save.mutate();
      }}
      className="h-fit space-y-3 p-5"
    >
      <SectionTitle>Where rebates are paid</SectionTitle>
      <label className="block text-sm">
        <span className="mb-1 block text-xs text-text-secondary">Pay my rebates to</span>
        <Select
          value={payout}
          onChange={(e) => {
            setPayout(e.target.value);
            save.reset();
          }}
        >
          {options.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </Select>
      </label>
      <p className="text-xs text-text-muted">
        Only your wallet or your own live accounts. Changing this asks you to confirm it is you.
      </p>
      {save.isError && <ErrorNotice error={save.error} />}
      {save.isSuccess && (
        <Notice tone="success">Saved. New rebates go to your {save.data.payoutLabel}.</Notice>
      )}
      <Button type="submit" size="md" loading={save.isPending} disabled={payout === partner.payout}>
        Save
      </Button>
    </Card>
  );
}

const lotsText = (n: number) => n.toLocaleString(undefined, { maximumFractionDigits: 2 });

const REFERRAL_COLUMNS: Column<ReferredClient>[] = [
  {
    key: 'client',
    header: 'Client',
    cell: (r) => (
      <span>
        <span className="font-medium">{r.client}</span>{' '}
        <span className="text-text-muted">{r.email}</span>
      </span>
    ),
    csv: (r) => `${r.client} ${r.email}`,
  },
  {
    key: 'joined',
    header: 'Joined',
    cell: (r) => (
      <span className="whitespace-nowrap text-text-secondary">{formatDateTime(r.joinedAt)}</span>
    ),
    sortValue: (r) => Date.parse(r.joinedAt) || 0,
    csv: (r) => r.joinedAt,
  },
  {
    key: 'trades',
    header: 'Trades',
    cell: (r) => r.trades,
    sortValue: (r) => r.trades,
    csv: (r) => r.trades,
    align: 'end',
  },
  {
    key: 'lots',
    header: 'Lots',
    cell: (r) => lotsText(r.lots),
    sortValue: (r) => r.lots,
    csv: (r) => r.lots,
    align: 'end',
  },
  {
    key: 'earned',
    header: 'Earned',
    cell: (r) => formatMoney(r.earned),
    sortValue: (r) => r.earned,
    csv: (r) => r.earned.toFixed(2),
    align: 'end',
  },
];

const REBATE_COLUMNS: Column<PartnerRebate>[] = [
  {
    key: 'date',
    header: 'Date',
    cell: (r) => (
      <span className="whitespace-nowrap text-text-secondary">{formatDateTime(r.createdAt)}</span>
    ),
    sortValue: (r) => Date.parse(r.createdAt) || 0,
    csv: (r) => r.createdAt,
  },
  { key: 'client', header: 'Client', cell: (r) => r.client, csv: (r) => r.client },
  {
    key: 'trade',
    header: 'Trade',
    cell: (r) => `${r.symbol} · ${lotsText(r.lots)} lot`,
    csv: (r) => `${r.symbol} ${r.lots}`,
  },
  {
    key: 'amount',
    header: 'Rebate',
    cell: (r) => formatMoney(r.amount),
    sortValue: (r) => r.amount,
    csv: (r) => r.amount.toFixed(2),
    align: 'end',
  },
  {
    key: 'status',
    header: 'Status',
    cell: (r) =>
      r.status === 'paid' ? (
        <span className="inline-flex items-center gap-2">
          <StatusPill status="completed" label="Paid" />
          <span className="font-mono text-2xs text-text-muted">{r.reference}</span>
        </span>
      ) : (
        <StatusPill status="pending" label="Waiting" />
      ),
    csv: (r) => (r.status === 'paid' ? `paid ${r.reference}` : 'waiting'),
  },
];
