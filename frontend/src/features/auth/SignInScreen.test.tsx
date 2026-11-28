import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { DEFAULT_BRAND } from '@/app/config/brand';
import { useSessionStore } from '@/stores/session-store';

/**
 * The client area's sign-in: ?signup=1 opens the registration form, and every
 * way in — password, authenticator code, recovery code, passkey, registration
 * — goes on to the return address XFIV Trade asked for, when there is one
 * (features/auth/arrival.ts decides whether there is).
 */

const leaveForReturnUrl = vi.fn(() => false);
let signupAsked = false;
vi.mock('./arrival', () => ({
  leaveForReturnUrl: () => leaveForReturnUrl(),
  signupRequested: () => signupAsked,
  forgetSignupRequest: () => {
    signupAsked = false;
  },
}));

vi.mock('@/app/providers/brand-provider', () => ({ useBrand: () => DEFAULT_BRAND }));

const auth = {
  signIn: vi.fn(),
  completeMfa: vi.fn(),
  register: vi.fn(),
  passkeySignInOptions: vi.fn(),
  signInWithPasskey: vi.fn(),
  mfaPasskeyOptions: vi.fn(),
  profile: vi.fn(),
};
vi.mock('@/app/providers/services', () => ({ useServices: () => ({ auth }) }));

vi.mock('@/integrations/webauthn', () => ({
  passkeysSupported: () => true,
  getPasskey: vi.fn(async () => ({ id: 'credential' })),
  PasskeyCancelled: class PasskeyCancelled extends Error {},
}));

const { SignInScreen } = await import('./SignInScreen');

const challenge = { mfaToken: 'mfa', methods: ['totp', 'recovery'] };

beforeEach(() => {
  signupAsked = false;
  leaveForReturnUrl.mockReset();
  leaveForReturnUrl.mockReturnValue(false);
  for (const fn of Object.values(auth)) fn.mockReset();
  auth.signIn.mockResolvedValue({ status: 'signed-in' });
  auth.completeMfa.mockResolvedValue(undefined);
  auth.register.mockResolvedValue(undefined);
  auth.passkeySignInOptions.mockResolvedValue({ publicKey: {} });
  auth.signInWithPasskey.mockResolvedValue(undefined);
  auth.profile.mockResolvedValue({ email: 'robin@example.test' });
  useSessionStore.setState({ status: 'signed-out', username: null });
});

async function signInWithPassword(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByLabelText('Email'), 'robin@example.test');
  await user.type(screen.getByLabelText('Password'), 'correct-password');
  await user.click(screen.getByRole('button', { name: 'Sign in' }));
}

describe('?signup=1', () => {
  it('opens the registration form', () => {
    signupAsked = true;
    render(<SignInScreen />);
    expect(screen.getByRole('button', { name: 'Create demo account' })).toBeInTheDocument();
    expect(screen.getByLabelText('Name')).toBeInTheDocument();
  });

  it('opens sign-in otherwise', () => {
    render(<SignInScreen />);
    expect(screen.getByRole('button', { name: 'Sign in' })).toBeInTheDocument();
    expect(screen.queryByLabelText('Name')).not.toBeInTheDocument();
  });
});

describe('the notice', () => {
  it('shows what it is given above the form', () => {
    render(<SignInScreen notice="You have signed out." />);
    expect(screen.getByRole('status')).toHaveTextContent('You have signed out.');
  });
});

describe('after signing in', () => {
  it('enters the client area when no return address is kept', async () => {
    const user = userEvent.setup();
    render(<SignInScreen />);
    await signInWithPassword(user);
    await waitFor(() => expect(useSessionStore.getState().status).toBe('signed-in'));
    expect(leaveForReturnUrl).toHaveBeenCalledTimes(1);
  });

  it('goes back to XFIV Trade after a password', async () => {
    leaveForReturnUrl.mockReturnValue(true);
    const user = userEvent.setup();
    render(<SignInScreen />);
    await signInWithPassword(user);
    expect(await screen.findByText(/taking you back/i)).toBeInTheDocument();
    expect(leaveForReturnUrl).toHaveBeenCalledTimes(1);
    // The client area does not start up behind the departing page.
    expect(useSessionStore.getState().status).not.toBe('signed-in');
  });

  it.each([
    ['an authenticator code', 'Authenticator app', 'Code from your authenticator app', '123456'],
    ['a recovery code', 'Recovery code', 'Recovery code', 'abcd-efgh'],
  ])('goes back after %s', async (_, tab, label, code) => {
    leaveForReturnUrl.mockReturnValue(true);
    auth.signIn.mockResolvedValue({ status: 'mfa-required', challenge });
    const user = userEvent.setup();
    render(<SignInScreen />);
    await signInWithPassword(user);
    await user.click(await screen.findByRole('button', { name: tab }));
    await user.type(screen.getByLabelText(label), code);
    // A full 6-digit authenticator code submits itself; a recovery code
    // waits for Confirm.
    const confirm = screen.queryByRole('button', { name: 'Confirm' });
    if (confirm) await user.click(confirm);
    expect(await screen.findByText(/taking you back/i)).toBeInTheDocument();
    expect(auth.completeMfa).toHaveBeenCalledWith(challenge, expect.objectContaining({ code }));
    expect(leaveForReturnUrl).toHaveBeenCalledTimes(1);
  });

  it('goes back after a passkey', async () => {
    leaveForReturnUrl.mockReturnValue(true);
    const user = userEvent.setup();
    render(<SignInScreen />);
    await user.click(screen.getByRole('button', { name: 'Sign in with a passkey' }));
    expect(await screen.findByText(/taking you back/i)).toBeInTheDocument();
    expect(auth.signInWithPasskey).toHaveBeenCalled();
    expect(leaveForReturnUrl).toHaveBeenCalledTimes(1);
  });

  it('goes back after a registration', async () => {
    leaveForReturnUrl.mockReturnValue(true);
    signupAsked = true;
    const user = userEvent.setup();
    render(<SignInScreen />);
    await user.type(screen.getByLabelText('Name'), 'Robin Stackwell');
    await user.type(screen.getByLabelText('Email'), 'robin@example.test');
    await user.type(screen.getByLabelText('Password'), 'correct-password');
    await user.click(screen.getByRole('button', { name: 'Create demo account' }));
    expect(await screen.findByText(/taking you back/i)).toBeInTheDocument();
    expect(auth.register).toHaveBeenCalled();
    expect(leaveForReturnUrl).toHaveBeenCalledTimes(1);
    // A registration answers the ?signup=1 request.
    expect(signupAsked).toBe(false);
  });
});
