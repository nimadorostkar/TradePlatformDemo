import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import faServer from './fa/server';
import arServer from './ar/server';

/**
 * The server dictionaries translate error messages by their exact English
 * text, so a message reworded on the server would silently show in English.
 * These tests read the Go sources of the demo backend and fail instead.
 */

const BACKEND = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../../../backend/cmd/demomarket',
);

const ESCAPES: Record<string, string> = {
  n: '\n',
  t: '\t',
  r: '\r',
  '"': '"',
  "'": "'",
  '\\': '\\',
};

function unescapeGo(body: string): string {
  return body.replace(/\\(u[0-9a-fA-F]{4}|.)/g, (_, e: string) =>
    e.length === 5 ? String.fromCharCode(parseInt(e.slice(1), 16)) : (ESCAPES[e] ?? `\\${e}`),
  );
}

/**
 * Every string literal in a Go source (comments skipped), plus the value of
 * each chain of literals joined with + (a const split over several lines).
 */
function goStrings(source: string): string[] {
  const out: string[] = [];
  let chain: string[] = [];
  let joined = false; // the last token was a + after a literal
  const endChain = () => {
    if (chain.length > 1) out.push(chain.join(''));
    chain = [];
  };
  let i = 0;
  while (i < source.length) {
    const c = source[i]!;
    if (source.startsWith('//', i)) {
      const end = source.indexOf('\n', i);
      i = end < 0 ? source.length : end;
    } else if (source.startsWith('/*', i)) {
      i = source.indexOf('*/', i + 2) + 2;
    } else if (c === '"' || c === '`') {
      let j = i + 1;
      while (source[j] !== c) j += c === '"' && source[j] === '\\' ? 2 : 1;
      const raw = source.slice(i + 1, j);
      const value = c === '"' ? unescapeGo(raw) : raw;
      out.push(value);
      if (!joined) endChain();
      chain.push(value);
      joined = false;
      i = j + 1;
    } else if (c === "'") {
      let j = i + 1;
      while (source[j] !== "'") j += source[j] === '\\' ? 2 : 1;
      endChain();
      joined = false;
      i = j + 1;
    } else if (/\s/.test(c)) {
      i += 1;
    } else {
      joined = c === '+' && chain.length > 0 && !joined;
      if (!joined) endChain();
      i += 1;
    }
  }
  endChain();
  return out;
}

/**
 * The messages the server can send: its string literals; the "error" of a
 * JSON body written out whole (`{"error":"invalid JSON"}`); and for the
 * fmt.Errorf("%w: …", errInvalidInput) validation errors both the text after
 * the prefix (most handlers trim "invalid input: ") and the whole message.
 */
function serverMessages(): Set<string> {
  const files = readdirSync(BACKEND).filter((f) => f.endsWith('.go') && !f.endsWith('_test.go'));
  const messages = new Set<string>();
  for (const file of files) {
    for (const literal of goStrings(readFileSync(path.join(BACKEND, file), 'utf8'))) {
      messages.add(literal);
      for (const match of literal.matchAll(/"error"\s*:\s*"((?:[^"\\]|\\.)*)"/g)) {
        messages.add(unescapeGo(match[1]!));
      }
      if (literal.startsWith('%w: ')) {
        messages.add(literal.slice(4));
        messages.add(`invalid input: ${literal.slice(4)}`);
      }
    }
  }
  return messages;
}

describe('server error messages', () => {
  it('reads the backend sources', () => {
    const messages = serverMessages();
    expect(messages.size).toBeGreaterThan(500);
    expect(messages.has('not found')).toBe(true);
  });

  it('joins a message split over several lines with +', () => {
    expect(goStrings('const a = "one " +\n\t"two" // "three"\nx := "four" + b')).toEqual([
      'one ',
      'two',
      'one two',
      'four',
    ]);
  });

  it('translates only messages the server still sends, word for word', () => {
    const messages = serverMessages();
    const missing = Object.keys(faServer).filter((key) => !messages.has(key));
    expect(missing).toEqual([]);
  });

  it('has the same messages in Persian and Arabic', () => {
    expect(Object.keys(arServer).sort()).toEqual(Object.keys(faServer).sort());
  });

  it('translates every message', () => {
    for (const dictionary of [faServer, arServer]) {
      for (const [key, value] of Object.entries(dictionary)) {
        expect(value.trim(), key).not.toBe('');
        expect(value, key).not.toBe(key);
      }
    }
  });
});
