import { useSyncExternalStore } from 'react';
import fa from './fa';
import ar from './ar';

/**
 * The client area's languages: English, Persian and Arabic.
 *
 * The English text is the key: t('Deposit') looks the words up in the
 * Persian or Arabic dictionary and falls back to the English when a
 * translation is missing, so nothing ever shows blank. Variables go in
 * braces: t('Account {login} copies {name}.', { login, name }).
 *
 * The language and time zone come from the client's Profile. Persian and
 * Arabic read right to left: the client area sets <html lang dir> and uses
 * logical CSS (ms-/me-/ps-/pe-/start-/end-) so the layout mirrors. Digits
 * stay Latin in every language, so prices and amounts read the same as in
 * the trading terminal; Persian dates use the Persian calendar.
 *
 * Text the server sends (error messages, notifications) is in English.
 */

export type Locale = 'en' | 'fa' | 'ar';

export const LOCALES: Record<Locale, { label: string; dir: 'ltr' | 'rtl' }> = {
  en: { label: 'English', dir: 'ltr' },
  fa: { label: 'فارسی', dir: 'rtl' },
  ar: { label: 'العربية', dir: 'rtl' },
};

const DICTIONARIES: Record<Exclude<Locale, 'en'>, Readonly<Record<string, string>>> = { fa, ar };

let current: Locale = 'en';
let zone: string | undefined;
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** A Profile language as one of ours; any other falls back to English. */
export function toLocale(language: string | null | undefined): Locale {
  return language === 'fa' || language === 'ar' ? language : 'en';
}

/** An IANA zone the browser knows, or undefined for the browser's own. */
export function validTimeZone(name: string | null | undefined): string | undefined {
  if (!name) return undefined;
  try {
    new Intl.DateTimeFormat('en', { timeZone: name });
    return name;
  } catch {
    return undefined;
  }
}

/** Switches language and time zone (from the Profile). */
export function setLanguage(language: string | null | undefined, timeZone?: string | null) {
  const nextLocale = toLocale(language);
  const nextZone = validTimeZone(timeZone);
  if (nextLocale === current && nextZone === zone) return;
  current = nextLocale;
  zone = nextZone;
  listeners.forEach((listener) => listener());
}

export function getLocale(): Locale {
  return current;
}

/** The current language, re-rendering the caller when it changes. */
export function useLocale(): Locale {
  return useSyncExternalStore(subscribe, getLocale, getLocale);
}

/** The current time zone, re-rendering the caller when it changes. */
export function useTimeZone(): string | undefined {
  return useSyncExternalStore(
    subscribe,
    () => zone,
    () => zone,
  );
}

export function isRtl(locale: Locale = current): boolean {
  return LOCALES[locale].dir === 'rtl';
}

/**
 * The words in the current language. Unknown text comes back as it is, so
 * passing already-translated text through again is harmless.
 */
export function t(text: string, vars?: Readonly<Record<string, string | number>>): string {
  const translated = current === 'en' ? text : (DICTIONARIES[current][text] ?? text);
  if (!vars) return translated;
  return translated.replace(/\{(\w+)\}/g, (match, name: string) =>
    Object.prototype.hasOwnProperty.call(vars, name) ? String(vars[name]) : match,
  );
}

/** t() for a value that may not be text (a ReactNode prop): only strings are looked up. */
export function tNode<T>(value: T): T | string {
  return typeof value === 'string' ? t(value) : value;
}

/**
 * The locale Intl formatters use: the browser's for English (as before),
 * otherwise the language with Latin digits.
 */
export function intlLocale(locale: Locale = current): string | undefined {
  return locale === 'en' ? undefined : `${locale}-u-nu-latn`;
}

/** The Profile's time zone for formatters; undefined means the browser's. */
export function timeZone(): string | undefined {
  return zone;
}

/** The dictionary keys of a language, for tests. */
export function dictionary(locale: Exclude<Locale, 'en'>): Readonly<Record<string, string>> {
  return DICTIONARIES[locale];
}
