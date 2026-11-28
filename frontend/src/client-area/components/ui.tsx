import {
  forwardRef,
  type ComponentType,
  type FormEvent,
  type ReactNode,
  type SelectHTMLAttributes,
} from 'react';
import { AlertCircle, CheckCircle2 } from 'lucide-react';
import { cn } from '@/components/ui/cn';
import {
  EmptyState as BaseEmptyState,
  ErrorState as BaseErrorState,
  LoadingState as BaseLoadingState,
} from '@/components/ui/primitives';
import type { ClientAccount } from '../api';
import { accountLabel, errorMessage, errorReference } from './format';
import { t, tNode } from '../i18n';

/** Page-level building blocks shared by the client-area pages. */

export function PageHeader({
  title,
  description,
  actions,
}: {
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="font-display text-[34px] leading-[40px] text-text-primary sm:text-[44px] sm:leading-[48px]">
          <RevealText text={t(title)} />
        </h1>
        {description && (
          <p
            className="xf-rise mt-2 max-w-2xl text-[15px] text-text-secondary"
            style={{ ['--i' as string]: 2 }}
          >
            {tNode(description)}
          </p>
        )}
      </div>
      {actions && (
        <div className="xf-rise flex items-center gap-2" style={{ ['--i' as string]: 3 }}>
          {actions}
        </div>
      )}
    </div>
  );
}

/** A title that enters word by word (XFIV design system RevealText). */
export function RevealText({ text }: { text: string }) {
  const words = text.split(/(\s+)/);
  let w = 0;
  return (
    <span aria-label={text}>
      {words.map((part, i) =>
        /^\s+$/.test(part) ? (
          part
        ) : (
          <span key={i} aria-hidden className="xf-word" style={{ ['--w' as string]: w++ }}>
            {part}
          </span>
        ),
      )}
    </span>
  );
}

export function Card({
  children,
  className,
  as: Tag = 'section',
  onSubmit,
}: {
  children: ReactNode;
  className?: string;
  as?: 'section' | 'div' | 'article' | 'form';
  /** For `as="form"`: the submit handler (it is what keeps the page from reloading). */
  onSubmit?: (event: FormEvent<HTMLFormElement>) => void;
}) {
  const classes = cn('xf-card rounded-lg bg-[var(--background-secondary)]', className);
  if (Tag === 'form') {
    return (
      <form onSubmit={onSubmit} className={classes}>
        {children}
      </form>
    );
  }
  return <Tag className={classes}>{children}</Tag>;
}

export function SectionTitle({ children }: { children: ReactNode }) {
  return <h2 className="mb-4 font-display text-[22px] font-medium leading-7">{tNode(children)}</h2>;
}

export function Stat({
  label,
  value,
  hint,
  tone,
}: {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  tone?: 'positive' | 'negative' | 'muted';
}) {
  return (
    <div>
      <div className="text-[13px] font-medium text-text-secondary">{t(label)}</div>
      <div
        className={cn(
          'mt-1 font-display text-[30px] font-medium leading-9 tabular-nums',
          tone === 'positive' && 'text-[var(--positive)]',
          tone === 'negative' && 'text-[var(--negative)]',
          tone === 'muted' && 'text-text-muted',
        )}
      >
        <bdi>{value}</bdi>
      </div>
      {hint && <div className="mt-0.5 text-xs text-text-muted">{tNode(hint)}</div>}
    </div>
  );
}

export const Select = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement>>(
  ({ className, children, ...props }, ref) => (
    <select
      ref={ref}
      className={cn(
        'xf-input h-9 w-full rounded border border-[var(--border-default)] bg-[var(--background-tertiary)] px-2 text-sm text-text-primary',
        'focus-visible:border-[var(--focus-ring)] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--focus-ring)] disabled:opacity-50',
        className,
      )}
      {...props}
    >
      {children}
    </select>
  ),
);
Select.displayName = 'Select';

export function AccountSelect({
  id,
  accounts,
  value,
  onChange,
  exclude,
  emptyLabel = 'No accounts',
}: {
  id: string;
  accounts: readonly ClientAccount[];
  value: string;
  onChange: (login: string) => void;
  exclude?: string;
  emptyLabel?: string;
}) {
  const options = accounts.filter((a) => a.login !== exclude);
  return (
    <Select id={id} value={value} onChange={(event) => onChange(event.target.value)}>
      {options.length === 0 && <option value="">{t(emptyLabel)}</option>}
      {options.map((a) => (
        <option key={a.login} value={a.login}>
          {accountLabel(a)}
          {a.kind === 'demo' ? ` (${t('demo')})` : ''}
        </option>
      ))}
    </Select>
  );
}

export function KindBadge({ kind }: { kind: 'real' | 'demo' }) {
  return (
    <span
      className={cn(
        'rounded-full px-2.5 py-0.5 text-2xs font-semibold',
        kind === 'demo'
          ? 'bg-[var(--surface-raised)] text-text-secondary'
          : 'bg-[var(--brand-primary)] text-[var(--brand-primary-contrast)]',
      )}
    >
      {t(kind)}
    </span>
  );
}

export function Chip({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <span
      className={cn(
        'rounded-full bg-[var(--surface-raised)] px-2.5 py-0.5 text-xs font-medium text-text-secondary',
        className,
      )}
    >
      {children}
    </span>
  );
}

export function Notice({
  tone,
  children,
  className,
}: {
  tone: 'error' | 'success' | 'info';
  children: ReactNode;
  className?: string;
}) {
  const Icon = tone === 'success' ? CheckCircle2 : AlertCircle;
  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      className={cn(
        'flex items-start gap-2 rounded-md border px-4 py-3 text-sm',
        tone === 'error' &&
          'border-[rgba(var(--negative-rgb),0.4)] bg-[var(--negative-wash)] text-[var(--negative)]',
        tone === 'success' &&
          'border-[rgba(var(--positive-rgb),0.4)] bg-[var(--positive-wash)] text-[var(--positive)]',
        tone === 'info' &&
          'border-[rgba(var(--info-rgb),0.4)] bg-[rgba(var(--info-rgb),0.08)] text-text-primary',
        className,
      )}
    >
      <Icon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
      <div className="flex-1">{tNode(children)}</div>
    </div>
  );
}

/** An error notice for a failed request: the message, then its reference. */
export function ErrorNotice({ error, className }: { error: unknown; className?: string }) {
  const reference = errorReference(error);
  return (
    <Notice tone="error" className={className}>
      {errorMessage(error)}
      {reference ? (
        <span className="mt-0.5 block font-mono text-[11px] opacity-80">
          {t('Reference: {reference}', { reference })}
        </span>
      ) : null}
    </Notice>
  );
}

/** Definition-list row used inside cards: label left, value right, dotted leader. */
export function Row({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="flex items-baseline gap-2 text-sm">
      <span className="text-text-secondary">{t(label)}</span>
      <span className="flex-1 border-b border-dotted border-[var(--border-default)]" aria-hidden />
      <span className="font-medium tabular-nums">
        <bdi>{value}</bdi>
      </span>
    </div>
  );
}

export function Segmented<T extends string>({
  value,
  onChange,
  options,
  label,
}: {
  value: T;
  onChange: (value: T) => void;
  options: { value: T; label: string }[];
  label: string;
}) {
  return (
    <div role="group" aria-label={t(label)} className="xf-seg">
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={option.value === value}
          onClick={() => onChange(option.value)}
        >
          {t(option.label)}
        </button>
      ))}
    </div>
  );
}

/*
 * The loading, error and empty states in the client's language. The shared
 * primitives are also used by the trading terminal, which is English only,
 * so client-area pages import these instead.
 */

export function LoadingState({ label = 'Loading…' }: { label?: string }) {
  return <BaseLoadingState label={t(label)} />;
}

export function ErrorState({
  title = 'Something went wrong',
  description,
  reference,
  onRetry,
}: {
  title?: string;
  description?: string;
  reference?: string | null;
  onRetry?: () => void;
}) {
  return (
    <BaseErrorState
      title={t(title)}
      description={description === undefined ? undefined : t(description)}
      reference={reference}
      onRetry={onRetry}
      referenceLabel={t('Reference: {reference}')}
      retryLabel={t('Try again')}
    />
  );
}

export function EmptyState({
  title,
  description,
  action,
  icon,
}: {
  title: string;
  description?: string;
  action?: ReactNode;
  icon?: ComponentType<{ className?: string }>;
}) {
  return (
    <BaseEmptyState
      title={t(title)}
      description={description === undefined ? undefined : t(description)}
      action={action}
      icon={icon}
    />
  );
}

/**
 * On the shared demo account (its password is public), the settings pages
 * say why changes to sign-in, security and personal details are refused.
 */
export function SharedDemoNotice({ shared }: { shared?: boolean }) {
  if (!shared) return null;
  return (
    <Notice tone="info" className="mb-6">
      This is the shared demo account: anyone can sign in to it, so its sign-in, security and
      personal details are locked. Create your own account to try them.
    </Notice>
  );
}
