import { useState, type ReactNode } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Copy, Download, KeyRound, LogOut, Monitor, ShieldCheck, Smartphone } from 'lucide-react';
import { Button, ErrorState, Field, Input, LoadingState } from '@/components/ui/primitives';
import { TradingError } from '@/domain/common/errors';
import { createPasskey, PasskeyCancelled, passkeysSupported } from '@/integrations/webauthn';
import type { ActivityEvent, PasskeyInfo, SecurityOverview, SessionInfo } from '../api';
import {
  formatDateTime,
  paKeys,
  useClientAreaApi,
  useInvalidateSecurity,
  useSecurity,
} from '../hooks';
import { Card, Chip, ErrorNotice, Notice, PageHeader, SectionTitle } from '../components/ui';
import { DataTable, type Column } from '../components/DataTable';
import { QrCode } from '../components/QrCode';
import { errorReference } from '../components/format';
import { endpointLabel } from '../money';

/**
 * Sign-in security: the password, two-step verification (an authenticator
 * app, passkeys, recovery codes), the devices signed in, and what happened
 * on the account recently. Every change here that could let someone else in
 * asks the person to confirm it is them first, and pauses withdrawals for a
 * while afterwards.
 */
export default function SecurityPage() {
  const security = useSecurity();
  return (
    <>
      <PageHeader
        title="Security"
        description="How you sign in, the devices signed in to your account, and what happened on it recently."
      />
      <div className="space-y-6">
        {security.isLoading ? (
          <LoadingState label="Loading your security settings…" />
        ) : security.isError ? (
          <ErrorState
            title="Could not load your security settings"
            description={TradingError.from(security.error).message}
            reference={errorReference(security.error)}
            onRetry={() => void security.refetch()}
          />
        ) : security.data ? (
          <>
            <HoldNotice overview={security.data} />
            <PasswordForm />
            <AuthenticatorCard overview={security.data} />
            <PasskeysCard overview={security.data} />
            <RecoveryCodesCard overview={security.data} />
          </>
        ) : null}
        <SessionsCard />
        <ActivityCard />
      </div>
    </>
  );
}

function HoldNotice({ overview }: { overview: SecurityOverview }) {
  if (!overview.withdrawalsHeldUntil) return null;
  return (
    <Notice tone="info">
      Withdrawals are paused until <strong>{formatDateTime(overview.withdrawalsHeldUntil)}</strong>{' '}
      after a recent change to how you sign in or how we contact you. If you did not make that
      change, change your password and sign out your other devices below.
    </Notice>
  );
}

function CardHeader({
  icon,
  title,
  status,
  children,
}: {
  icon: ReactNode;
  title: string;
  status?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="flex min-w-0 items-start gap-3">
        <span className="mt-0.5 text-text-secondary" aria-hidden>
          {icon}
        </span>
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-lg font-semibold">{title}</h2>
            {status}
          </div>
          {children && <div className="mt-1 text-sm text-text-secondary">{children}</div>}
        </div>
      </div>
    </div>
  );
}

function OnOff({ on }: { on: boolean }) {
  return (
    <Chip
      className={on ? 'bg-[var(--positive-wash)] text-[var(--positive)]' : 'text-text-secondary'}
    >
      {on ? 'On' : 'Off'}
    </Chip>
  );
}

// ── Password ────────────────────────────────────────────────────────────────

function PasswordForm() {
  const api = useClientAreaApi();
  const invalidate = useInvalidateSecurity();
  const queryClient = useQueryClient();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [heldUntil, setHeldUntil] = useState<string | null | undefined>(undefined);
  const change = useMutation({
    mutationFn: () => api.changePassword(current, next),
    onSuccess: async (result) => {
      setHeldUntil(result.withdrawalsHeldUntil ?? null);
      setCurrent('');
      setNext('');
      setConfirm('');
      await invalidate();
      await queryClient.invalidateQueries({ queryKey: paKeys.sessions });
    },
  });
  const mismatch = confirm !== '' && confirm !== next;
  return (
    <Card
      as="form"
      className="p-5"
      onSubmit={(event) => {
        event.preventDefault();
        setHeldUntil(undefined);
        if (!mismatch) change.mutate();
      }}
    >
      <SectionTitle>Change password</SectionTitle>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Current password" htmlFor="pw-current">
          <Input
            id="pw-current"
            type="password"
            autoComplete="current-password"
            value={current}
            onChange={(e) => setCurrent(e.target.value)}
            className="h-9 text-sm"
            required
          />
        </Field>
        <Field
          label="New password"
          htmlFor="pw-new"
          hint="At least 8 characters. Common passwords are refused; a few unrelated words work well."
        >
          <Input
            id="pw-new"
            type="password"
            autoComplete="new-password"
            value={next}
            onChange={(e) => setNext(e.target.value)}
            className="h-9 text-sm"
            required
            minLength={8}
          />
        </Field>
        <Field
          label="Repeat new password"
          htmlFor="pw-confirm"
          error={mismatch ? 'The passwords do not match.' : null}
        >
          <Input
            id="pw-confirm"
            type="password"
            autoComplete="new-password"
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            className="h-9 text-sm"
            required
          />
        </Field>
      </div>
      {change.isError && <ErrorNotice error={change.error} className="mt-4" />}
      {heldUntil !== undefined && (
        <Notice tone="success" className="mt-4">
          Password changed. Your other devices have been signed out
          {heldUntil ? `, and withdrawals are paused until ${formatDateTime(heldUntil)}` : ''}.
        </Notice>
      )}
      <div className="mt-5">
        <Button type="submit" variant="primary" size="md" loading={change.isPending}>
          Change password
        </Button>
      </div>
    </Card>
  );
}

// ── Recovery codes ─────────────────────────────────────────────────────────

/** New recovery codes, shown once: copy, download, then confirm they are saved. */
function RecoveryCodesReveal({ codes, onDone }: { codes: string[]; onDone: () => void }) {
  const [copied, setCopied] = useState(false);
  const text = codes.join('\n');
  return (
    <div className="mt-4 rounded border border-[var(--border-default)] bg-[var(--surface-raised)] p-4">
      <p className="text-sm font-medium">Save your recovery codes</p>
      <p className="mt-1 text-sm text-text-secondary">
        If you lose your phone or passkey, each code lets you sign in once. They are shown only now:
        keep them somewhere safe and private, such as a password manager.
      </p>
      <ol className="mt-3 grid grid-cols-2 gap-x-6 gap-y-1 font-mono text-sm sm:grid-cols-5">
        {codes.map((code) => (
          <li key={code}>{code}</li>
        ))}
      </ol>
      <div className="mt-4 flex flex-wrap gap-2">
        <Button
          type="button"
          size="md"
          onClick={() =>
            void navigator.clipboard
              ?.writeText(text)
              .then(() => setCopied(true))
              .catch(() => setCopied(false))
          }
        >
          <Copy className="me-2 h-4 w-4" aria-hidden />
          {copied ? 'Copied' : 'Copy'}
        </Button>
        <Button
          type="button"
          size="md"
          onClick={() => {
            const url = URL.createObjectURL(new Blob([text + '\n'], { type: 'text/plain' }));
            const a = document.createElement('a');
            a.href = url;
            a.download = 'xfiv-recovery-codes.txt';
            a.click();
            URL.revokeObjectURL(url);
          }}
        >
          <Download className="me-2 h-4 w-4" aria-hidden />
          Download
        </Button>
        <Button type="button" variant="primary" size="md" onClick={onDone}>
          I have saved them
        </Button>
      </div>
    </div>
  );
}

function RecoveryCodesCard({ overview }: { overview: SecurityOverview }) {
  const api = useClientAreaApi();
  const invalidate = useInvalidateSecurity();
  const [codes, setCodes] = useState<string[] | null>(null);
  const regenerate = useMutation({
    mutationFn: () => api.regenerateRecoveryCodes(),
    onSuccess: async (result) => {
      setCodes(result.recoveryCodes);
      await invalidate();
    },
  });
  if (!overview.totpEnabled && overview.passkeys === 0) return null;
  const low = overview.recoveryCodesLeft <= 3;
  return (
    <Card className="p-5">
      <CardHeader
        icon={<ShieldCheck className="h-5 w-5" />}
        title="Recovery codes"
        status={
          <Chip className={low ? 'text-[var(--negative)]' : undefined}>
            {overview.recoveryCodesLeft} left
          </Chip>
        }
      >
        Your way back in if you lose your phone or passkey. Making new codes cancels the old ones.
      </CardHeader>
      {regenerate.isError && <ErrorNotice error={regenerate.error} className="mt-4" />}
      {codes ? (
        <RecoveryCodesReveal codes={codes} onDone={() => setCodes(null)} />
      ) : (
        <div className="mt-4">
          <Button
            type="button"
            size="md"
            loading={regenerate.isPending}
            onClick={() => regenerate.mutate()}
          >
            Create new codes
          </Button>
        </div>
      )}
    </Card>
  );
}

// ── Authenticator app ───────────────────────────────────────────────────────

function groupSecret(secret: string) {
  return secret.replace(/(.{4})/g, '$1 ').trim();
}

function AuthenticatorCard({ overview }: { overview: SecurityOverview }) {
  const api = useClientAreaApi();
  const invalidate = useInvalidateSecurity();
  const [setup, setSetup] = useState<{ secret: string; uri: string } | null>(null);
  const [code, setCode] = useState('');
  const [codes, setCodes] = useState<string[] | null>(null);
  const [justEnabled, setJustEnabled] = useState(false);

  const start = useMutation({
    mutationFn: () => api.totpSetup(),
    onSuccess: (result) => {
      setSetup(result);
      setCode('');
      setJustEnabled(false);
    },
  });
  const enable = useMutation({
    mutationFn: () => api.totpEnable(code.trim()),
    onSuccess: async (result) => {
      setSetup(null);
      setCode('');
      setJustEnabled(true);
      if (result.recoveryCodes?.length) setCodes(result.recoveryCodes);
      await invalidate();
    },
  });
  const disable = useMutation({
    mutationFn: () => api.totpDisable(),
    onSuccess: async () => {
      setJustEnabled(false);
      await invalidate();
    },
  });

  return (
    <Card className="p-5">
      <CardHeader
        icon={<Smartphone className="h-5 w-5" />}
        title="Authenticator app"
        status={<OnOff on={overview.totpEnabled} />}
      >
        A 6-digit code from an app such as Google Authenticator, Microsoft Authenticator or
        1Password, asked for after your password.
      </CardHeader>

      {codes && <RecoveryCodesReveal codes={codes} onDone={() => setCodes(null)} />}
      {justEnabled && !codes && (
        <Notice tone="success" className="mt-4">
          Two-step verification is on. Withdrawals are paused for {overview.holdHours} hours as a
          precaution.
        </Notice>
      )}
      {[start, enable, disable].map((m, i) =>
        m.isError ? <ErrorNotice key={i} error={m.error} className="mt-4" /> : null,
      )}

      {overview.totpEnabled ? (
        <div className="mt-4">
          <Button
            type="button"
            size="md"
            loading={disable.isPending}
            onClick={() => disable.mutate()}
          >
            Turn off
          </Button>
        </div>
      ) : setup ? (
        <form
          className="mt-4 grid gap-5 sm:grid-cols-[auto,1fr]"
          onSubmit={(event) => {
            event.preventDefault();
            enable.mutate();
          }}
        >
          <QrCode value={setup.uri} label="QR code to add your account to an authenticator app" />
          <div className="space-y-3 text-sm">
            <ol className="list-decimal space-y-1 ps-5 text-text-secondary">
              <li>Open your authenticator app and add an account.</li>
              <li>Scan the QR code, or type the key below if you cannot scan.</li>
              <li>Enter the 6-digit code the app shows.</li>
            </ol>
            <div>
              <span className="text-xs text-text-muted">Setup key</span>
              <p className="break-all font-mono text-sm">{groupSecret(setup.secret)}</p>
            </div>
            <Field label="Code from the app" htmlFor="totp-code">
              <Input
                id="totp-code"
                autoComplete="one-time-code"
                inputMode="numeric"
                maxLength={7}
                required
                value={code}
                onChange={(e) => setCode(e.target.value)}
                className="h-9 w-40 font-mono text-base tracking-widest"
              />
            </Field>
            <div className="flex gap-2">
              <Button
                type="submit"
                variant="primary"
                size="md"
                loading={enable.isPending}
                disabled={code.trim().length < 6}
              >
                Turn on
              </Button>
              <Button type="button" variant="ghost" size="md" onClick={() => setSetup(null)}>
                Cancel
              </Button>
            </div>
          </div>
        </form>
      ) : (
        <div className="mt-4">
          <Button
            type="button"
            variant="primary"
            size="md"
            loading={start.isPending}
            onClick={() => start.mutate()}
          >
            Set up
          </Button>
        </div>
      )}
    </Card>
  );
}

// ── Passkeys ────────────────────────────────────────────────────────────────

function PasskeysCard({ overview }: { overview: SecurityOverview }) {
  const api = useClientAreaApi();
  const invalidate = useInvalidateSecurity();
  const queryClient = useQueryClient();
  const supported = passkeysSupported();
  const list = useQuery({
    queryKey: paKeys.passkeys,
    queryFn: ({ signal }) => api.passkeys(signal),
    enabled: overview.passkeysAvailable,
  });
  const [name, setName] = useState('');
  const [codes, setCodes] = useState<string[] | null>(null);
  const refresh = async () => {
    await invalidate();
    await queryClient.invalidateQueries({ queryKey: paKeys.passkeys });
  };
  const add = useMutation({
    mutationFn: async () => {
      const request = await api.passkeyOptions();
      let credential: Record<string, unknown>;
      try {
        credential = await createPasskey(request.publicKey);
      } catch (error) {
        if (error instanceof PasskeyCancelled) {
          throw new TradingError({ kind: 'validation', message: error.message });
        }
        throw error;
      }
      return api.addPasskey({
        challengeId: request.challengeId,
        name: name.trim() || 'Passkey',
        credential,
      });
    },
    onSuccess: async (result) => {
      setName('');
      if (result.recoveryCodes?.length) setCodes(result.recoveryCodes);
      await refresh();
    },
  });

  return (
    <Card className="p-5">
      <CardHeader
        icon={<KeyRound className="h-5 w-5" />}
        title="Passkeys"
        status={<OnOff on={overview.passkeys > 0} />}
      >
        Sign in with your fingerprint, face or device PIN instead of a code. A passkey cannot be
        phished: it only works on this site.
      </CardHeader>

      {!overview.passkeysAvailable ? (
        <p className="mt-4 text-sm text-text-muted">Passkeys are not available on this site.</p>
      ) : (
        <>
          {codes && <RecoveryCodesReveal codes={codes} onDone={() => setCodes(null)} />}
          {list.isError && <ErrorNotice error={list.error} className="mt-4" />}
          {list.data && list.data.length > 0 && (
            <ul className="mt-4 divide-y divide-[var(--border-default)] rounded border border-[var(--border-default)]">
              {list.data.map((pk) => (
                <PasskeyRow key={pk.id} passkey={pk} onChanged={refresh} />
              ))}
            </ul>
          )}
          {add.isError && <ErrorNotice error={add.error} className="mt-4" />}
          {supported ? (
            <form
              className="mt-4 flex flex-wrap items-end gap-2"
              onSubmit={(event) => {
                event.preventDefault();
                add.mutate();
              }}
            >
              <Field label="Name (optional)" htmlFor="passkey-name">
                <Input
                  id="passkey-name"
                  maxLength={60}
                  placeholder="e.g. MacBook, iPhone"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="h-9 w-56 text-sm"
                />
              </Field>
              <Button type="submit" variant="primary" size="md" loading={add.isPending}>
                Add a passkey
              </Button>
            </form>
          ) : (
            <p className="mt-4 text-sm text-text-muted">
              This browser cannot create passkeys. Try a recent Chrome, Safari, Edge or Firefox.
            </p>
          )}
        </>
      )}
    </Card>
  );
}

function PasskeyRow({
  passkey,
  onChanged,
}: {
  passkey: PasskeyInfo;
  onChanged: () => Promise<void>;
}) {
  const api = useClientAreaApi();
  const [editing, setEditing] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [name, setName] = useState(passkey.name);
  const rename = useMutation({
    mutationFn: () => api.renamePasskey(passkey.id, name.trim()),
    onSuccess: async () => {
      setEditing(false);
      await onChanged();
    },
  });
  const remove = useMutation({
    mutationFn: () => api.deletePasskey(passkey.id),
    onSuccess: onChanged,
    onSettled: () => setConfirming(false),
  });
  return (
    <li className="flex flex-wrap items-center justify-between gap-3 px-3 py-2.5 text-sm">
      {editing ? (
        <form
          className="flex flex-wrap items-center gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            rename.mutate();
          }}
        >
          <Input
            aria-label="Passkey name"
            maxLength={60}
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="h-8 w-48 text-sm"
            autoFocus
          />
          <Button type="submit" size="sm" variant="primary" loading={rename.isPending}>
            Save
          </Button>
          <Button type="button" size="sm" variant="ghost" onClick={() => setEditing(false)}>
            Cancel
          </Button>
        </form>
      ) : (
        <div className="min-w-0">
          <div className="flex items-center gap-2 font-medium">
            {passkey.name || 'Passkey'}
            {passkey.synced && <Chip>Synced</Chip>}
          </div>
          <div className="text-xs text-text-muted">
            Added {formatDateTime(passkey.createdAt)} · Last used{' '}
            {passkey.lastUsedAt ? formatDateTime(passkey.lastUsedAt) : 'never'}
          </div>
        </div>
      )}
      {!editing && (
        <div className="flex items-center gap-2">
          {confirming ? (
            <>
              <span className="text-xs text-text-secondary">Remove this passkey?</span>
              <Button
                type="button"
                size="sm"
                variant="danger"
                loading={remove.isPending}
                onClick={() => remove.mutate()}
              >
                Remove
              </Button>
              <Button type="button" size="sm" variant="ghost" onClick={() => setConfirming(false)}>
                Keep
              </Button>
            </>
          ) : (
            <>
              <Button type="button" size="sm" variant="ghost" onClick={() => setEditing(true)}>
                Rename
              </Button>
              <Button type="button" size="sm" variant="ghost" onClick={() => setConfirming(true)}>
                Remove
              </Button>
            </>
          )}
        </div>
      )}
      {(rename.isError || remove.isError) && (
        <ErrorNotice error={rename.error ?? remove.error} className="w-full" />
      )}
    </li>
  );
}

// ── Devices and sessions ───────────────────────────────────────────────────

const METHOD_TEXT: Record<string, string> = {
  password: 'Password',
  totp: 'Authenticator app',
  recovery: 'Recovery code',
  passkey: 'Passkey',
  'password+totp': 'Password and app code',
  'password+passkey': 'Password and passkey',
  'password+recovery': 'Password and recovery code',
};

function SessionsCard() {
  const api = useClientAreaApi();
  const queryClient = useQueryClient();
  const sessions = useQuery({
    queryKey: paKeys.sessions,
    queryFn: ({ signal }) => api.sessions(signal),
  });
  const refresh = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: paKeys.sessions }),
      queryClient.invalidateQueries({ queryKey: paKeys.activity }),
    ]);
  const revoke = useMutation({
    mutationFn: (id: string) => api.revokeSession(id),
    onSuccess: refresh,
  });
  const revokeOthers = useMutation({
    mutationFn: () => api.revokeOtherSessions(),
    onSuccess: refresh,
  });
  const others = (sessions.data ?? []).filter((s) => !s.current).length;

  return (
    <Card className="p-5">
      <CardHeader icon={<Monitor className="h-5 w-5" />} title="Devices signed in">
        Every browser and app signed in to your account. Sign out any you do not recognise, then
        change your password.
      </CardHeader>
      {sessions.isLoading && <LoadingState label="Loading devices…" />}
      {sessions.isError && <ErrorNotice error={sessions.error} className="mt-4" />}
      {revoke.isError && <ErrorNotice error={revoke.error} className="mt-4" />}
      {revokeOthers.isError && <ErrorNotice error={revokeOthers.error} className="mt-4" />}
      {sessions.data && (
        <ul className="mt-4 divide-y divide-[var(--border-default)] rounded border border-[var(--border-default)]">
          {sessions.data.map((s) => (
            <SessionRow
              key={s.id}
              session={s}
              busy={revoke.isPending && revoke.variables === s.id}
              onRevoke={() => revoke.mutate(s.id)}
            />
          ))}
        </ul>
      )}
      {others > 0 && (
        <div className="mt-4">
          <Button
            type="button"
            size="md"
            loading={revokeOthers.isPending}
            onClick={() => revokeOthers.mutate()}
          >
            <LogOut className="me-2 h-4 w-4" aria-hidden />
            Sign out all other devices
          </Button>
        </div>
      )}
    </Card>
  );
}

function SessionRow({
  session,
  busy,
  onRevoke,
}: {
  session: SessionInfo;
  busy: boolean;
  onRevoke: () => void;
}) {
  return (
    <li className="flex flex-wrap items-center justify-between gap-3 px-3 py-2.5 text-sm">
      <div className="min-w-0">
        <div className="flex items-center gap-2 font-medium">
          {session.device}
          {session.current && (
            <Chip className="bg-[var(--positive-wash)] text-[var(--positive)]">This device</Chip>
          )}
        </div>
        <div className="text-xs text-text-muted">
          {[
            session.ip || null,
            METHOD_TEXT[session.method] ?? session.method,
            `signed in ${formatDateTime(session.createdAt)}`,
            `last active ${formatDateTime(session.lastSeenAt)}`,
          ]
            .filter(Boolean)
            .join(' · ')}
        </div>
      </div>
      {!session.current && (
        <Button type="button" size="sm" variant="ghost" loading={busy} onClick={onRevoke}>
          Sign out
        </Button>
      )}
    </li>
  );
}

// ── Activity ────────────────────────────────────────────────────────────────

const EVENT_TEXT: Record<string, string> = {
  registered: 'Account created',
  sign_in: 'Signed in',
  sign_in_failed: 'Sign-in failed',
  sign_out: 'Signed out',
  new_device: 'New device signed in',
  session_revoked: 'Device signed out',
  sessions_revoked: 'Other devices signed out',
  step_up: 'Confirmed it was you',
  step_up_failed: 'Confirmation failed',
  password_changed: 'Password changed',
  password_change_failed: 'Password change refused',
  phone_changed: 'Phone number changed',
  profile_updated: 'Profile updated',
  mfa_enabled: 'Authenticator app turned on',
  mfa_disabled: 'Authenticator app turned off',
  recovery_code_used: 'Recovery code used',
  recovery_codes_regenerated: 'New recovery codes created',
  passkey_added: 'Passkey added',
  passkey_removed: 'Passkey removed',
  passkey_renamed: 'Passkey renamed',
  passkey_clone_warning: 'Passkey warning',
  withdrawal_hold: 'Withdrawals paused',
  security_reset_by_staff: 'Security reset by support',
  account_opened: 'Trading account opened',
  trading_password_changed: 'Trading password changed',
  identity_submitted: 'Identity submitted',
  address_submitted: 'Address submitted',
  deposit: 'Deposit',
  deposit_requested: 'Deposit started',
  withdrawal: 'Withdrawal',
  withdrawal_requested: 'Withdrawal requested',
  withdrawal_cancelled: 'Withdrawal cancelled',
  transfer: 'Transfer',
  bank_account_added: 'Bank account added',
  bank_account_removed: 'Bank account removed',
  partner_applied: 'Applied to the partner programme',
  partner_payout_changed: 'Partner rebate payout changed',
  promotion_taken: 'Promotion taken',
};

const ACTION_TEXT: Record<string, string> = {
  withdrawal: 'withdrawal',
  mfa_change: 'two-step settings',
  passkey_change: 'passkeys',
  sessions_revoke: 'signing out devices',
  contact_change: 'phone number',
  bank_account_change: 'bank account',
  partner_payout: 'partner payout',
};

function eventDetail(e: ActivityEvent): string {
  const d = e.detail;
  const str = (key: string) => (typeof d[key] === 'string' ? (d[key] as string) : null);
  const num = (key: string) => (typeof d[key] === 'number' ? (d[key] as number) : null);
  const parts: string[] = [];
  const action = str('action');
  if (action) parts.push(ACTION_TEXT[action] ?? action);
  const method = str('method');
  if (method) parts.push(METHOD_TEXT[method] ?? method);
  const reason = str('reason');
  if (reason && e.kind === 'sign_in_failed')
    parts.push(`wrong ${reason === 'totp' ? 'code' : reason}`);
  if (reason && e.kind === 'withdrawal_hold') {
    parts.push(`after: ${(EVENT_TEXT[reason] ?? reason).toLowerCase()}`);
  }
  const passkey = str('passkey');
  if (passkey) parts.push(passkey);
  const amount = num('amount');
  if (amount !== null) parts.push(`${amount.toFixed(2)} ${str('currency') ?? ''}`.trim());
  const login = num('login');
  if (login !== null) parts.push(`#${login}`);
  const from = num('from');
  const to = num('to');
  if (from !== null && to !== null) parts.push(`#${from} → #${to}`);
  const source = str('source');
  const target = str('target');
  if (source && target) parts.push(`${endpointLabel(source)} → ${endpointLabel(target)}`);
  else if (source) parts.push(`from ${endpointLabel(source).toLowerCase()}`);
  else if (target) parts.push(`to ${endpointLabel(target).toLowerCase()}`);
  const last4 = str('last4');
  if (last4) parts.push(`•••• ${last4}`);
  const operation = str('operation');
  if (operation) parts.push(operation);
  const phone = str('to');
  if (phone) parts.push(phone);
  const until = str('until');
  if (until) parts.push(`until ${formatDateTime(until)}`);
  const count = num('count');
  if (count !== null) parts.push(`${count} device${count === 1 ? '' : 's'}`);
  const remaining = num('remaining');
  if (remaining !== null) parts.push(`${remaining} left`);
  return parts.join(' · ');
}

const ACTIVITY_COLUMNS: Column<ActivityEvent>[] = [
  {
    key: 'when',
    header: 'When',
    cell: (e) => formatDateTime(e.createdAt),
    sortValue: (e) => e.createdAt,
    csv: (e) => e.createdAt,
  },
  {
    key: 'event',
    header: 'Event',
    cell: (e) => (
      <span className={e.kind.endsWith('_failed') ? 'text-[var(--negative)]' : undefined}>
        {EVENT_TEXT[e.kind] ?? e.kind}
      </span>
    ),
    sortValue: (e) => EVENT_TEXT[e.kind] ?? e.kind,
    csv: (e) => EVENT_TEXT[e.kind] ?? e.kind,
  },
  { key: 'detail', header: 'Details', cell: eventDetail, csv: eventDetail },
  { key: 'device', header: 'Device', cell: (e) => e.device, csv: (e) => e.device },
  { key: 'ip', header: 'IP address', cell: (e) => e.ip || '—', csv: (e) => e.ip },
];

function ActivityCard() {
  const api = useClientAreaApi();
  const activity = useQuery({
    queryKey: paKeys.activity,
    queryFn: ({ signal }) => api.activity(signal),
  });
  return (
    <section>
      <SectionTitle>Recent activity</SectionTitle>
      <DataTable
        rows={activity.data}
        columns={ACTIVITY_COLUMNS}
        rowKey={(e) => String(e.id)}
        searchText={(e) => `${EVENT_TEXT[e.kind] ?? e.kind} ${eventDetail(e)} ${e.device} ${e.ip}`}
        isLoading={activity.isLoading}
        error={activity.error}
        onRetry={() => void activity.refetch()}
        loadingLabel="Loading activity…"
        errorTitle="Could not load your activity"
        emptyText="Nothing yet."
        exportName="security-activity"
        pageSize={20}
        caption="Sign-ins, security changes and money movements on your account"
      />
    </section>
  );
}
