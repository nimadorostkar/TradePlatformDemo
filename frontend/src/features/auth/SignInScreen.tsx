import { useCallback, useState, type FormEvent, type ReactNode } from 'react';
import { KeyRound } from 'lucide-react';
import { Button, Field, Input } from '@/components/ui/primitives';
import { BrandLogo } from '@/components/ui/BrandLogo';
import { BrandedLoader } from '@/components/ui/BrandedLoader';
import { cn } from '@/components/ui/cn';
import { useBrand } from '@/app/providers/brand-provider';
import { useServices } from '@/app/providers/services';
import { TradingError } from '@/domain/common/errors';
import { useSessionStore } from '@/stores/session-store';
import type { MfaChallenge, SecondFactor } from '@/integrations/gateway/auth/crm-session';
import { getPasskey, PasskeyCancelled, passkeysSupported } from '@/integrations/webauthn';
import { COUNTRIES } from './countries';
import { forgetSignupRequest, leaveForReturnUrl, signupRequested } from './arrival';
import { forgetSignedOut } from './sign-out';

/**
 * Sign-in.
 *
 * Uses the verified CRM flow: CRM sign-in (with a second step when the
 * account has an authenticator app or a passkey) → JWT exchange. A passkey
 * alone can sign in too, with no email or password.
 *
 * "Keep me signed in" never persists a token in browser storage — that is
 * exactly the risk the in-memory token store exists to avoid. It opts into the
 * gateway's HttpOnly restore cookies (SESSION_RESTORE_TTL) instead, and rides
 * along to the CRM so the CRM token those cookies carry lives as long as the
 * cookies do. Unchecked, every one of them is browser-session-only.
 *
 * In the client area, ?signup=1 opens the registration form, and a kept
 * ?returnUrl= (XFIV Trade's address) is where every successful sign-in or
 * registration goes next (features/auth/arrival.ts).
 */
export function SignInScreen({ notice }: { notice?: ReactNode } = {}) {
  const brand = useBrand();
  const services = useServices();
  const setStatus = useSessionStore((s) => s.setStatus);
  const setUsername = useSessionStore((s) => s.setUsername);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [country, setCountry] = useState('');
  // Registration lives on the same screen: a new visitor creates a demo
  // account (user + funded account in the CRM's user store) and is signed in
  // with it immediately.
  const [mode, setMode] = useState<'sign-in' | 'register'>(() =>
    signupRequested() ? 'register' : 'sign-in',
  );
  // Off by default (MED-02): a 30-day session is an opt-in, not a surprise.
  const [remember, setRemember] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [logoFailed, setLogoFailed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Set when the password was right and the account asks for a second step.
  const [challenge, setChallenge] = useState<MfaChallenge | null>(null);
  // Signed in, and on the way to the address the visitor came from.
  const [leaving, setLeaving] = useState(false);

  // Every way in ends here: password, authenticator or recovery code,
  // passkey (alone or as the second step) and registration.
  const signedIn = useCallback(
    (username: string) => {
      forgetSignupRequest();
      forgetSignedOut();
      setUsername(username);
      if (leaveForReturnUrl()) {
        setLeaving(true);
        return;
      }
      setStatus('signed-in');
    },
    [setStatus, setUsername],
  );

  const failed = useCallback(
    (caught: unknown) => {
      const tradingError =
        caught instanceof PasskeyCancelled
          ? new TradingError({ kind: 'validation', message: caught.message })
          : TradingError.from(caught);
      setError(tradingError.message);
      setStatus('signed-out', tradingError.message);
    },
    [setStatus],
  );

  const onPasskey = useCallback(async () => {
    if (submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      const request = await services.auth.passkeySignInOptions();
      const credential = await getPasskey(request.publicKey);
      setStatus('signing-in');
      await services.auth.signInWithPasskey(request, credential, { remember });
      // A passkey names no email: ask the CRM whose account this is.
      const me = await services.auth.profile().catch(() => null);
      signedIn(me?.email ?? '');
    } catch (caught) {
      failed(caught);
    } finally {
      setSubmitting(false);
    }
  }, [submitting, services, remember, setStatus, signedIn, failed]);

  const onSubmit = useCallback(
    async (event: FormEvent) => {
      event.preventDefault();
      if (submitting) return;

      setSubmitting(true);
      setError(null);

      const trimmedEmail = email.trim();
      try {
        if (mode === 'register') {
          await services.auth.register({
            email: trimmedEmail,
            password,
            name: name.trim(),
            phone: phone.trim(),
            country,
            // The browser's zone is the best default for a self-service
            // sign-up; the profile can change it later.
            timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
          });
        }
        setStatus('signing-in');
        const outcome = await services.auth.signIn(trimmedEmail, password, { remember });
        if (outcome.status === 'mfa-required') {
          setChallenge(outcome.challenge);
          setPassword('');
          setStatus('signed-out');
          return;
        }
        signedIn(trimmedEmail);
      } catch (caught) {
        failed(caught);
      } finally {
        setSubmitting(false);
      }
    },
    [
      submitting,
      services,
      mode,
      email,
      password,
      name,
      phone,
      country,
      remember,
      setStatus,
      signedIn,
      failed,
    ],
  );

  if (leaving) {
    return <BrandedLoader label="Signed in. Taking you back…" />;
  }

  if (challenge) {
    return (
      <SecondStep
        challenge={challenge}
        onDone={() => signedIn(email.trim())}
        onBack={() => {
          setChallenge(null);
          setError(null);
        }}
      />
    );
  }

  return (
    <div className="flex h-full items-center justify-center bg-[var(--background-primary)] p-4">
      <div className="w-full max-w-sm">
        <div className="mb-6 text-center">
          {/* The full logo. It already spells the platform name, so the
              heading is only shown when the asset could not load. */}
          <BrandLogo
            variant="full"
            className="mx-auto mb-3 h-11 w-auto"
            onFail={() => setLogoFailed(true)}
          />
          <h1 className={cn('text-lg font-semibold', !logoFailed && 'sr-only')}>
            {brand.platformName}
          </h1>
          <p className="mt-1 text-xs text-text-muted">
            {mode === 'register'
              ? `Create your ${brand.brokerName} demo account`
              : `Sign in with your ${brand.brokerName} account`}
          </p>
        </div>

        {notice && (
          <div
            role="status"
            className="mb-3 rounded-lg border border-[var(--border-default)] bg-[var(--background-secondary)] px-4 py-2.5 text-center text-sm text-text-primary"
          >
            {notice}
          </div>
        )}

        <form
          onSubmit={onSubmit}
          className="space-y-3 rounded-lg border border-[var(--border-default)] bg-[var(--background-secondary)] p-4"
        >
          {mode === 'register' && (
            <Field label="Name" htmlFor="signin-name">
              <Input
                id="signin-name"
                type="text"
                autoComplete="name"
                maxLength={80}
                value={name}
                onChange={(event) => setName(event.target.value)}
                className="h-9 text-sm max-lg:h-11"
              />
            </Field>
          )}

          {mode === 'register' && (
            <div className="grid grid-cols-2 gap-3">
              <Field label="Phone (optional)" htmlFor="signin-phone">
                <Input
                  id="signin-phone"
                  type="tel"
                  autoComplete="tel"
                  inputMode="tel"
                  maxLength={20}
                  placeholder="+44 20 7946 0958"
                  value={phone}
                  onChange={(event) => setPhone(event.target.value)}
                  className="h-9 text-sm max-lg:h-11"
                />
              </Field>
              <Field label="Country (optional)" htmlFor="signin-country">
                <select
                  id="signin-country"
                  autoComplete="country"
                  value={country}
                  onChange={(event) => setCountry(event.target.value)}
                  className="h-9 w-full rounded-md border border-[var(--border-default)] bg-[var(--background-primary)] px-2 text-sm text-text-primary max-lg:h-11"
                >
                  <option value="">—</option>
                  {COUNTRIES.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </Field>
            </div>
          )}

          <Field label="Email" htmlFor="signin-email">
            <Input
              id="signin-email"
              type="email"
              autoComplete="username"
              required
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              className="h-9 text-sm max-lg:h-11"
            />
          </Field>

          <Field
            label="Password"
            htmlFor="signin-password"
            hint={mode === 'register' ? 'At least 8 characters.' : undefined}
          >
            <Input
              id="signin-password"
              type="password"
              autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
              required
              minLength={mode === 'register' ? 8 : undefined}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              className="h-9 text-sm max-lg:h-11"
            />
          </Field>

          <label className="flex items-center gap-2 text-xs text-text-secondary">
            <input
              type="checkbox"
              checked={remember}
              onChange={(event) => setRemember(event.target.checked)}
              className="h-4 w-4"
            />
            Keep me signed in for 30 days
          </label>

          {error && (
            <p role="alert" className="text-xs text-[var(--negative)]">
              {error}
            </p>
          )}

          <Button
            type="submit"
            variant="primary"
            size="lg"
            loading={submitting}
            className="w-full"
            disabled={email.trim() === '' || password === ''}
          >
            {mode === 'register' ? 'Create demo account' : 'Sign in'}
          </Button>

          {mode === 'sign-in' && passkeysSupported() && (
            <Button
              type="button"
              variant="secondary"
              size="lg"
              className="w-full"
              disabled={submitting}
              onClick={() => void onPasskey()}
            >
              <KeyRound className="me-2 h-4 w-4" aria-hidden />
              Sign in with a passkey
            </Button>
          )}

          {/* Registration is self-service against the CRM's user store: a new
              user gets one funded demo account and is signed in with it. */}
          <button
            type="button"
            onClick={() => {
              setMode(mode === 'register' ? 'sign-in' : 'register');
              setError(null);
            }}
            className="block w-full text-center text-xs text-text-secondary underline-offset-2 hover:text-text-primary hover:underline"
          >
            {mode === 'register'
              ? 'Already have an account? Sign in'
              : 'New here? Create a demo account'}
          </button>

          {/* HGH-01: a login form with no links is a dead end — a client who
              has forgotten their password had no route except a support
              ticket. The reset lives in the CRM, same as the credentials. */}
          {brand.forgotPasswordUrl && (
            <a
              href={brand.forgotPasswordUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="block text-center text-xs text-text-secondary underline-offset-2 hover:text-text-primary hover:underline"
            >
              Forgot password?
            </a>
          )}
        </form>

        {(brand.signUpUrl || brand.supportUrl) && (
          <nav
            aria-label="Account help"
            className="mt-4 flex flex-wrap justify-center gap-x-4 gap-y-1"
          >
            {brand.signUpUrl && (
              <a
                href={brand.signUpUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="text-xs text-text-secondary underline-offset-2 hover:text-text-primary hover:underline"
              >
                Open an account
              </a>
            )}
            {brand.supportUrl && (
              <a
                href={brand.supportUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="text-xs text-text-secondary underline-offset-2 hover:text-text-primary hover:underline"
              >
                Contact support
              </a>
            )}
          </nav>
        )}

        {brand.legalLinks.length > 0 && (
          <nav className="mt-4 flex flex-wrap justify-center gap-3">
            {brand.legalLinks.map((link) => (
              <a
                key={link.href}
                href={link.href}
                target="_blank"
                rel="noopener noreferrer"
                className="text-2xs text-text-muted hover:text-text-secondary"
              >
                {link.label}
              </a>
            ))}
          </nav>
        )}
      </div>
    </div>
  );
}

const METHOD_LABEL: Record<SecondFactor, string> = {
  totp: 'Authenticator app',
  passkey: 'Passkey',
  recovery: 'Recovery code',
};

/**
 * The second sign-in step: a code from the authenticator app, a passkey, or
 * one of the recovery codes. The password step is not repeated while the
 * challenge lives (five minutes, five tries).
 */
function SecondStep({
  challenge,
  onDone,
  onBack,
}: {
  challenge: MfaChallenge;
  onDone: () => void;
  onBack: () => void;
}) {
  const brand = useBrand();
  const services = useServices();
  const setStatus = useSessionStore((s) => s.setStatus);
  const methods = challenge.methods.filter((m) => m !== 'passkey' || passkeysSupported());
  const [method, setMethod] = useState<SecondFactor>(
    methods.includes('totp') ? 'totp' : (methods[0] ?? 'recovery'),
  );
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = async (work: () => Promise<unknown>) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      setStatus('signing-in');
      await work();
      onDone();
    } catch (caught) {
      const message =
        caught instanceof PasskeyCancelled ? caught.message : TradingError.from(caught).message;
      setError(message);
      setStatus('signed-out');
      // An expired or exhausted challenge cannot be retried: start over.
      if (caught instanceof TradingError && caught.code === 'auth.mfa_expired') onBack();
    } finally {
      setBusy(false);
    }
  };

  const submitCode = (event: FormEvent) => {
    event.preventDefault();
    void run(() =>
      services.auth.completeMfa(challenge, {
        method: method === 'recovery' ? 'recovery' : 'totp',
        code: code.trim(),
      }),
    );
  };

  const usePasskey = () =>
    void run(async () => {
      const publicKey = await services.auth.mfaPasskeyOptions(challenge);
      const credential = await getPasskey(publicKey);
      await services.auth.completeMfa(challenge, { method: 'passkey', credential });
    });

  return (
    <div className="flex h-full items-center justify-center bg-[var(--background-primary)] p-4">
      <div className="w-full max-w-sm">
        <div className="mb-6 text-center">
          <BrandLogo variant="full" className="mx-auto mb-3 h-11 w-auto" />
          <h1 className="text-lg font-semibold">Confirm it is you</h1>
          <p className="mt-1 text-xs text-text-muted">
            Your {brand.brokerName} account has two-step verification turned on.
          </p>
        </div>
        <form
          onSubmit={submitCode}
          className="space-y-3 rounded-lg border border-[var(--border-default)] bg-[var(--background-secondary)] p-4"
        >
          {methods.length > 1 && (
            <div role="group" aria-label="How to confirm" className="flex flex-wrap gap-1">
              {methods.map((m) => (
                <button
                  key={m}
                  type="button"
                  aria-pressed={m === method}
                  onClick={() => {
                    setMethod(m);
                    setCode('');
                    setError(null);
                  }}
                  className={cn(
                    'rounded px-2.5 py-1.5 text-xs',
                    m === method
                      ? 'bg-[var(--surface-raised)] font-medium text-text-primary'
                      : 'text-text-secondary hover:text-text-primary',
                  )}
                >
                  {METHOD_LABEL[m]}
                </button>
              ))}
            </div>
          )}

          {method === 'passkey' ? (
            <>
              <p className="text-sm text-text-secondary">
                Use the passkey saved on this device, your phone or your security key.
              </p>
              <Button
                type="button"
                variant="primary"
                size="lg"
                className="w-full"
                loading={busy}
                onClick={usePasskey}
              >
                <KeyRound className="me-2 h-4 w-4" aria-hidden />
                Use my passkey
              </Button>
            </>
          ) : (
            <>
              <Field
                label={method === 'totp' ? 'Code from your authenticator app' : 'Recovery code'}
                htmlFor="mfa-code"
                hint={
                  method === 'totp'
                    ? 'The 6-digit code your app shows now.'
                    : 'One of the codes you saved when you turned on two-step verification. Each works once.'
                }
              >
                <Input
                  id="mfa-code"
                  autoFocus
                  autoComplete="one-time-code"
                  inputMode={method === 'totp' ? 'numeric' : 'text'}
                  pattern={method === 'totp' ? '[0-9 ]{6,7}' : undefined}
                  maxLength={method === 'totp' ? 7 : 12}
                  required
                  value={code}
                  onChange={(event) => setCode(event.target.value)}
                  className="h-9 text-center font-mono text-base tracking-widest max-lg:h-11"
                />
              </Field>
              <Button
                type="submit"
                variant="primary"
                size="lg"
                loading={busy}
                className="w-full"
                disabled={code.trim() === ''}
              >
                Confirm
              </Button>
            </>
          )}

          {error && (
            <p role="alert" className="text-xs text-[var(--negative)]">
              {error}
            </p>
          )}

          <button
            type="button"
            onClick={onBack}
            className="block w-full text-center text-xs text-text-secondary underline-offset-2 hover:text-text-primary hover:underline"
          >
            Back to sign-in
          </button>
        </form>
      </div>
    </div>
  );
}
