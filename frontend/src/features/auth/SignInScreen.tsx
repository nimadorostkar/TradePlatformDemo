import { useCallback, useState, type FormEvent, type ReactNode } from 'react';
import {
  ArrowBigUp,
  ArrowLeft,
  ArrowRight,
  CircleAlert,
  CircleCheck,
  Eye,
  EyeOff,
  Fingerprint,
  KeyRound,
  Lock,
  Mail,
  ShieldCheck,
  Sparkles,
  User,
} from 'lucide-react';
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
import { AuthStage } from './AuthStage';
import './auth.css';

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
  const [error, setError] = useState<string | null>(null);
  const [emailTouched, setEmailTouched] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [capsLock, setCapsLock] = useState(false);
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

  const trimmed = email.trim();
  const emailValid = EMAIL_RE.test(trimmed);
  const suggestion = emailValid ? suggestEmail(trimmed) : null;
  const strength = passwordStrength(password);
  const registering = mode === 'register';

  return (
    <AuthShell>
      <div className="xa-in" style={{ ['--i' as string]: 0 }}>
        <h1 className="xa-title" key={mode}>
          <Words
            text={registering ? 'Open your free demo account' : 'Welcome back to the markets'}
            accent={registering ? 'free demo' : 'markets'}
          />
        </h1>
        <p className="xa-sub">
          {registering
            ? `Practise with virtual funds on ${brand.brokerName}. No card needed.`
            : `Sign in with your ${brand.brokerName} account to continue.`}
        </p>
      </div>

      <div
        role="tablist"
        aria-label="Sign in or create an account"
        data-mode={mode}
        className="xa-tabs xa-in mt-7"
        style={{ ['--i' as string]: 1 }}
      >
        <span className="xa-tabs__thumb" aria-hidden />
        {(['sign-in', 'register'] as const).map((m) => (
          <button
            key={m}
            type="button"
            role="tab"
            aria-selected={mode === m}
            onClick={() => {
              setMode(m);
              setError(null);
            }}
          >
            {m === 'sign-in' ? 'Log in' : 'Create account'}
          </button>
        ))}
      </div>

      {notice && (
        <div
          role="status"
          className="xa-in mt-4 rounded-[14px] bg-[var(--background-secondary)] px-4 py-3 text-sm text-text-primary"
        >
          {notice}
        </div>
      )}

      <form onSubmit={onSubmit} noValidate className="mt-6 space-y-4">
        {!registering && passkeysSupported() && (
          <div className="xa-in space-y-4" style={{ ['--i' as string]: 2 }}>
            <button
              type="button"
              className="xa-ghost"
              disabled={submitting}
              onClick={() => void onPasskey()}
            >
              <Fingerprint className="h-[18px] w-[18px]" aria-hidden />
              Sign in with a passkey
            </button>
            <div className="xa-or">or with email</div>
          </div>
        )}

        {registering && (
          <div className="xa-in" style={{ ['--i' as string]: 2 }}>
            <label className="xa-label" htmlFor="signin-name">
              Name
            </label>
            <div className="xa-field">
              <User aria-hidden />
              <input
                id="signin-name"
                type="text"
                autoComplete="name"
                maxLength={80}
                placeholder="Your full name"
                value={name}
                onChange={(event) => setName(event.target.value)}
              />
            </div>
          </div>
        )}

        {registering && (
          <div className="xa-in grid grid-cols-2 gap-3" style={{ ['--i' as string]: 3 }}>
            <div>
              <label className="xa-label" htmlFor="signin-phone">
                Phone (optional)
              </label>
              <div className="xa-field">
                <input
                  id="signin-phone"
                  type="tel"
                  autoComplete="tel"
                  inputMode="tel"
                  maxLength={20}
                  placeholder="+44 20 7946 0958"
                  value={phone}
                  onChange={(event) => setPhone(event.target.value)}
                />
              </div>
            </div>
            <div>
              <label className="xa-label" htmlFor="signin-country">
                Country (optional)
              </label>
              <div className="xa-field">
                <select
                  id="signin-country"
                  autoComplete="country"
                  value={country}
                  onChange={(event) => setCountry(event.target.value)}
                >
                  <option value="">—</option>
                  {COUNTRIES.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>
        )}

        <div className="xa-in" style={{ ['--i' as string]: 4 }}>
          <label className="xa-label" htmlFor="signin-email">
            Email
          </label>
          <div
            className="xa-field"
            data-invalid={emailTouched && trimmed !== '' && !emailValid ? '' : undefined}
          >
            <Mail aria-hidden />
            <input
              id="signin-email"
              type="email"
              autoComplete="username"
              inputMode="email"
              required
              placeholder="you@example.com"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              onBlur={() => setEmailTouched(true)}
              aria-invalid={emailTouched && trimmed !== '' && !emailValid}
              aria-describedby="signin-email-hint"
            />
            {emailValid && (
              <span className="xa-field__end">
                <CircleCheck className="xa-ok h-[18px] w-[18px]" aria-label="Looks good" />
              </span>
            )}
          </div>
          <div id="signin-email-hint">
            {suggestion && (
              <p className="xa-hint">
                <Sparkles className="h-3.5 w-3.5" aria-hidden />
                <span>
                  Did you mean{' '}
                  <button type="button" onClick={() => setEmail(suggestion)}>
                    {suggestion}
                  </button>
                  ?
                </span>
              </p>
            )}
            {!suggestion && emailTouched && trimmed !== '' && !emailValid && (
              <p className="xa-hint xa-hint--warn">That doesn’t look like an email address yet.</p>
            )}
          </div>
        </div>

        <div className="xa-in" style={{ ['--i' as string]: 5 }}>
          <div className="flex items-baseline justify-between">
            <label className="xa-label" htmlFor="signin-password">
              Password
            </label>
            {!registering && brand.forgotPasswordUrl && (
              <a
                href={brand.forgotPasswordUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="mb-1.5 text-xs font-semibold text-text-secondary hover:text-text-primary"
              >
                Forgot password?
              </a>
            )}
          </div>
          <div className="xa-field">
            <Lock aria-hidden />
            <input
              id="signin-password"
              type={showPassword ? 'text' : 'password'}
              autoComplete={registering ? 'new-password' : 'current-password'}
              required
              minLength={registering ? 8 : undefined}
              placeholder={registering ? 'At least 8 characters' : 'Your password'}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              onKeyDown={(event) => setCapsLock(event.getModifierState('CapsLock'))}
              onKeyUp={(event) => setCapsLock(event.getModifierState('CapsLock'))}
              onBlur={() => setCapsLock(false)}
            />
            <span className="xa-field__end">
              <button
                type="button"
                className="xa-eye"
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                aria-pressed={showPassword}
                onClick={() => setShowPassword((v) => !v)}
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </span>
          </div>
          {capsLock && (
            <p className="xa-hint xa-hint--warn">
              <ArrowBigUp className="h-3.5 w-3.5" aria-hidden />
              Caps Lock is on.
            </p>
          )}
          {registering && password !== '' && (
            <>
              <div className="xa-meter" aria-hidden>
                {[0, 1, 2, 3].map((i) => (
                  <span
                    key={i}
                    style={i < strength.score ? { background: strength.color } : undefined}
                  />
                ))}
              </div>
              <p className="mt-1.5 text-xs text-text-muted">
                <span className="font-semibold" style={{ color: strength.color }}>
                  {strength.label}
                </span>
                {strength.tip && ` · ${strength.tip}`}
              </p>
            </>
          )}
        </div>

        <label
          className="xa-in flex cursor-pointer items-center gap-3 text-sm text-text-secondary"
          style={{ ['--i' as string]: 6 }}
        >
          <input
            type="checkbox"
            className="peer sr-only"
            checked={remember}
            onChange={(event) => setRemember(event.target.checked)}
          />
          <span className="xa-switch" aria-hidden />
          Keep me signed in for 30 days
        </label>

        {error && (
          <p role="alert" className="xa-error" key={error}>
            <CircleAlert className="mt-px h-4 w-4 shrink-0" aria-hidden />
            {error}
          </p>
        )}

        <div className="xa-in pt-1" style={{ ['--i' as string]: 7 }}>
          <button
            type="submit"
            className="xa-submit"
            data-busy={submitting ? '' : undefined}
            aria-busy={submitting}
            disabled={submitting || trimmed === '' || password === ''}
          >
            {registering ? 'Create demo account' : 'Sign in'}
            <ArrowRight className="h-[18px] w-[18px]" aria-hidden />
          </button>
        </div>

        {(brand.signUpUrl || brand.supportUrl) && (
          <nav
            aria-label="Account help"
            className="xa-in flex flex-wrap justify-center gap-x-5 gap-y-1 pt-1"
            style={{ ['--i' as string]: 8 }}
          >
            {brand.signUpUrl && (
              <a
                href={brand.signUpUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="text-xs font-semibold text-text-secondary hover:text-text-primary"
              >
                Open a live account
              </a>
            )}
            {brand.supportUrl && (
              <a
                href={brand.supportUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="text-xs font-semibold text-text-secondary hover:text-text-primary"
              >
                Contact support
              </a>
            )}
          </nav>
        )}
      </form>
    </AuthShell>
  );
}

/**
 * The page frame every sign-in step shares: logo and legal links around the
 * form on one side, the moving brand stage on the other.
 */
function AuthShell({ children }: { children: ReactNode }) {
  const brand = useBrand();
  return (
    <div className="xa">
      <div className="xa-side">
        <header className="xa-in flex items-center justify-between">
          <BrandLogo variant="full" className="h-8 w-auto" />
          <span className="inline-flex items-center gap-1.5 text-xs text-text-muted">
            <ShieldCheck className="h-3.5 w-3.5" aria-hidden />
            Encrypted connection
          </span>
        </header>
        <main className="xa-form-wrap">{children}</main>
        {brand.legalLinks.length > 0 && (
          <footer className="flex flex-wrap justify-center gap-4">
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
          </footer>
        )}
      </div>
      <AuthStage>
        <div className="xa-stage__top justify-end">
          <span className="xa-live">
            <i />
            Markets live
          </span>
        </div>
      </AuthStage>
    </div>
  );
}

/** A heading that arrives word by word; `accent` words take the brand colour. */
function Words({ text, accent }: { text: string; accent?: string }) {
  const marked = new Set(accent?.split(' ') ?? []);
  return (
    <>
      {text.split(' ').map((word, i) => (
        <span key={i}>
          <span className="xa-word" style={{ ['--w' as string]: i }}>
            {marked.has(word) ? <em>{word}</em> : word}
          </span>{' '}
        </span>
      ))}
    </>
  );
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const COMMON_DOMAINS = [
  'gmail.com',
  'yahoo.com',
  'hotmail.com',
  'outlook.com',
  'icloud.com',
  'live.com',
  'proton.me',
  'protonmail.com',
  'aol.com',
  'mail.com',
];

/**
 * "robin@gmial.com" → "robin@gmail.com": a typo in a well-known domain is a
 * sign-in that fails for a reason the trader cannot see. Only close misses
 * (edit distance 1–2) of the common providers are suggested.
 */
function suggestEmail(email: string): string | null {
  const at = email.lastIndexOf('@');
  const domain = email.slice(at + 1).toLowerCase();
  if (COMMON_DOMAINS.includes(domain)) return null;
  let best: string | null = null;
  let bestDistance = 3;
  for (const candidate of COMMON_DOMAINS) {
    const d = editDistance(domain, candidate);
    if (d < bestDistance) {
      best = candidate;
      bestDistance = d;
    }
  }
  return best ? `${email.slice(0, at)}@${best}` : null;
}

function editDistance(a: string, b: string): number {
  const row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let prev = row[0]!;
    row[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = row[j]!;
      row[j] = Math.min(row[j]! + 1, row[j - 1]! + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = tmp;
    }
  }
  return row[b.length]!;
}

function passwordStrength(pw: string): {
  score: number;
  label: string;
  color: string;
  tip: string | null;
} {
  let score = 0;
  if (pw.length >= 8) score++;
  if (pw.length >= 12) score++;
  if (/[a-z]/.test(pw) && /[A-Z]/.test(pw)) score++;
  if (/\d/.test(pw) && /[^A-Za-z0-9]/.test(pw)) score++;
  if (pw.length < 8) score = Math.min(score, 1);
  const levels = [
    { label: 'Too short', color: 'var(--negative)' },
    { label: 'Weak', color: 'var(--negative)' },
    { label: 'Fair', color: 'var(--warning)' },
    { label: 'Good', color: 'var(--brand-text)' },
    { label: 'Strong', color: 'var(--positive)' },
  ];
  const level = levels[pw.length < 8 ? 0 : Math.max(1, score)]!;
  const tip =
    pw.length < 8
      ? `${8 - pw.length} more character${8 - pw.length === 1 ? '' : 's'}`
      : score < 3
        ? 'mix upper and lower case, numbers and a symbol'
        : null;
  return { score: Math.max(1, score), ...level, tip };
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

  const confirmCode = (value: string) =>
    void run(() =>
      services.auth.completeMfa(challenge, {
        method: method === 'recovery' ? 'recovery' : 'totp',
        code: value.trim(),
      }),
    );

  const submitCode = (event: FormEvent) => {
    event.preventDefault();
    confirmCode(code);
  };

  const usePasskey = () =>
    void run(async () => {
      const publicKey = await services.auth.mfaPasskeyOptions(challenge);
      const credential = await getPasskey(publicKey);
      await services.auth.completeMfa(challenge, { method: 'passkey', credential });
    });

  return (
    <AuthShell>
      <div className="xa-in">
        <span className="mb-5 grid h-12 w-12 place-items-center rounded-[16px] bg-[var(--brand-primary)] text-[var(--brand-primary-contrast)]">
          <ShieldCheck className="h-6 w-6" aria-hidden />
        </span>
        <h1 className="xa-title">
          <Words text="Confirm it’s you" accent="you" />
        </h1>
        <p className="xa-sub">
          Your {brand.brokerName} account has two-step verification turned on.
        </p>
      </div>
      <form onSubmit={submitCode} className="mt-7 space-y-5">
        {methods.length > 1 && (
          <div
            role="group"
            aria-label="How to confirm"
            className="xa-in flex flex-wrap gap-1.5"
            style={{ ['--i' as string]: 1 }}
          >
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
                  'h-9 rounded-full px-4 text-xs font-semibold transition-colors',
                  m === method
                    ? 'bg-[var(--text-primary)] text-[var(--background-primary)]'
                    : 'bg-[var(--background-secondary)] text-text-secondary hover:text-text-primary',
                )}
              >
                {METHOD_LABEL[m]}
              </button>
            ))}
          </div>
        )}

        {method === 'passkey' ? (
          <div className="xa-in space-y-4" style={{ ['--i' as string]: 2 }}>
            <p className="text-sm text-text-secondary">
              Use the passkey saved on this device, your phone or your security key.
            </p>
            <button
              type="button"
              className="xa-submit"
              data-busy={busy ? '' : undefined}
              disabled={busy}
              onClick={usePasskey}
            >
              <KeyRound className="h-[18px] w-[18px]" aria-hidden />
              Use my passkey
            </button>
          </div>
        ) : (
          <div className="xa-in space-y-5" style={{ ['--i' as string]: 2 }}>
            <div>
              <label className="xa-label" htmlFor="mfa-code">
                {method === 'totp' ? 'Code from your authenticator app' : 'Recovery code'}
              </label>
              {method === 'totp' ? (
                <OtpInput value={code} onChange={setCode} onComplete={confirmCode} />
              ) : (
                <div className="xa-field">
                  <KeyRound aria-hidden />
                  <input
                    id="mfa-code"
                    autoFocus
                    autoComplete="one-time-code"
                    maxLength={12}
                    required
                    placeholder="xxxx-xxxx"
                    value={code}
                    onChange={(event) => setCode(event.target.value)}
                    className="font-mono tracking-widest"
                  />
                </div>
              )}
              <p className="mt-2 text-xs text-text-muted">
                {method === 'totp'
                  ? 'The 6-digit code your app shows now. Pasting works too.'
                  : 'One of the codes you saved when you turned on two-step verification. Each works once.'}
              </p>
            </div>
            <button
              type="submit"
              className="xa-submit"
              data-busy={busy ? '' : undefined}
              aria-busy={busy}
              disabled={busy || code.trim() === ''}
            >
              Confirm
              <ArrowRight className="h-[18px] w-[18px]" aria-hidden />
            </button>
          </div>
        )}

        {error && (
          <p role="alert" className="xa-error" key={error}>
            <CircleAlert className="mt-px h-4 w-4 shrink-0" aria-hidden />
            {error}
          </p>
        )}

        <button
          type="button"
          onClick={onBack}
          className="mx-auto flex items-center gap-1.5 text-sm font-semibold text-text-secondary hover:text-text-primary"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden />
          Back to sign-in
        </button>
      </form>
    </AuthShell>
  );
}

/**
 * Six boxes for a 6-digit code, backed by ONE real input: typing, pasting,
 * the phone's one-time-code autofill and screen readers all see a normal
 * text field. A full code submits itself.
 */
function OtpInput({
  value,
  onChange,
  onComplete,
}: {
  value: string;
  onChange: (next: string) => void;
  onComplete: (code: string) => void;
}) {
  const [focused, setFocused] = useState(false);
  const digits = value.replace(/\D/g, '').slice(0, 6);
  return (
    <div className="xa-otp">
      {Array.from({ length: 6 }, (_, i) => (
        <span
          key={i}
          className="xa-otp__box"
          data-active={focused && i === Math.min(digits.length, 5) ? '' : undefined}
          aria-hidden
        >
          {digits[i] ?? ''}
        </span>
      ))}
      <input
        id="mfa-code"
        autoFocus
        autoComplete="one-time-code"
        inputMode="numeric"
        pattern="[0-9 ]{6,7}"
        maxLength={7}
        required
        value={value}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        onChange={(event) => {
          const next = event.target.value.replace(/[^\d ]/g, '').slice(0, 7);
          onChange(next);
          if (next.replace(/\D/g, '').length === 6) onComplete(next);
        }}
      />
    </div>
  );
}
