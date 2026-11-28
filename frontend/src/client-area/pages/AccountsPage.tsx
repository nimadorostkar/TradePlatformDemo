import { useMemo, useState, type FormEvent } from 'react';
import {
  ArrowDownToLine,
  ArrowLeftRight,
  ArrowUpFromLine,
  ChevronDown,
  Copy,
  Check,
  KeyRound,
  Plus,
  TrendingUp,
} from 'lucide-react';
import { useMutation } from '@tanstack/react-query';
import { cn } from '@/components/ui/cn';
import { Button, Field, Input } from '@/components/ui/primitives';
import { Modal } from '@/components/ui/Modal';
import type { AccountKind, ClientAccount } from '../api';
import {
  formatMoney,
  formatSignedMoney,
  useAccounts,
  useCatalogue,
  useClientAreaApi,
  useInvalidateMoney,
  useOpenAccount,
} from '../hooks';
import { ROUTES, navigate, terminalUrl } from '../router';
import {
  Card,
  Chip,
  ErrorNotice,
  ErrorState,
  KindBadge,
  LoadingState,
  Notice,
  PageHeader,
  Row,
  Segmented,
  Select,
} from '../components/ui';
import { errorMessage, errorReference } from '../components/format';
import { AccountCard as MetalCard } from '../components/AccountCard';
import { t } from '../i18n';

type SortKey = 'newest' | 'oldest' | 'balance';

export default function AccountsPage() {
  const accounts = useAccounts();
  const [kind, setKind] = useState<AccountKind>('real');
  const [sort, setSort] = useState<SortKey>('newest');
  // ?open=1 (the dashboard's "Open account") starts with the dialog open.
  const [opening, setOpeningState] = useState(
    () => new URLSearchParams(window.location.search).get('open') === '1',
  );
  const setOpening = (open: boolean) => {
    setOpeningState(open);
    if (!open && new URLSearchParams(window.location.search).has('open')) {
      navigate(window.location.pathname, { replace: true });
    }
  };
  const [passwordFor, setPasswordFor] = useState<ClientAccount | null>(null);

  const list = useMemo(() => {
    const rows = (accounts.data ?? []).filter((a) => a.kind === kind);
    return rows.sort((a, b) => {
      if (sort === 'balance') return b.balance - a.balance;
      const at = Date.parse(a.createdAt) || Number(a.login);
      const bt = Date.parse(b.createdAt) || Number(b.login);
      return sort === 'newest' ? bt - at : at - bt;
    });
  }, [accounts.data, kind, sort]);

  const counts = {
    real: (accounts.data ?? []).filter((a) => a.kind === 'real').length,
    demo: (accounts.data ?? []).filter((a) => a.kind === 'demo').length,
  };

  return (
    <>
      <PageHeader
        title="My accounts"
        actions={
          <Button variant="secondary" size="md" onClick={() => setOpening(true)}>
            <Plus className="h-4 w-4" aria-hidden />
            {t('Open account')}
          </Button>
        }
      />
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <Segmented
          label="Account kind"
          value={kind}
          onChange={setKind}
          options={[
            { value: 'real', label: counts.real ? t('Real ({n})', { n: counts.real }) : 'Real' },
            { value: 'demo', label: counts.demo ? t('Demo ({n})', { n: counts.demo }) : 'Demo' },
          ]}
        />
        <label className="flex items-center gap-2 text-sm text-text-secondary">
          {t('Sort')}
          <Select
            value={sort}
            onChange={(event) => setSort(event.target.value as SortKey)}
            className="w-36"
            aria-label={t('Sort accounts')}
          >
            <option value="newest">{t('Newest')}</option>
            <option value="oldest">{t('Oldest')}</option>
            <option value="balance">{t('Balance')}</option>
          </Select>
        </label>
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
      {accounts.data && list.length === 0 && (
        <Card className="p-8 text-center">
          <p className="text-sm text-text-secondary">
            {kind === 'demo'
              ? t('No demo accounts yet. A demo account opens with virtual money to practise on.')
              : t('No real accounts yet.')}
          </p>
          <Button variant="primary" size="md" className="mt-4" onClick={() => setOpening(true)}>
            <Plus className="h-4 w-4" aria-hidden />
            {kind === 'demo' ? t('Open demo account') : t('Open real account')}
          </Button>
        </Card>
      )}
      <div className="space-y-4">
        {list.map((account) => (
          <AccountCard
            key={account.login}
            account={account}
            onChangePassword={() => setPasswordFor(account)}
          />
        ))}
      </div>

      {opening && <OpenAccountDialog initialKind={kind} onClose={() => setOpening(false)} />}
      {passwordFor && (
        <TradingPasswordDialog account={passwordFor} onClose={() => setPasswordFor(null)} />
      )}
    </>
  );
}

function AccountCard({
  account,
  onChangePassword,
}: {
  account: ClientAccount;
  onChangePassword: () => void;
}) {
  const [expanded, setExpanded] = useState(true);
  const floating = account.equity - account.balance;
  const [whole, cents] = formatMoney(account.balance, '').trim().split('.');
  const go = (route: string) => navigate(route, { search: `?account=${account.login}` });

  return (
    <Card as="article" className="xf-rise p-4 sm:p-5">
      <div className="grid gap-5 md:grid-cols-[300px_minmax(0,1fr)]">
        <MetalCard account={account} className="min-h-[200px]" />
        <div className="flex min-w-0 flex-col">
          <div className="flex flex-wrap items-center gap-2">
            <Chip>{account.type.platform}</Chip>
            <Chip>{account.type.title}</Chip>
            <KindBadge kind={account.kind} />
            <span className="ms-1 font-display text-lg font-semibold"># {account.login}</span>
            <button
              type="button"
              onClick={() => setExpanded((v) => !v)}
              aria-expanded={expanded}
              aria-label={expanded ? t('Collapse account details') : t('Expand account details')}
              className="xf-icon-btn ms-auto !h-9 !w-9 !shadow-none"
            >
              <ChevronDown
                className={cn(
                  'h-4 w-4 transition-transform duration-300',
                  expanded && 'rotate-180',
                )}
              />
            </button>
          </div>
          <div className="mt-3 flex flex-wrap items-end justify-between gap-4">
            <div className="font-display text-[40px] font-medium leading-[44px] tabular-nums">
              {whole}
              <span className="text-text-muted">
                .{cents ?? '00'} {account.currency}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <a
                href={terminalUrl(account.login)}
                className="inline-flex h-10 items-center gap-1.5 bg-[var(--brand-primary)] px-4 text-sm text-[var(--brand-primary-contrast)]"
              >
                <TrendingUp className="h-4 w-4" aria-hidden />
                {t('Trade')}
              </a>
              <Button size="md" onClick={() => go(ROUTES.deposit)}>
                <ArrowDownToLine className="h-4 w-4" aria-hidden />
                {t('Deposit')}
              </Button>
              {account.kind === 'real' && (
                <Button size="md" onClick={() => go(ROUTES.withdrawal)}>
                  <ArrowUpFromLine className="h-4 w-4" aria-hidden />
                  {t('Withdraw')}
                </Button>
              )}
              <Button size="md" onClick={() => go(ROUTES.transfer)}>
                <ArrowLeftRight className="h-4 w-4" aria-hidden />
                {t('Transfer')}
              </Button>
            </div>
          </div>

          {expanded && (
            <>
              <div className="mt-4 grid gap-x-8 gap-y-2 rounded-[20px] bg-[var(--background-tertiary)] p-4 sm:grid-cols-2">
                <Row
                  label="Floating P/L"
                  value={
                    <span
                      dir="ltr"
                      className={cn(
                        floating > 0 && 'text-[var(--positive)]',
                        floating < 0 && 'text-[var(--negative)]',
                      )}
                    >
                      {formatSignedMoney(floating, account.currency)}
                    </span>
                  }
                />
                <Row
                  label="Free margin"
                  value={formatMoney(account.marginFree, account.currency)}
                />
                <Row label="Equity" value={formatMoney(account.equity, account.currency)} />
                <Row label="Max leverage" value={`1:${account.leverage}`} />
                <Row label="Open positions" value={account.openPositions} />
                <Row label="Pending orders" value={account.pendingOrders} />
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-x-6 gap-y-2 text-sm">
                <CopyField label={t('Server')} value={account.type.server} />
                <CopyField
                  label={t('{platform} login', { platform: account.type.platform })}
                  value={account.login}
                />
                <span className="hidden h-4 w-px bg-[var(--border-default)] sm:block" aria-hidden />
                <button
                  type="button"
                  onClick={onChangePassword}
                  className="inline-flex items-center gap-1.5 text-text-secondary hover:text-text-primary"
                >
                  <KeyRound className="h-4 w-4" aria-hidden />
                  {account.hasTradingPassword
                    ? t('Change trading password')
                    : t('Set trading password')}
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </Card>
  );
}

function CopyField({ label, value }: { label: string; value: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className="text-text-secondary">{label}</span>
      <span className="font-medium">{value}</span>
      <button
        type="button"
        aria-label={t('Copy {what}', { what: label })}
        onClick={() => {
          void navigator.clipboard?.writeText(value).then(() => {
            setCopied(true);
            setTimeout(() => setCopied(false), 1200);
          });
        }}
        className="rounded p-0.5 text-text-muted hover:text-text-primary"
      >
        {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
      </button>
    </span>
  );
}

function OpenAccountDialog({
  initialKind,
  onClose,
}: {
  initialKind: AccountKind;
  onClose: () => void;
}) {
  const catalogue = useCatalogue();
  const open = useOpenAccount();
  const [kind, setKind] = useState<AccountKind>(initialKind);
  const [typeId, setTypeId] = useState<number | null>(null);
  const [leverage, setLeverage] = useState<number>(100);
  const types = catalogue.data?.types ?? [];
  const chosen = types.find((type) => type.id === (typeId ?? types[0]?.id));

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!chosen) return;
    open.mutate(
      { typeId: chosen.id, kind, currency: 'USD', leverage },
      { onSuccess: () => onClose() },
    );
  };

  return (
    <Modal
      title={t('Open account')}
      titleId="open-account-title"
      onClose={onClose}
      className="max-w-lg"
    >
      <form onSubmit={submit} className="space-y-4">
        <Segmented
          label="Account kind"
          value={kind}
          onChange={setKind}
          options={[
            { value: 'real', label: 'Real' },
            { value: 'demo', label: 'Demo' },
          ]}
        />
        <p className="text-xs text-text-secondary">
          {kind === 'demo'
            ? t('Opens with {amount} of virtual money to practise on.', {
                amount: formatMoney(catalogue.data?.demoStartBalance ?? 10000),
              })
            : t(
                'Opens empty; fund it from Deposit. Real accounts on this platform are demo money too — nothing is ever at risk.',
              )}
        </p>
        <fieldset className="space-y-2">
          <legend className="text-2xs font-medium text-text-secondary">{t('Account type')}</legend>
          {catalogue.isPending && <LoadingState label="Loading account types…" />}
          {types.map((type) => (
            <label
              key={type.id}
              className={cn(
                'flex cursor-pointer items-start gap-3 rounded border p-3',
                chosen?.id === type.id
                  ? 'border-[var(--brand-primary)] bg-[rgba(var(--brand-primary-rgb),0.06)]'
                  : 'border-[var(--border-default)] hover:bg-[var(--surface-raised)]',
              )}
            >
              <input
                type="radio"
                name="account-type"
                className="mt-1"
                checked={chosen?.id === type.id}
                onChange={() => setTypeId(type.id)}
              />
              <span className="flex-1">
                <span className="flex items-center gap-2 text-sm font-medium">
                  {type.platform} {type.title}
                  <Chip>{t('max 1:{leverage}', { leverage: type.maxLeverage })}</Chip>
                  {type.minDeposit > 0 && (
                    <Chip>
                      {t('min deposit {amount}', { amount: formatMoney(type.minDeposit) })}
                    </Chip>
                  )}
                </span>
                <span className="mt-0.5 block text-xs text-text-secondary">{type.description}</span>
              </span>
            </label>
          ))}
        </fieldset>
        <div className="grid grid-cols-2 gap-3">
          <Field label={t('Leverage')} htmlFor="open-leverage">
            <Select
              id="open-leverage"
              value={leverage}
              onChange={(event) => setLeverage(Number(event.target.value))}
            >
              {(catalogue.data?.leverages ?? [100])
                .filter((l) => !chosen || l <= chosen.maxLeverage)
                .map((l) => (
                  <option key={l} value={l}>
                    1:{l}
                  </option>
                ))}
            </Select>
          </Field>
          <Field label={t('Currency')} htmlFor="open-currency">
            <Select id="open-currency" value="USD" disabled>
              <option value="USD">USD</option>
            </Select>
          </Field>
        </div>
        {open.isError && <ErrorNotice error={open.error} />}
        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" size="md" onClick={onClose}>
            {t('Cancel')}
          </Button>
          <Button
            type="submit"
            variant="primary"
            size="md"
            loading={open.isPending}
            disabled={!chosen}
          >
            {kind === 'demo' ? t('Open demo account') : t('Open real account')}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

function TradingPasswordDialog({
  account,
  onClose,
}: {
  account: ClientAccount;
  onClose: () => void;
}) {
  const api = useClientAreaApi();
  const invalidate = useInvalidateMoney();
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [done, setDone] = useState(false);
  const change = useMutation({
    mutationFn: () => api.setTradingPassword(account.login, password),
    onSuccess: async () => {
      setDone(true);
      await invalidate();
    },
  });
  const mismatch = confirm !== '' && confirm !== password;

  return (
    <Modal
      title={t('Trading password · #{login}', { login: account.login })}
      titleId="trading-password-title"
      onClose={onClose}
      className="max-w-md"
    >
      {done ? (
        <div className="space-y-4">
          <Notice tone="success">
            {t(
              account.hasTradingPassword
                ? 'The trading password for #{login} has been changed. Use it with server {server} in {platform}.'
                : 'The trading password for #{login} has been set. Use it with server {server} in {platform}.',
              {
                login: account.login,
                server: account.type.server,
                platform: account.type.platform,
              },
            )}
          </Notice>
          <div className="flex justify-end">
            <Button variant="primary" size="md" onClick={onClose}>
              {t('Done')}
            </Button>
          </div>
        </div>
      ) : (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            if (!mismatch) change.mutate();
          }}
          className="space-y-4"
        >
          <p className="text-xs text-text-secondary">
            {t(
              '8–64 characters with upper and lower case letters and a digit. The web terminal signs you in with your profile; this password is for the {platform} desktop and mobile apps.',
              { platform: account.type.platform },
            )}
          </p>
          <Field label={t('New trading password')} htmlFor="tp-new">
            <Input
              id="tp-new"
              type="password"
              autoComplete="new-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              className="h-9 text-sm"
              required
              minLength={8}
            />
          </Field>
          <Field
            label={t('Repeat password')}
            htmlFor="tp-confirm"
            error={mismatch ? t('The passwords do not match.') : null}
          >
            <Input
              id="tp-confirm"
              type="password"
              autoComplete="new-password"
              value={confirm}
              onChange={(event) => setConfirm(event.target.value)}
              className="h-9 text-sm"
              required
            />
          </Field>
          {change.isError && <ErrorNotice error={change.error} />}
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" size="md" onClick={onClose}>
              {t('Cancel')}
            </Button>
            <Button type="submit" variant="primary" size="md" loading={change.isPending}>
              {t('Save password')}
            </Button>
          </div>
        </form>
      )}
    </Modal>
  );
}
