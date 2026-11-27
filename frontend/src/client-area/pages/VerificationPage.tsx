import { useState, type FormEvent } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, Check, ChevronDown, CircleUser, Clock } from 'lucide-react';
import { cn } from '@/components/ui/cn';
import { Button, ErrorState, Field, Input, LoadingState } from '@/components/ui/primitives';
import { TradingError } from '@/domain/common/errors';
import { COUNTRIES } from '@/features/auth/countries';
import type {
  ClientUser,
  KycDocument,
  SuitabilityForm,
  Verification,
  VerificationReview,
  VerificationStep,
} from '../api';
import {
  formatDateTime,
  formatMoney,
  paKeys,
  useClientAreaApi,
  useInvalidateVerification,
  useVerification,
} from '../hooks';
import { ROUTES, useLinkClick } from '../router';
import { Card, ErrorNotice, Notice, PageHeader, SectionTitle, Select } from '../components/ui';
import { errorMessage, errorReference } from '../components/format';
import { DocumentUpload } from '../components/DocumentUpload';
import { DocumentList } from '../components/kyc-documents';

const LEVELS = ['Not verified', 'Identity verified', 'Address verified', 'Fully verified'];

export default function VerificationPage() {
  const verification = useVerification();
  const [open, setOpen] = useState<string | null>(null);

  if (verification.isPending) return <LoadingState label="Loading verification…" />;
  if (verification.isError || !verification.data) {
    return (
      <ErrorState
        title="Could not load verification"
        description={verification.isError ? errorMessage(verification.error) : undefined}
        reference={errorReference(verification.error)}
        onRetry={() => void verification.refetch()}
      />
    );
  }
  const { user, verification: v } = verification.data;
  const current = v.steps.find((s) => s.status !== 'verified')?.id ?? null;
  const expanded = open ?? current;

  return (
    <>
      <PageHeader
        title="Verification"
        description="We are required to know who our clients are. Each level unlocks more of your account."
      />
      <SectionTitle>Account</SectionTitle>
      <div className="mb-8 grid gap-4 md:grid-cols-2">
        <Card className="flex items-center gap-4 p-5">
          <span
            className={cn(
              'flex h-14 w-14 shrink-0 items-center justify-center rounded-full border-4',
              v.verified
                ? 'border-[var(--positive)] text-[var(--positive)]'
                : 'border-[var(--border-strong)] text-text-secondary',
            )}
          >
            <CircleUser className="h-6 w-6" aria-hidden />
          </span>
          <div>
            <div className="text-xs text-text-secondary">Level {v.level} of 3</div>
            <div
              className={cn(
                'text-2xl font-semibold',
                v.verified
                  ? 'text-[var(--positive)]'
                  : v.level > 0
                    ? 'text-[var(--warning)]'
                    : 'text-[var(--negative)]',
              )}
            >
              {LEVELS[v.level] ?? 'Not verified'}
            </div>
            <div className="text-xs text-text-muted">
              {v.stepsComplete}/{v.stepsTotal} steps complete
            </div>
          </div>
        </Card>
        <Card className="p-5">
          <div className="text-xs text-text-secondary">Deposit limit</div>
          <div className="text-2xl font-semibold tabular-nums">
            {v.depositLimit === null ? 'Unlimited' : formatMoney(v.depositLimit)}
          </div>
          <div className="text-xs text-text-muted">
            {v.depositLimit === null
              ? 'Every deposit limit is lifted.'
              : v.depositLimit === 0
                ? 'Complete your profile to start depositing'
                : `${formatMoney(v.depositRemaining ?? 0)} remaining at this level`}
          </div>
        </Card>
      </div>

      <SectionTitle>Verification steps</SectionTitle>
      <Card className="divide-y divide-[var(--border-default)]">
        {v.steps.map((step, index) => {
          const isOpen = expanded === step.id;
          const locked =
            step.status !== 'verified' &&
            v.steps.slice(0, index).some((s) => s.status !== 'verified');
          const attention =
            step.status === 'unverified' &&
            (step.review?.status === 'rejected' || step.review?.status === 'expired');
          return (
            <div key={step.id}>
              <button
                type="button"
                onClick={() => setOpen(isOpen ? '' : step.id)}
                aria-expanded={isOpen}
                className="flex w-full items-center gap-4 px-5 py-4 text-left"
              >
                <StepBadge index={index + 1} status={step.status} locked={locked} />
                <span
                  className={cn(
                    'flex-1 text-base',
                    locked ? 'text-text-muted' : 'text-text-primary',
                  )}
                >
                  {step.title}
                </span>
                <StatusText status={step.status} attention={attention} />
                <ChevronDown
                  className={cn(
                    'h-4 w-4 text-text-secondary transition-transform',
                    isOpen && 'rotate-180',
                  )}
                  aria-hidden
                />
              </button>
              {isOpen && (
                <div className="px-5 pb-6 sm:pl-[4.25rem]">
                  {step.id === 'profile' && (
                    <ProfileStep step={step} email={user.email} phone={user.phone} />
                  )}
                  {step.id === 'identity' && (
                    <IdentityStep step={step} locked={locked} verification={v} />
                  )}
                  {step.id === 'address' && (
                    <AddressStep step={step} locked={locked} defaults={user} verification={v} />
                  )}
                  {step.id === 'suitability' && (
                    <SuitabilityStep step={step} locked={locked} user={user} />
                  )}
                </div>
              )}
            </div>
          );
        })}
      </Card>
    </>
  );
}

function StepBadge({ index, status, locked }: { index: number; status: string; locked: boolean }) {
  return (
    <span
      className={cn(
        'flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold',
        status === 'verified'
          ? 'bg-[var(--positive)] text-white'
          : status === 'pending'
            ? 'bg-[var(--warning)] text-white'
            : locked
              ? 'bg-[var(--surface-raised)] text-text-muted'
              : 'bg-[var(--brand-primary)] text-[var(--brand-primary-contrast)]',
      )}
    >
      {status === 'verified' ? (
        <Check className="h-4 w-4" aria-hidden />
      ) : status === 'pending' ? (
        <Clock className="h-4 w-4" aria-hidden />
      ) : (
        index
      )}
    </span>
  );
}

function StatusText({ status, attention }: { status: string; attention: boolean }) {
  if (status === 'verified')
    return <span className="text-xs font-medium text-[var(--positive)]">Verified</span>;
  if (status === 'pending')
    return <span className="text-xs font-medium text-[var(--warning)]">In review</span>;
  if (attention)
    return <span className="text-xs font-medium text-[var(--negative)]">Action needed</span>;
  return null;
}

function Unlocks({ items }: { items: string[] }) {
  return (
    <div className="mt-4">
      <div className="text-xs text-text-secondary">Features and limits</div>
      <ul className="mt-1 space-y-0.5 text-sm">
        {items.map((item) => (
          <li key={item} className="flex items-center gap-2">
            <span className="h-1 w-1 rounded-full bg-text-muted" aria-hidden />
            {item}
          </li>
        ))}
      </ul>
    </div>
  );
}

function Locked({ step }: { step: VerificationStep }) {
  return (
    <>
      <p className="text-sm text-text-secondary">Complete the previous steps first.</p>
      <Unlocks items={step.unlocks} />
    </>
  );
}

/** What happened to the last submission: in review, approved, or why not. */
function ReviewState({
  step,
  review,
  verifiedText,
}: {
  step: VerificationStep;
  review: VerificationReview | null | undefined;
  verifiedText: string;
}) {
  if (step.status === 'pending') {
    return (
      <Notice tone="info">
        We are checking what you sent.{' '}
        {review?.dueAt
          ? `On this demo platform it is approved automatically by ${formatDateTime(review.dueAt)}.`
          : 'Our team usually decides within one working day.'}{' '}
        This page updates by itself, and you will get a notification.
      </Notice>
    );
  }
  if (step.status === 'verified') {
    return (
      <Notice tone="success">
        {verifiedText}
        {review?.expiresAt && (
          <span className="block text-xs text-text-secondary">
            Your document is valid until {formatDateTime(review.expiresAt)}. Upload a new one before
            then to stay verified.
          </span>
        )}
      </Notice>
    );
  }
  if (review?.status === 'rejected') {
    return (
      <Notice tone="error">
        What you sent was not accepted: {review.reason || 'no reason was given.'} Please send it
        again below.
      </Notice>
    );
  }
  if (review?.status === 'expired') {
    return (
      <Notice tone="error">
        {review.reason || 'Your document has expired.'} Upload a document that is still valid.
      </Notice>
    );
  }
  return null;
}

function SubmittedDocuments({ review }: { review: VerificationReview | null | undefined }) {
  if (!review || review.documents.length === 0) return null;
  return (
    <div className="mt-4">
      <div className="mb-1 text-xs text-text-secondary">
        Sent {formatDateTime(review.submittedAt)}
      </div>
      <DocumentList documents={review.documents} />
    </div>
  );
}

function ProfileStep({
  step,
  email,
  phone,
}: {
  step: VerificationStep;
  email: string;
  phone: string;
}) {
  const goProfile = useLinkClick(ROUTES.profile);
  const missing = step.missing ?? [];
  const items = [
    { label: maskEmail(email), done: true },
    { label: phone ? phone : 'Phone number', done: !missing.includes('phone') },
    { label: 'Add profile information', done: !missing.some((m) => m !== 'phone') },
  ];
  return (
    <>
      <div className="text-xs text-text-secondary">Required to confirm</div>
      <ul className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-sm">
        {items.map((item) => (
          <li key={item.label} className="flex items-center gap-1.5">
            {item.done ? (
              <Check className="h-3.5 w-3.5 text-[var(--positive)]" aria-hidden />
            ) : (
              <span className="h-1 w-1 rounded-full bg-text-muted" aria-hidden />
            )}
            <span className={item.done ? 'text-text-secondary' : ''}>{item.label}</span>
          </li>
        ))}
      </ul>
      <Unlocks items={step.unlocks} />
      {step.status !== 'verified' && (
        <a
          href={ROUTES.profile}
          onClick={goProfile}
          className="mt-5 inline-flex h-11 items-center rounded bg-[var(--brand-primary)] px-5 text-sm font-medium text-[var(--brand-primary-contrast)] hover:brightness-110"
        >
          Complete now
        </a>
      )}
    </>
  );
}

function maskEmail(email: string): string {
  const [user = '', domain = ''] = email.split('@');
  if (user.length <= 2) return `${user[0] ?? ''}***@${domain}`;
  return `${user[0]}****${user[user.length - 1]}@${domain}`;
}

/** Puts a submission's answer in the cache and re-reads what it changed. */
function useSubmitted() {
  const queryClient = useQueryClient();
  const invalidate = useInvalidateVerification();
  return (data: { user: ClientUser; verification: Verification }) => {
    queryClient.setQueryData(paKeys.verification, data);
    void invalidate();
  };
}

const DOCUMENT_TYPES = [
  { value: 'passport', label: 'Passport' },
  { value: 'id_card', label: 'National ID card' },
  { value: 'driving_licence', label: 'Driving licence' },
];

function IdentityStep({
  step,
  locked,
  verification,
}: {
  step: VerificationStep;
  locked: boolean;
  verification: Verification;
}) {
  const api = useClientAreaApi();
  const submitted = useSubmitted();
  const previous = step.submitted ?? {};
  const [documentType, setDocumentType] = useState(previous.documentType || 'passport');
  const [documentNumber, setDocumentNumber] = useState('');
  const [dateOfBirth, setDateOfBirth] = useState(previous.dateOfBirth || '');
  const [expiryDate, setExpiryDate] = useState('');
  const [front, setFront] = useState<KycDocument | null>(null);
  const [back, setBack] = useState<KycDocument | null>(null);
  const [selfie, setSelfie] = useState<KycDocument | null>(null);
  const passport = documentType === 'passport';
  const submit = useMutation({
    mutationFn: () =>
      api.submitIdentity({
        documentType,
        documentNumber,
        dateOfBirth,
        expiryDate,
        documents: {
          front: front?.id ?? 0,
          ...(passport || !back ? {} : { back: back.id }),
          selfie: selfie?.id ?? 0,
        },
      }),
    onSuccess: submitted,
  });

  if (step.status === 'verified' || step.status === 'pending') {
    return (
      <>
        <ReviewState step={step} review={step.review} verifiedText="Your identity is verified." />
        <dl className="mt-4 grid gap-x-6 gap-y-1 text-sm sm:grid-cols-3">
          <Detail
            label="Document"
            value={DOCUMENT_TYPES.find((d) => d.value === previous.documentType)?.label ?? '—'}
          />
          <Detail label="Number" value={previous.documentNumber || '—'} />
          <Detail label="Date of birth" value={previous.dateOfBirth || '—'} />
        </dl>
        <SubmittedDocuments review={step.review} />
        <Unlocks items={step.unlocks} />
      </>
    );
  }
  if (locked) return <Locked step={step} />;
  const ready = front && selfie && (passport || back);
  const today = new Date().toISOString().slice(0, 10);
  return (
    <form
      onSubmit={(event: FormEvent) => {
        event.preventDefault();
        submit.mutate();
      }}
      className="max-w-2xl space-y-4"
    >
      <ReviewState step={step} review={step.review} verifiedText="" />
      <p className="text-sm text-text-secondary">
        Send a government-issued identity document that is still valid, and a selfie of you holding
        it. Make sure every corner is in the picture and the text is sharp.
      </p>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Document type" htmlFor="id-type">
          <Select
            id="id-type"
            value={documentType}
            onChange={(e) => setDocumentType(e.target.value)}
          >
            {DOCUMENT_TYPES.map((d) => (
              <option key={d.value} value={d.value}>
                {d.label}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Document number" htmlFor="id-number">
          <Input
            id="id-number"
            value={documentNumber}
            onChange={(e) => setDocumentNumber(e.target.value)}
            className="h-9 text-sm"
            autoComplete="off"
            required
            minLength={4}
            maxLength={32}
          />
        </Field>
        <Field label="Date of birth" htmlFor="id-dob" hint="You must be at least 18.">
          <Input
            id="id-dob"
            type="date"
            value={dateOfBirth}
            onChange={(e) => setDateOfBirth(e.target.value)}
            className="h-9 text-sm"
            autoComplete="bday"
            max={today}
            required
          />
        </Field>
        <Field label="Expiry date" htmlFor="id-expiry" hint="As printed on the document.">
          <Input
            id="id-expiry"
            type="date"
            value={expiryDate}
            onChange={(e) => setExpiryDate(e.target.value)}
            className="h-9 text-sm"
            min={today}
            required
          />
        </Field>
      </div>
      <div className="grid gap-3">
        <DocumentUpload
          kind="id_front"
          label={passport ? 'Photo page of your passport' : 'Front of the document'}
          pdfAllowed
          value={front}
          onChange={setFront}
        />
        {!passport && (
          <DocumentUpload
            kind="id_back"
            label="Back of the document"
            pdfAllowed
            value={back}
            onChange={setBack}
          />
        )}
        <DocumentUpload
          kind="selfie"
          label="Selfie holding the document"
          hint="A photo of your face next to the document, JPEG or PNG"
          pdfAllowed={false}
          value={selfie}
          onChange={setSelfie}
        />
      </div>
      {submit.isError && <ErrorNotice error={submit.error} />}
      <AutoReviewNote verification={verification} />
      <Unlocks items={step.unlocks} />
      <Button
        type="submit"
        variant="primary"
        size="lg"
        loading={submit.isPending}
        disabled={!ready}
      >
        Send for review
      </Button>
    </form>
  );
}

function AutoReviewNote({ verification }: { verification: Verification }) {
  if (verification.autoReviewSeconds <= 0) return null;
  return (
    <p className="text-xs text-text-muted">
      This is a demo platform: what you send is approved automatically after about{' '}
      {verification.autoReviewSeconds} seconds unless our team decides first.
    </p>
  );
}

function AddressStep({
  step,
  locked,
  defaults,
  verification,
}: {
  step: VerificationStep;
  locked: boolean;
  defaults: { address: string; city: string; postalCode: string; country: string };
  verification: Verification;
}) {
  const api = useClientAreaApi();
  const submitted = useSubmitted();
  const [address, setAddress] = useState(defaults.address);
  const [city, setCity] = useState(defaults.city);
  const [postalCode, setPostalCode] = useState(defaults.postalCode);
  const [country, setCountry] = useState(defaults.country);
  const [proof, setProof] = useState<KycDocument | null>(null);
  const submit = useMutation({
    mutationFn: () =>
      api.submitAddress({
        address,
        city,
        postalCode,
        country,
        documents: { proof: proof?.id ?? 0 },
      }),
    onSuccess: submitted,
  });

  if (step.status === 'verified' || step.status === 'pending') {
    const s = step.submitted ?? {};
    return (
      <>
        <ReviewState
          step={step}
          review={step.review}
          verifiedText="Your residential address is verified."
        />
        <dl className="mt-4 grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
          <Detail label="Address" value={s.address || '—'} />
          <Detail label="City" value={s.city || '—'} />
          <Detail label="Postal code" value={s.postalCode || '—'} />
          <Detail
            label="Country"
            value={COUNTRIES.find((c) => c.code === s.country)?.name ?? s.country ?? '—'}
          />
        </dl>
        <SubmittedDocuments review={step.review} />
        <Unlocks items={step.unlocks} />
      </>
    );
  }
  if (locked) return <Locked step={step} />;
  return (
    <form
      onSubmit={(event: FormEvent) => {
        event.preventDefault();
        submit.mutate();
      }}
      className="max-w-2xl space-y-4"
    >
      <ReviewState step={step} review={step.review} verifiedText="" />
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Street address" htmlFor="addr-line" className="sm:col-span-2">
          <Input
            id="addr-line"
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            className="h-9 text-sm"
            autoComplete="street-address"
            required
            minLength={3}
            maxLength={160}
          />
        </Field>
        <Field label="City" htmlFor="addr-city">
          <Input
            id="addr-city"
            value={city}
            onChange={(e) => setCity(e.target.value)}
            className="h-9 text-sm"
            autoComplete="address-level2"
            required
            maxLength={80}
          />
        </Field>
        <Field label="Postal code" htmlFor="addr-postal">
          <Input
            id="addr-postal"
            value={postalCode}
            onChange={(e) => setPostalCode(e.target.value)}
            className="h-9 text-sm"
            autoComplete="postal-code"
            required
          />
        </Field>
        <Field label="Country" htmlFor="addr-country">
          <Select
            id="addr-country"
            value={country}
            onChange={(e) => setCountry(e.target.value)}
            autoComplete="country"
            required
          >
            <option value="">—</option>
            {COUNTRIES.map((c) => (
              <option key={c.code} value={c.code}>
                {c.name}
              </option>
            ))}
          </Select>
        </Field>
      </div>
      <DocumentUpload
        kind="proof_of_address"
        label="Proof of address"
        hint="A utility bill or bank statement from the last 3 months, in your name"
        pdfAllowed
        value={proof}
        onChange={setProof}
      />
      {submit.isError && <ErrorNotice error={submit.error} />}
      <AutoReviewNote verification={verification} />
      <Unlocks items={step.unlocks} />
      <Button
        type="submit"
        variant="primary"
        size="lg"
        loading={submit.isPending}
        disabled={!proof}
      >
        Send for review
      </Button>
    </form>
  );
}

function SuitabilityStep({
  step,
  locked,
  user,
}: {
  step: VerificationStep;
  locked: boolean;
  user: ClientUser;
}) {
  if (step.status === 'verified') {
    const review = step.review;
    return (
      <>
        <Notice tone="success">Your experience and tax details are on file.</Notice>
        <dl className="mt-4 grid gap-x-6 gap-y-1 text-sm sm:grid-cols-3">
          <Detail
            label="Assessment"
            value={review?.appropriate ? 'Appropriate' : 'Risk warning acknowledged'}
          />
          <Detail
            label="Tax residence"
            value={
              COUNTRIES.find((c) => c.code === review?.taxResidence)?.name ??
              review?.taxResidence ??
              '—'
            }
          />
          <Detail label="Tax number" value={review?.tin ?? 'Not given'} />
        </dl>
        <Unlocks items={step.unlocks} />
      </>
    );
  }
  if (locked || !step.form) return <Locked step={step} />;
  return <SuitabilityQuestionnaire step={step} form={step.form} user={user} />;
}

function SuitabilityQuestionnaire({
  step,
  form,
  user,
}: {
  step: VerificationStep;
  form: SuitabilityForm;
  user: ClientUser;
}) {
  const api = useClientAreaApi();
  const submitted = useSubmitted();
  const [profile, setProfile] = useState<Record<string, string>>({});
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [taxResidence, setTaxResidence] = useState(user.country || '');
  const [tin, setTin] = useState('');
  const [noTinReason, setNoTinReason] = useState('');
  const [usPerson, setUsPerson] = useState(false);
  const [declaration, setDeclaration] = useState(false);
  const submit = useMutation({
    mutationFn: (acceptRisk: boolean) =>
      api.submitSuitability({
        profile,
        answers,
        taxResidence,
        tin: tin.trim(),
        noTinReason: tin.trim() ? '' : noTinReason,
        usPerson,
        declaration,
        acceptRisk,
      }),
    onSuccess: submitted,
  });
  const riskWarning =
    submit.error instanceof TradingError && submit.error.code === 'risk_ack_required'
      ? submit.error.message
      : null;

  return (
    <form
      onSubmit={(event: FormEvent) => {
        event.preventDefault();
        submit.mutate(false);
      }}
      className="max-w-2xl space-y-6"
    >
      <p className="text-sm text-text-secondary">
        The law asks us to check that leveraged trading is appropriate for you and to record where
        you pay tax. Your answers are kept private.
      </p>

      <fieldset className="space-y-3">
        <legend className="mb-2 text-sm font-semibold">About you</legend>
        <div className="grid gap-3 sm:grid-cols-2">
          {form.profile.map((field) => (
            <Field key={field.id} label={field.label} htmlFor={`sp-${field.id}`}>
              <Select
                id={`sp-${field.id}`}
                value={profile[field.id] ?? ''}
                onChange={(e) => setProfile((p) => ({ ...p, [field.id]: e.target.value }))}
                required
              >
                <option value="" disabled>
                  Choose…
                </option>
                {field.choices.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </Select>
            </Field>
          ))}
        </div>
      </fieldset>

      <div className="space-y-4">
        <div className="text-sm font-semibold">What you know about leveraged trading</div>
        {form.questions.map((q, index) => (
          <fieldset key={q.id}>
            <legend className="mb-1.5 text-sm">
              {index + 1}. {q.text}
            </legend>
            <div className="flex flex-wrap gap-x-5 gap-y-1">
              {q.choices.map((c) => (
                <label key={c.value} className="flex min-h-6 items-center gap-2 text-sm">
                  <input
                    type="radio"
                    name={`q-${q.id}`}
                    value={c.value}
                    checked={answers[q.id] === c.value}
                    onChange={() => setAnswers((a) => ({ ...a, [q.id]: c.value }))}
                    required
                  />
                  {c.label}
                </label>
              ))}
            </div>
          </fieldset>
        ))}
      </div>

      <fieldset className="space-y-3">
        <legend className="mb-2 text-sm font-semibold">Tax residence (CRS and FATCA)</legend>
        <label className="flex items-start gap-2 text-sm">
          <input
            type="checkbox"
            className="mt-1"
            checked={usPerson}
            onChange={(e) => setUsPerson(e.target.checked)}
          />
          I am a US citizen or a US tax resident.
        </label>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Country of tax residence" htmlFor="sp-tax">
            <Select
              id="sp-tax"
              value={taxResidence}
              onChange={(e) => setTaxResidence(e.target.value)}
              required
            >
              <option value="">—</option>
              {COUNTRIES.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field
            label={usPerson ? 'SSN or ITIN' : 'Tax identification number'}
            htmlFor="sp-tin"
            hint={usPerson ? '9 digits.' : 'Leave empty if you do not have one.'}
          >
            <Input
              id="sp-tin"
              value={tin}
              onChange={(e) => setTin(e.target.value)}
              className="h-9 text-sm"
              autoComplete="off"
              required={usPerson}
              maxLength={30}
            />
          </Field>
          {!tin.trim() && !usPerson && (
            <Field label="Why there is no number" htmlFor="sp-notin" className="sm:col-span-2">
              <Select
                id="sp-notin"
                value={noTinReason}
                onChange={(e) => setNoTinReason(e.target.value)}
                required
              >
                <option value="" disabled>
                  Choose…
                </option>
                {form.noTinReasons.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </Select>
            </Field>
          )}
        </div>
        <label className="flex items-start gap-2 text-sm">
          <input
            type="checkbox"
            className="mt-1"
            checked={declaration}
            onChange={(e) => setDeclaration(e.target.checked)}
            required
          />
          I declare that this tax information is true and complete, and I will tell you within 30
          days if it changes.
        </label>
      </fieldset>

      {riskWarning ? (
        <RiskWarning
          text={riskWarning}
          pending={submit.isPending}
          onAccept={() => submit.mutate(true)}
          onBack={() => submit.reset()}
        />
      ) : (
        submit.isError && <ErrorNotice error={submit.error} />
      )}
      <Unlocks items={step.unlocks} />
      {!riskWarning && (
        <Button type="submit" variant="primary" size="lg" loading={submit.isPending}>
          Submit answers
        </Button>
      )}
    </form>
  );
}

function RiskWarning({
  text,
  pending,
  onAccept,
  onBack,
}: {
  text: string;
  pending: boolean;
  onAccept: () => void;
  onBack: () => void;
}) {
  return (
    <div
      role="alert"
      className="rounded border border-[var(--warning)] bg-[rgba(var(--warning-rgb),0.08)] p-4 text-sm"
    >
      <div className="mb-2 flex items-center gap-2 font-semibold">
        <AlertTriangle className="h-4 w-4 text-[var(--warning)]" aria-hidden />
        Leveraged trading may not be appropriate for you
      </div>
      <p>{text}</p>
      <p className="mt-2 text-text-secondary">
        You may change your answers, or go on knowing the risk. Going on is recorded with your
        answers.
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button type="button" size="md" onClick={onBack}>
          Change my answers
        </Button>
        <Button type="button" variant="primary" size="md" loading={pending} onClick={onAccept}>
          I understand the risk, continue
        </Button>
      </div>
    </div>
  );
}

function Detail({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-xs text-text-secondary">{label}</dt>
      <dd className="font-medium">{value}</dd>
    </div>
  );
}
