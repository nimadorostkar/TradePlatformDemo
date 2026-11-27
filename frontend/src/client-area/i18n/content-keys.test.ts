import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import faContent from './fa/content';
import arContent from './ar/content';
import { dictionary } from './index';

/**
 * The content dictionaries translate fixed text the Go server sends (the
 * help centre, payment and withdrawal labels, notes on support requests).
 * Their keys must match the server's words exactly, so these tests read the
 * Go source: a reworded server text fails here instead of quietly showing
 * English again.
 */
// Tests run from the frontend folder.
const GO_DIR = resolve(process.cwd(), '../backend/cmd/demomarket');
const GO_FILES = ['faq.go', 'payments.go', 'support.go'];

const ESCAPES: Record<string, string> = {
  a: '\x07',
  b: '\b',
  f: '\f',
  n: '\n',
  r: '\r',
  t: '\t',
  v: '\v',
  '\\': '\\',
  "'": "'",
  '"': '"',
};

/** The value of a Go interpreted string literal's body (between the quotes). */
function unescapeGo(body: string): string {
  return body.replace(
    /\\(x[0-9a-fA-F]{2}|u[0-9a-fA-F]{4}|U[0-9a-fA-F]{8}|[0-7]{3}|.)/g,
    (_, e: string) => {
      if (/^[xuU]/.test(e)) return String.fromCodePoint(parseInt(e.slice(1), 16));
      if (/^[0-7]{3}$/.test(e)) return String.fromCharCode(parseInt(e, 8));
      return ESCAPES[e] ?? e;
    },
  );
}

/** Every string literal in Go source, skipping comments and rune literals. */
function goStrings(source: string): string[] {
  const out: string[] = [];
  let i = 0;
  while (i < source.length) {
    const c = source[i];
    if (c === '/' && source[i + 1] === '/') {
      const end = source.indexOf('\n', i);
      i = end < 0 ? source.length : end;
    } else if (c === '/' && source[i + 1] === '*') {
      i = source.indexOf('*/', i + 2) + 2;
    } else if (c === '`') {
      const end = source.indexOf('`', i + 1);
      out.push(source.slice(i + 1, end).replace(/\r/g, ''));
      i = end + 1;
    } else if (c === '"' || c === "'") {
      let j = i + 1;
      while (source[j] !== c) j += source[j] === '\\' ? 2 : 1;
      if (c === '"') out.push(unescapeGo(source.slice(i + 1, j)));
      i = j + 1;
    } else {
      i++;
    }
  }
  return out;
}

const literals = GO_FILES.flatMap((file) => goStrings(readFileSync(resolve(GO_DIR, file), 'utf8')));

/**
 * Whether a key is one of the server's literals. A {placeholder} in a key
 * stands for a fmt verb in the Go format string ("{amount} USD …" is
 * "%s USD …").
 */
function inGoSource(key: string): boolean {
  if (!/\{\w+\}/.test(key)) return literals.includes(key);
  const pattern = key
    .split(/\{\w+\}/)
    .map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    .join('%[-+# 0]*\\d*(?:\\.\\d+)?[a-zA-Z]');
  const format = new RegExp(`^${pattern}$`);
  return literals.some((literal) => format.test(literal));
}

describe('content dictionaries', () => {
  it('finds the Go sources and their literals', () => {
    expect(literals).toContain('How do I open a trading account?');
  });

  it('only translate text the server sends, word for word', () => {
    const missing = Object.keys(faContent).filter((key) => !inGoSource(key));
    expect(missing).toEqual([]);
  });

  it('translate the same keys in Persian and Arabic', () => {
    expect(Object.keys(arContent).sort()).toEqual(Object.keys(faContent).sort());
  });

  it('translate every help centre question and answer', () => {
    const faq = readFileSync(resolve(GO_DIR, 'faq.go'), 'utf8');
    const entries = goStrings(
      [...faq.matchAll(/\b(?:Question|Answer):\s*("(?:[^"\\\n]|\\.)*")/g)]
        .map((m) => m[1])
        .join('\n'),
    );
    expect(entries.length).toBeGreaterThan(0);
    for (const locale of ['fa', 'ar'] as const) {
      const words = dictionary(locale);
      expect(entries.filter((text) => !(text in words))).toEqual([]);
    }
  });
});
