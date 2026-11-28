import { useEffect, useRef, useState, type RefObject } from 'react';

/**
 * The XFIV design system's motion layer for the client area: pointer
 * effects (3D tilt, spotlight) and rolling numbers. Everything switches off
 * under prefers-reduced-motion and on touch screens.
 */

function reduced(): boolean {
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return true;
  }
}

function finePointer(): boolean {
  try {
    return window.matchMedia('(pointer: fine)').matches;
  } catch {
    return false;
  }
}

/**
 * Sets --mx/--my (pointer position) and, for 'tilt', --rx/--ry on the
 * element, plus a data-hover attribute while the pointer is over it.
 */
export function usePointerFx<T extends HTMLElement>(
  ref: RefObject<T | null>,
  kind: 'tilt' | 'spot' = 'spot',
  amount = 6,
): void {
  useEffect(() => {
    const el = ref.current;
    if (!el || reduced() || !finePointer()) return;
    let frame = 0;
    const move = (event: PointerEvent) => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const box = el.getBoundingClientRect();
        const x = (event.clientX - box.left) / box.width;
        const y = (event.clientY - box.top) / box.height;
        el.style.setProperty('--mx', `${x * 100}%`);
        el.style.setProperty('--my', `${y * 100}%`);
        if (kind === 'tilt') {
          el.style.setProperty('--ry', `${(x - 0.5) * amount * 2}deg`);
          el.style.setProperty('--rx', `${(0.5 - y) * amount * 2}deg`);
        }
      });
    };
    const enter = () => el.setAttribute('data-hover', '');
    const leave = () => {
      cancelAnimationFrame(frame);
      el.removeAttribute('data-hover');
      el.style.setProperty('--rx', '0deg');
      el.style.setProperty('--ry', '0deg');
    };
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerenter', enter);
    el.addEventListener('pointerleave', leave);
    return () => {
      cancelAnimationFrame(frame);
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerenter', enter);
      el.removeEventListener('pointerleave', leave);
    };
  }, [ref, kind, amount]);
}

const DIGITS = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9'];

/**
 * Text whose digits roll into place like an odometer, on first paint and on
 * every change. Non-digit characters (currency, separators, signs) sit still.
 * Screen readers get the plain text.
 */
export function Odometer({ value, className }: { value: string; className?: string }) {
  const [shown, setShown] = useState(() => (reduced() ? value : value.replace(/\d/g, '0')));
  useEffect(() => {
    if (reduced()) {
      setShown(value);
      return;
    }
    const id = requestAnimationFrame(() => setShown(value));
    return () => cancelAnimationFrame(id);
  }, [value]);
  let d = 0;
  return (
    <span className={className}>
      <span className="sr-only">{value}</span>
      <span className="xf-odo" aria-hidden>
        {[...shown].map((ch, i) =>
          /\d/.test(ch) ? (
            <span key={i} className="xf-odo__col">
              <span className="invisible">{ch}</span>
              <span
                className="xf-odo__strip"
                style={{ transform: `translateY(-${Number(ch)}em)`, ['--d' as string]: d++ }}
              >
                {DIGITS.map((digit) => (
                  <span key={digit}>{digit}</span>
                ))}
              </span>
            </span>
          ) : (
            <span key={i}>{ch}</span>
          ),
        )}
      </span>
    </span>
  );
}

/**
 * A money figure in the design system's style: the whole part rolls in, the
 * decimals sit in a muted colour.
 */
export function BigMoney({ text, className }: { text: string; className?: string }) {
  const match = /^(.*?)([.,]\d{1,3})(\D*)$/.exec(text);
  const whole = match?.[1] ?? text;
  const decimals = match ? (match[2] ?? '') + (match[3] ?? '') : '';
  return (
    <span dir="ltr" className={className}>
      <Odometer value={whole} />
      {decimals && <span className="xf-dec">{decimals}</span>}
    </span>
  );
}

/** Keeps a ref'd element's spotlight span in place: <span className="xf-spot" />. */
export function Spotlight() {
  return <span className="xf-spot" aria-hidden />;
}

/** Hook + ref in one call for the common case. */
export function useFxRef<T extends HTMLElement>(kind: 'tilt' | 'spot' = 'spot', amount = 6) {
  const ref = useRef<T>(null);
  usePointerFx(ref, kind, amount);
  return ref;
}
