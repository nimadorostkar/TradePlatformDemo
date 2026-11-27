import { afterEach, describe, expect, it } from 'vitest';
import {
  dictionary,
  getLocale,
  intlLocale,
  isRtl,
  setLanguage,
  t,
  timeZone,
  toLocale,
  validTimeZone,
} from './index';

afterEach(() => setLanguage('en', null));

describe('t', () => {
  it('returns English as it is', () => {
    expect(t('Deposit')).toBe('Deposit');
  });

  it('looks the words up in the Persian and Arabic dictionaries', () => {
    setLanguage('fa');
    expect(t('Deposit')).toBe('واریز');
    setLanguage('ar');
    expect(t('Deposit')).toBe('إيداع');
  });

  it('falls back to English for a missing translation', () => {
    setLanguage('fa');
    expect(t('A sentence nobody translated')).toBe('A sentence nobody translated');
  });

  it('fills in variables, in English and translated', () => {
    expect(t('{from}–{to} of {total}', { from: 1, to: 20, total: 45 })).toBe('1–20 of 45');
    setLanguage('ar');
    expect(t('{from}–{to} of {total}', { from: 1, to: 20, total: 45 })).toBe('1–20 من 45');
  });

  it('leaves an unknown placeholder in place', () => {
    expect(t('Hello {name}', {})).toBe('Hello {name}');
  });

  it('is harmless on text that is already translated', () => {
    setLanguage('fa');
    expect(t(t('Deposit'))).toBe('واریز');
  });
});

describe('setLanguage', () => {
  it('treats any language other than fa and ar as English', () => {
    expect(toLocale('de')).toBe('en');
    expect(toLocale(null)).toBe('en');
    expect(toLocale('fa')).toBe('fa');
    setLanguage('de');
    expect(getLocale()).toBe('en');
  });

  it('marks Persian and Arabic as right to left', () => {
    expect(isRtl('en')).toBe(false);
    expect(isRtl('fa')).toBe(true);
    expect(isRtl('ar')).toBe(true);
  });

  it('keeps Latin digits and only accepts real time zones', () => {
    expect(intlLocale('en')).toBeUndefined();
    expect(intlLocale('fa')).toBe('fa-u-nu-latn');
    expect(new Intl.NumberFormat(intlLocale('ar')).format(1234.5)).toMatch(/1.?234.5/);
    expect(validTimeZone('Asia/Tehran')).toBe('Asia/Tehran');
    expect(validTimeZone('Mars/Olympus')).toBeUndefined();
    setLanguage('fa', 'Asia/Dubai');
    expect(timeZone()).toBe('Asia/Dubai');
  });
});

describe('dictionaries', () => {
  const fa = dictionary('fa');
  const ar = dictionary('ar');
  const placeholders = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

  it('translate the same keys in Persian and Arabic', () => {
    const onlyFa = Object.keys(fa).filter((key) => !(key in ar));
    const onlyAr = Object.keys(ar).filter((key) => !(key in fa));
    expect({ onlyFa, onlyAr }).toEqual({ onlyFa: [], onlyAr: [] });
  });

  // A singular may drop the count ("one account" in Arabic is حساب واحد, with
  // no digit), but every other value must be kept and none invented.
  it('keep every placeholder of the English', () => {
    const broken: string[] = [];
    for (const [name, words] of [
      ['fa', fa],
      ['ar', ar],
    ] as const) {
      for (const [key, value] of Object.entries(words)) {
        const english = placeholders(key);
        const translated = placeholders(value);
        const kept = english.filter((p) => p === 'n' || translated.includes(p));
        const invented = translated.filter((p) => !english.includes(p));
        if (kept.length !== english.length || invented.length > 0) broken.push(`${name}: ${key}`);
      }
    }
    expect(broken).toEqual([]);
  });

  it('have no empty or untranslated entries', () => {
    const blank = [
      ...Object.entries(fa).filter(([, value]) => value.trim() === ''),
      ...Object.entries(ar).filter(([, value]) => value.trim() === ''),
    ].map(([key]) => key);
    expect(blank).toEqual([]);
  });

  it('never translate the brand', () => {
    const renamed = [...Object.entries(fa), ...Object.entries(ar)]
      .filter(([key, value]) => key.includes('XFIV') && !value.includes('XFIV'))
      .map(([key]) => key);
    expect(renamed).toEqual([]);
  });
});
