import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from '@/app/App';
import { env, EnvValidationError } from '@/app/config/env';
import { captureReferral } from '@/integrations/gateway/auth/referral';
import { captureArrival } from '@/features/auth/arrival';
import { placementFor } from '@/app/surfaces';
import '@/styles/global.css';

/**
 * Entry point.
 *
 * Configuration is validated FIRST. A misconfigured build fails loudly here
 * with the exact problem, rather than surfacing later as a confusing network
 * error against a wrong or insecure endpoint.
 */
function bootstrap(): void {
  const container = document.getElementById('root');
  if (!container) throw new Error('#root element is missing from index.html');

  try {
    env();
  } catch (error) {
    container.innerHTML = '';
    const pre = document.createElement('pre');
    pre.style.cssText =
      'padding:24px;font:13px/1.5 ui-monospace,monospace;color:#ea3943;white-space:pre-wrap';
    pre.textContent =
      error instanceof EnvValidationError ? error.message : `Configuration error: ${String(error)}`;
    container.appendChild(pre);
    return;
  }

  // A partner's ?ref= link: kept for registration, taken out of the address.
  try {
    captureReferral();
  } catch {
    // Never block the app over a referral.
  }

  // The client area's ?returnUrl= (where XFIV Trade wants the visitor back)
  // and ?signup=1: kept for the sign-in screen, taken out of the address.
  try {
    if (placementFor(window.location.pathname).surface === 'client-area') captureArrival();
  } catch {
    // Without them the visitor simply stays in the client area.
  }

  createRoot(container).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}

bootstrap();
