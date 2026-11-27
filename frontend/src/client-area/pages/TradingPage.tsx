import { useState, type ReactNode } from 'react';
import { Check, Copy, ExternalLink, Globe, Monitor, Smartphone } from 'lucide-react';
import { useBrand } from '@/app/providers/brand-provider';
import { useSessionStore } from '@/stores/session-store';
import type { ClientAccount } from '../api';
import { formatMoney, useAccounts, usePortalConfig } from '../hooks';
import { ROUTES, terminalUrl, useLinkClick } from '../router';
import {
  Card,
  ErrorState,
  KindBadge,
  LoadingState,
  Notice,
  PageHeader,
  SectionTitle,
} from '../components/ui';
import { errorMessage, errorReference } from '../components/format';
import { DataTable, type Column } from '../components/DataTable';
import { t } from '../i18n';

/** A translated sentence with one {placeholder} filled by a node (a link, a bold value). */
function fill(text: string, name: string, node: ReactNode): ReactNode {
  const [before, after = ''] = text.split(`{${name}}`);
  return (
    <>
      {before}
      {node}
      {after}
    </>
  );
}

/**
 * Where trading happens: the web terminal (XFIV Trade) on any account, one
 * click away, and the MetaTrader 5 details for clients who trade in the MT5
 * apps. The portal never places a trade itself.
 */
export default function TradingPage() {
  const brand = useBrand();
  const accounts = useAccounts();
  const config = usePortalConfig();
  const activeLogin = useSessionStore((s) => s.activeLogin);
  const product = `${brand.brokerName} Trade`;

  return (
    <>
      <PageHeader
        title="Trading"
        description={t('Trade in your browser with {product}, or in MetaTrader 5.', { product })}
      />
      <div className="mb-6 grid gap-4 lg:grid-cols-2">
        <Card className="flex flex-col p-5">
          <div className="mb-2 flex items-center gap-2">
            <Globe className="h-5 w-5 text-[var(--brand-text)]" aria-hidden />
            <SectionTitle>{product}</SectionTitle>
          </div>
          <p className="mb-4 flex-1 text-sm text-text-secondary">
            {t(
              'The web terminal: live prices, charts, one-click order tickets and your positions, in any browser with nothing to install. You stay signed in when you open it from here.',
            )}
          </p>
          <a
            href={terminalUrl(activeLogin)}
            className="inline-flex w-fit items-center gap-2 rounded bg-[var(--brand-primary)] px-4 py-2 text-sm font-medium text-[var(--brand-primary-contrast)] hover:brightness-110"
          >
            {t('Open {product}', { product })}
            <ExternalLink className="h-4 w-4" aria-hidden />
          </a>
        </Card>
        <Card className="flex flex-col p-5">
          <div className="mb-2 flex items-center gap-2">
            <Monitor className="h-5 w-5 text-[var(--brand-text)]" aria-hidden />
            <SectionTitle>MetaTrader 5</SectionTitle>
          </div>
          {config.data?.mt5Available ? (
            <>
              <p className="mb-3 flex-1 text-sm text-text-secondary">
                {fill(
                  t(
                    'Log in to the MT5 desktop or mobile app with your account number, its trading password and the server {server}.',
                  ),
                  'server',
                  <strong className="text-text-primary">
                    <bdi>{config.data.mt5Server}</bdi>
                  </strong>,
                )}
              </p>
              <div className="flex flex-wrap gap-2">
                <a
                  href="https://www.metatrader5.com/en/download"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded border border-[var(--border-default)] px-3 py-1.5 text-sm hover:bg-[var(--surface-raised)]"
                >
                  <Monitor className="h-4 w-4" aria-hidden />
                  {t('Desktop')}
                </a>
                <a
                  href="https://www.metatrader5.com/en/mobile-trading"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded border border-[var(--border-default)] px-3 py-1.5 text-sm hover:bg-[var(--surface-raised)]"
                >
                  <Smartphone className="h-4 w-4" aria-hidden />
                  {t('Mobile')}
                </a>
              </div>
            </>
          ) : (
            <Notice tone="info">
              {t(
                'The MetaTrader 5 apps are not connected on this platform yet. Every account trades in {product} in the meantime.',
                { product },
              )}
            </Notice>
          )}
        </Card>
      </div>

      <SectionTitle>Your trading accounts</SectionTitle>
      {accounts.isPending && <LoadingState label="Loading accounts…" />}
      {accounts.isError && (
        <ErrorState
          title="Could not load your accounts"
          description={errorMessage(accounts.error)}
          reference={errorReference(accounts.error)}
          onRetry={() => void accounts.refetch()}
        />
      )}
      {accounts.data && (
        <DataTable
          rows={accounts.data}
          columns={columns(product, config.data?.mt5Available ?? false)}
          rowKey={(a) => a.login}
          emptyText="You have no trading accounts yet."
          caption="Trading accounts"
        />
      )}
      <AccountsHint />
    </>
  );
}

function AccountsHint() {
  const toAccounts = useLinkClick(ROUTES.accounts);
  return (
    <p className="mt-3 text-xs text-text-muted">
      {fill(
        t('Open a new account, change its trading password or see its details under {link}.'),
        'link',
        <a
          href={ROUTES.accounts}
          onClick={toAccounts}
          className="text-[var(--brand-text)] underline"
        >
          {t('My accounts')}
        </a>,
      )}
    </p>
  );
}

function columns(product: string, mt5: boolean): Column<ClientAccount>[] {
  return [
    {
      key: 'account',
      header: 'Account',
      cell: (a) => (
        <span className="inline-flex items-center gap-2">
          <span className="font-medium tabular-nums">#{a.login}</span>
          <CopyButton
            value={a.login}
            label={t('Copy account number {login}', { login: a.login })}
          />
          <KindBadge kind={a.kind} />
        </span>
      ),
    },
    {
      key: 'type',
      header: 'Type',
      cell: (a) => (
        <span className="text-text-secondary">
          {a.type.platform} {a.type.title} · 1:{a.leverage}
        </span>
      ),
    },
    ...(mt5
      ? [
          {
            key: 'server',
            header: 'MT5 server',
            cell: (a: ClientAccount) => (
              <span className="text-text-secondary">{a.type.server}</span>
            ),
          },
        ]
      : []),
    {
      key: 'equity',
      header: 'Equity',
      align: 'end',
      cell: (a) => formatMoney(a.equity, a.currency),
    },
    {
      key: 'trade',
      header: '',
      align: 'end',
      cell: (a) => (
        <a
          href={terminalUrl(a.login)}
          aria-label={t('Open account {login} in {product}', { login: a.login, product })}
          className="inline-flex items-center gap-1 rounded border border-[var(--border-default)] px-3 py-1.5 text-sm hover:bg-[var(--surface-raised)]"
        >
          {t('Trade')}
          <ExternalLink className="h-3.5 w-3.5" aria-hidden />
        </a>
      ),
    },
  ];
}

function CopyButton({ value, label }: { value: string; label: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      aria-label={copied ? t('Copied') : label}
      onClick={() => {
        void navigator.clipboard?.writeText(value).then(() => {
          setCopied(true);
          window.setTimeout(() => setCopied(false), 1_500);
        });
      }}
      className="rounded p-0.5 text-text-muted hover:text-text-primary"
    >
      {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
    </button>
  );
}
