import { getLocale, isRtl, t } from '../i18n';

/**
 * "You have signed out." on the sign-in screen, after the client area's
 * sign-out or its /sign-out address (XFIV Trade's sign-out lands there). In
 * the client area's language when this page knows it; the sign-in screen
 * around it is English.
 */
export default function SignedOutNotice() {
  const locale = getLocale();
  return (
    <span lang={locale} dir={isRtl(locale) ? 'rtl' : 'ltr'}>
      {t('You have signed out.')}
    </span>
  );
}
