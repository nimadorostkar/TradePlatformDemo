import { useEffect, useRef, useState, type FormEvent } from 'react';
import { KeyRound, ShieldCheck } from 'lucide-react';
import { Modal } from '@/components/ui/Modal';
import { Button, Field, Input } from '@/components/ui/primitives';
import { cn } from '@/components/ui/cn';
import { TradingError } from '@/domain/common/errors';
import { getPasskey, PasskeyCancelled, passkeysSupported } from '@/integrations/webauthn';
import { useClientAreaApi } from '../hooks';
import { settleStepUp, useStepUpStore, type StepUpChallenge, type StepUpMethod } from '../step-up';

const METHOD_LABEL: Record<StepUpMethod, string> = {
  totp: 'Authenticator app',
  passkey: 'Passkey',
  password: 'Password',
};

/**
 * Mounted once in the client area: shows the confirmation a sensitive
 * request asked for, and hands the resulting token back to that request.
 */
export function StepUpHost() {
  const pending = useStepUpStore((s) => s.pending);
  if (!pending) return null;
  // Keyed by action so a replaced request starts with a clean form.
  return <StepUpDialog key={pending.challenge.action} challenge={pending.challenge} />;
}

export function StepUpDialog({ challenge }: { challenge: StepUpChallenge }) {
  const api = useClientAreaApi();
  const methods = challenge.methods.filter((m) => m !== 'passkey' || passkeysSupported());
  const [method, setMethod] = useState<StepUpMethod>(methods[0] ?? 'password');
  const [value, setValue] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const cancel = () => settleStepUp(null);

  useEffect(() => {
    inputRef.current?.focus();
  }, [method]);

  const run = async (prove: () => Promise<string>) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      settleStepUp(await prove());
    } catch (caught) {
      setError(
        caught instanceof PasskeyCancelled ? caught.message : TradingError.from(caught).message,
      );
      setValue('');
    } finally {
      setBusy(false);
    }
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (method === 'passkey') return;
    void run(async () => {
      const proof =
        method === 'totp'
          ? ({ method: 'totp', code: value.trim() } as const)
          : ({ method: 'password', password: value } as const);
      return (await api.stepUp(challenge.action, proof)).token;
    });
  };

  const withPasskey = () =>
    void run(async () => {
      const request = await api.stepUpPasskeyOptions(challenge.action);
      const credential = await getPasskey(request.publicKey);
      return (
        await api.stepUp(challenge.action, {
          method: 'passkey',
          challengeId: request.challengeId,
          credential,
        })
      ).token;
    });

  return (
    <Modal
      title="Confirm it is you"
      titleId="step-up-title"
      onClose={cancel}
      className="max-w-sm"
      initialFocusRef={inputRef}
    >
      <form onSubmit={submit} className="mt-3 space-y-4">
        <div className="flex items-start gap-2 rounded border border-[var(--border-default)] bg-[var(--surface-raised)] px-3 py-2 text-sm">
          <ShieldCheck
            className="mt-0.5 h-4 w-4 shrink-0 text-[var(--brand-primary)]"
            aria-hidden
          />
          <p>
            You are about to: <strong>{challenge.actionLabel}</strong>. This needs a fresh
            confirmation, even though you are signed in.
          </p>
        </div>

        {methods.length > 1 && (
          <div role="group" aria-label="How to confirm" className="flex flex-wrap gap-1">
            {methods.map((m) => (
              <button
                key={m}
                type="button"
                aria-pressed={m === method}
                onClick={() => {
                  setMethod(m);
                  setValue('');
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
          <Button
            type="button"
            variant="primary"
            size="md"
            className="w-full"
            loading={busy}
            onClick={withPasskey}
          >
            <KeyRound className="me-2 h-4 w-4" aria-hidden />
            Use my passkey
          </Button>
        ) : (
          <Field
            label={method === 'totp' ? 'Code from your authenticator app' : 'Your password'}
            htmlFor="step-up-value"
          >
            <Input
              ref={inputRef}
              id="step-up-value"
              type={method === 'password' ? 'password' : 'text'}
              autoComplete={method === 'password' ? 'current-password' : 'one-time-code'}
              inputMode={method === 'totp' ? 'numeric' : undefined}
              maxLength={method === 'totp' ? 7 : 128}
              required
              value={value}
              onChange={(event) => setValue(event.target.value)}
              className={cn('h-9 text-sm', method === 'totp' && 'font-mono tracking-widest')}
            />
          </Field>
        )}

        {error && (
          <p role="alert" className="text-xs text-[var(--negative)]">
            {error}
          </p>
        )}

        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" size="md" onClick={cancel}>
            Cancel
          </Button>
          {method !== 'passkey' && (
            <Button
              type="submit"
              variant="primary"
              size="md"
              loading={busy}
              disabled={value.trim() === ''}
            >
              Confirm
            </Button>
          )}
        </div>
      </form>
    </Modal>
  );
}
