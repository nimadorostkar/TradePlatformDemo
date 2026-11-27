import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Button, Field, Input } from '@/components/ui/primitives';
import { COUNTRIES } from '@/features/auth/countries';
import type { ClientUser } from '../api';
import { formatDateTime, paKeys, useClientAreaApi, useMe } from '../hooks';
import {
  Card,
  ErrorNotice,
  ErrorState,
  LoadingState,
  Notice,
  PageHeader,
  SectionTitle,
  Select,
  SharedDemoNotice,
} from '../components/ui';
import { Masked } from '../components/status';
import { ROUTES, useLinkClick } from '../router';
import { errorMessage, errorReference } from '../components/format';
import { intlLocale, t, useLocale } from '../i18n';

/** Every language a profile can hold, by its own name (never translated). */
const LANGUAGES = [
  ['en', 'English'],
  ['de', 'Deutsch'],
  ['es', 'Español'],
  ['fr', 'Français'],
  ['pt', 'Português'],
  ['ar', 'العربية'],
  ['fa', 'فارسی'],
  ['tr', 'Türkçe'],
  ['zh', '中文'],
  ['ja', '日本語'],
] as const;

/** The languages the client area itself is shown in; the others keep it in English. */
const INTERFACE_LANGUAGES: ReadonlySet<string> = new Set(['en', 'fa', 'ar']);

export default function ProfilePage() {
  const me = useMe();
  const toVerification = useLinkClick(ROUTES.verification);
  const toSecurity = useLinkClick(ROUTES.security);
  if (me.isPending) return <LoadingState label="Loading your profile…" />;
  if (me.isError || !me.data) {
    return (
      <ErrorState
        title="Could not load your profile"
        description={me.isError ? errorMessage(me.error) : undefined}
        reference={errorReference(me.error)}
        onRetry={() => void me.refetch()}
      />
    );
  }
  const [beforeLink, afterLink = ''] = t(
    'Your password, two-step verification and signed-in devices are under {link}.',
  ).split('{link}');
  return (
    <>
      <PageHeader
        title="Profile"
        description="Your personal and contact details, language and time zone."
      />
      <SharedDemoNotice shared={me.data.sharedDemo} />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="space-y-6">
          <ProfileForm user={me.data} />
        </div>
        <Card className="h-fit p-5">
          <SectionTitle>Account</SectionTitle>
          <dl className="space-y-3 text-sm">
            <div>
              <dt className="text-xs text-text-secondary">{t('Email')}</dt>
              <dd className="font-medium">{me.data.email}</dd>
            </div>
            <div>
              <dt className="text-xs text-text-secondary">{t('Client since')}</dt>
              <dd className="font-medium">{formatDateTime(me.data.createdAt)}</dd>
            </div>
            <div>
              <dt className="text-xs text-text-secondary">{t('Verification level')}</dt>
              <dd className="font-medium">
                {t('{level} of {total}', { level: me.data.verificationLevel, total: 3 })}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-text-secondary">{t('Residential address')}</dt>
              <dd className="font-medium">
                {me.data.address ? (
                  <Masked value={me.data.address} visibleTail={6} label="address" />
                ) : (
                  <a
                    href={ROUTES.verification}
                    onClick={toVerification}
                    className="text-[var(--brand-text)] hover:underline"
                  >
                    {t('Add it in Verification')}
                  </a>
                )}
              </dd>
            </div>
          </dl>
          <p className="mt-4 text-xs text-text-muted">
            {beforeLink}
            <a
              href={ROUTES.security}
              onClick={toSecurity}
              className="text-[var(--brand-text)] underline"
            >
              {t('Security')}
            </a>
            {afterLink}
          </p>
        </Card>
      </div>
    </>
  );
}

function ProfileForm({ user }: { user: ClientUser }) {
  const api = useClientAreaApi();
  const queryClient = useQueryClient();
  const [form, setForm] = useState({
    name: user.name,
    phone: user.phone,
    country: user.country,
    city: user.city,
    language: user.language || 'en',
    timezone: user.timezone || 'UTC',
  });
  const [saved, setSaved] = useState(false);
  // A changed phone number pauses withdrawals; say so beside "saved".
  const [phoneChanged, setPhoneChanged] = useState(false);
  const [heldUntil, setHeldUntil] = useState<string | null>(null);
  useEffect(() => {
    setForm({
      name: user.name,
      phone: user.phone,
      country: user.country,
      city: user.city,
      language: user.language || 'en',
      timezone: user.timezone || 'UTC',
    });
  }, [user]);

  const save = useMutation({
    mutationFn: () => api.updateProfile(form),
    onSuccess: (updated) => {
      setPhoneChanged(user.phone.trim() !== '' && updated.phone !== user.phone);
      setHeldUntil(updated.withdrawalsHeldUntil ?? null);
      queryClient.setQueryData(paKeys.me, updated);
      void queryClient.invalidateQueries({ queryKey: paKeys.verification });
      void queryClient.invalidateQueries({ queryKey: paKeys.security });
      setSaved(true);
    },
  });
  const set = (key: keyof typeof form) => (event: { target: { value: string } }) => {
    setSaved(false);
    setForm((f) => ({ ...f, [key]: event.target.value }));
  };
  const zones = timeZones(form.timezone);
  const countries = useCountries();

  return (
    <Card
      as="form"
      className="p-5"
      onSubmit={(event) => {
        event.preventDefault();
        save.mutate();
      }}
    >
      <SectionTitle>Personal details</SectionTitle>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t('Full name')} htmlFor="pf-name">
          <Input
            id="pf-name"
            value={form.name}
            onChange={set('name')}
            className="h-9 text-sm"
            maxLength={80}
            required
          />
        </Field>
        <Field
          label={t('Phone')}
          htmlFor="pf-phone"
          hint={t('With country code, e.g. +44 20 7946 0958')}
        >
          <Input
            id="pf-phone"
            type="tel"
            dir="ltr"
            value={form.phone}
            onChange={set('phone')}
            className="h-9 text-sm"
            required
          />
        </Field>
        <Field label={t('Country')} htmlFor="pf-country">
          <Select id="pf-country" value={form.country} onChange={set('country')} required>
            <option value="">—</option>
            {countries.map((c) => (
              <option key={c.code} value={c.code}>
                {c.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t('City')} htmlFor="pf-city">
          <Input
            id="pf-city"
            value={form.city}
            onChange={set('city')}
            className="h-9 text-sm"
            maxLength={80}
            required
          />
        </Field>
        <Field
          label={t('Language')}
          htmlFor="pf-language"
          hint={t('Changes the language of the client area after you save.')}
        >
          <Select id="pf-language" value={form.language} onChange={set('language')}>
            {LANGUAGES.map(([code, nativeName]) => (
              <option key={code} value={code}>
                {INTERFACE_LANGUAGES.has(code)
                  ? nativeName
                  : `${nativeName} — ${t('English interface')}`}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t('Time zone')} htmlFor="pf-timezone">
          <Select id="pf-timezone" value={form.timezone} onChange={set('timezone')}>
            {zones.map((z) => (
              <option key={z} value={z}>
                {z}
              </option>
            ))}
          </Select>
        </Field>
      </div>
      {save.isError && <ErrorNotice error={save.error} className="mt-4" />}
      {saved && (
        <Notice tone="success" className="mt-4">
          {t('Profile saved.')}
          {phoneChanged && heldUntil
            ? ` ${t('Your phone number changed, so withdrawals are paused until {date}.', {
                date: formatDateTime(heldUntil),
              })}`
            : ''}
        </Notice>
      )}
      <div className="mt-5">
        <Button type="submit" variant="primary" size="md" loading={save.isPending}>
          {t('Save changes')}
        </Button>
      </div>
    </Card>
  );
}

/**
 * The countries by name in the client's language (the browser knows the
 * names), sorted for that language; in English, the list as written.
 */
function useCountries(): ReadonlyArray<{ code: string; name: string }> {
  const locale = useLocale();
  return useMemo(() => {
    if (locale === 'en') return COUNTRIES;
    let names: Intl.DisplayNames | null = null;
    try {
      names = new Intl.DisplayNames(intlLocale(locale), { type: 'region' });
    } catch {
      names = null;
    }
    const collator = new Intl.Collator(intlLocale(locale));
    return COUNTRIES.map((c) => ({ code: c.code, name: names?.of(c.code) ?? c.name })).sort(
      (a, b) => collator.compare(a.name, b.name),
    );
  }, [locale]);
}

function timeZones(current: string): string[] {
  let zones: string[] = [];
  try {
    zones =
      (Intl as unknown as { supportedValuesOf?: (k: string) => string[] }).supportedValuesOf?.(
        'timeZone',
      ) ?? [];
  } catch {
    zones = [];
  }
  if (zones.length === 0)
    zones = [
      'UTC',
      'Europe/London',
      'Europe/Berlin',
      'Asia/Dubai',
      'Asia/Tehran',
      'Asia/Singapore',
      'America/New_York',
    ];
  if (current && !zones.includes(current)) zones = [current, ...zones];
  return zones;
}
