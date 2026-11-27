import { create } from 'zustand';

/**
 * Step-up: a sensitive change (a withdrawal, two-step settings, passkeys,
 * signing out other devices, a new phone number) asks the person to prove it
 * is them again, even inside a valid session. The CRM answers such a request
 * with 403 step_up_required; ClientAreaApi then asks here, the StepUpHost
 * dialog collects the proof, and the request is sent once more with the
 * short-lived token it produced. One request, one confirmation.
 */

export type StepUpMethod = 'totp' | 'passkey' | 'password';

export interface StepUpChallenge {
  action: string;
  /**
   * What is being confirmed, in words ("Withdraw funds"): the server's English,
   * or the fallback below. The dialog translates it where it is shown.
   */
  actionLabel: string;
  methods: StepUpMethod[];
}

interface Pending {
  challenge: StepUpChallenge;
  resolve: (token: string | null) => void;
}

interface StepUpState {
  pending: Pending | null;
}

export const useStepUpStore = create<StepUpState>(() => ({ pending: null }));

/** Asks the person to confirm; resolves to a step-up token, or null if they cancel. */
export function requestStepUp(challenge: StepUpChallenge): Promise<string | null> {
  return new Promise((resolve) => {
    // A newer request replaces one still open: the older caller hears "cancelled".
    useStepUpStore.getState().pending?.resolve(null);
    useStepUpStore.setState({ pending: { challenge, resolve } });
  });
}

/** Called by the dialog with the token, or null when it is dismissed. */
export function settleStepUp(token: string | null) {
  const pending = useStepUpStore.getState().pending;
  useStepUpStore.setState({ pending: null });
  pending?.resolve(token);
}

export function parseStepUpChallenge(body: unknown): StepUpChallenge | null {
  if (!body || typeof body !== 'object') return null;
  const b = body as { code?: unknown; action?: unknown; actionLabel?: unknown; methods?: unknown };
  if (b.code !== 'step_up_required' || typeof b.action !== 'string') return null;
  const methods = Array.isArray(b.methods)
    ? b.methods.filter(
        (m): m is StepUpMethod => m === 'totp' || m === 'passkey' || m === 'password',
      )
    : [];
  return {
    action: b.action,
    actionLabel: typeof b.actionLabel === 'string' ? b.actionLabel : 'Confirm this change',
    methods: methods.length > 0 ? methods : ['password'],
  };
}
