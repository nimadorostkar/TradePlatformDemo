import { useEffect, useRef, type ReactNode } from 'react';
import { ShieldCheck, Zap } from 'lucide-react';

/**
 * The sign-in page's brand stage: a column of product cards that drifts
 * upward forever over a slow lime light. The card passing the middle comes
 * into focus (solid, full size); the ones above and below stay frosted.
 *
 * One rAF loop moves the track and writes each card's focus (0–1) into a CSS
 * variable; everything visual is CSS. Under prefers-reduced-motion the column
 * stands still with its first card in focus. Decorative: hidden from screen
 * readers.
 */

/** Pixels per second. Slow enough to read a card as it passes. */
const SPEED = 42;

export function AuthStage({ children }: { children?: ReactNode }) {
  const stageRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const stage = stageRef.current;
    const track = trackRef.current;
    if (!stage || !track) return;
    const cards = Array.from(track.children) as HTMLElement[];
    let reduce = false;
    try {
      reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    } catch {
      reduce = true;
    }

    let offset = 0;
    let last = performance.now();
    let frame = 0;

    const paint = () => {
      // The track holds the card set twice; wrapping after one set is seamless.
      const loop = track.scrollHeight / 2;
      if (loop > 0) offset %= loop;
      track.style.transform = `translate3d(0, ${-offset}px, 0)`;
      const box = stage.getBoundingClientRect();
      const mid = box.top + box.height / 2;
      const reach = Math.max(box.height * 0.42, 1);
      for (const card of cards) {
        const r = card.getBoundingClientRect();
        const d = Math.abs(r.top + r.height / 2 - mid) / reach;
        const focus = Math.max(0, Math.min(1, 1.25 - d * 1.25));
        card.style.setProperty('--f', focus.toFixed(3));
      }
    };

    const tick = (now: number) => {
      // Clamp the step so a backgrounded tab does not jump on return.
      const dt = Math.min(now - last, 64) / 1000;
      last = now;
      offset += SPEED * dt;
      paint();
      frame = requestAnimationFrame(tick);
    };

    if (reduce) {
      // Bring the first card to the middle and hold it there.
      const first = cards[0];
      const y = first ? first.offsetTop + first.offsetHeight / 2 - stage.clientHeight / 2 : 0;
      track.style.transform = `translate3d(0, ${-y}px, 0)`;
      for (const card of cards) card.style.setProperty('--f', card === first ? '1' : '0');
      return;
    }
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, []);

  return (
    <div ref={stageRef} className="xa-stage" aria-hidden>
      <div className="xa-stage__light">
        <span className="xa-blob xa-blob--a" />
        <span className="xa-blob xa-blob--b" />
        <span className="xa-blob xa-blob--c" />
      </div>
      <div className="xa-stage__grid" />
      <div className="xa-stage__lane">
        <div ref={trackRef} className="xa-track">
          {[0, 1].map((copy) => CARDS.map((card, i) => <Card key={`${copy}-${i}`}>{card}</Card>))}
        </div>
      </div>
      {children}
    </div>
  );
}

function Card({ children }: { children: ReactNode }) {
  return (
    <div className="xa-card">
      <span className="xa-card__solid" />
      <div className="xa-card__body">{children}</div>
    </div>
  );
}

function Metric({ k, v, note }: { k: string; v: string; note: string }) {
  return (
    <>
      <div className="xa-k">{k}</div>
      <div className="flex items-baseline gap-2">
        <span className="xa-v">{v}</span>
        <span className="xa-note">{note}</span>
      </div>
    </>
  );
}

const CARDS: ReactNode[] = [
  <>
    <Metric k="Equity" v="+21.35%" note="this month" />
    <p className="xa-p">Every position, margin and P/L in one live view.</p>
    <svg viewBox="0 0 240 70" className="mt-3 h-[70px] w-full">
      <defs>
        <linearGradient id="xa-fill" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor="#d7fe03" stopOpacity="0.45" />
          <stop offset="1" stopColor="#d7fe03" stopOpacity="0" />
        </linearGradient>
      </defs>
      <path
        d="M0 58 C 30 56, 40 40, 70 44 S 110 60, 135 38 S 180 30, 200 18 S 230 10, 240 6 L240 70 L0 70Z"
        fill="url(#xa-fill)"
      />
      <path
        d="M0 58 C 30 56, 40 40, 70 44 S 110 60, 135 38 S 180 30, 200 18 S 230 10, 240 6"
        fill="none"
        className="xa-line"
        strokeWidth="2.5"
        strokeLinecap="round"
      />
      <circle cx="240" cy="6" r="4" className="xa-dot" />
    </svg>
  </>,
  <>
    <div className="flex items-center justify-between">
      <span className="xa-k">XAUUSD · Gold</span>
      <span className="xa-pill">+1.45%</span>
    </div>
    <div className="xa-v mt-1">3,672.95</div>
    <div className="mt-4 flex h-16 items-end gap-1.5">
      {[38, 52, 44, 63, 58, 74, 66, 88, 80, 100].map((h, i) => (
        <span key={i} className="xa-bar" style={{ height: `${h}%` }} />
      ))}
    </div>
  </>,
  <>
    <div className="xa-icon">
      <Zap className="h-4 w-4" />
    </div>
    <div className="xa-quote mt-3">
      Orders filled in milliseconds, prices straight from the market.
    </div>
    <div className="mt-4 flex gap-2">
      <span className="xa-chip">Market</span>
      <span className="xa-chip">Limit</span>
      <span className="xa-chip">Stop</span>
    </div>
  </>,
  <>
    <Metric k="Withdrawn today" v="$527.8K" note="by clients" />
    <div className="mt-4 grid h-20 grid-cols-[2fr_1fr_1fr] gap-2">
      <span className="xa-block xa-block--lime" />
      <span className="xa-block xa-block--white" />
      <span className="xa-block xa-block--grey" />
    </div>
    <div className="xa-legend mt-2">
      <span>Bank</span>
      <span>Card</span>
      <span>Crypto</span>
    </div>
  </>,
  <>
    <div className="xa-icon">
      <ShieldCheck className="h-4 w-4" />
    </div>
    <div className="xa-quote mt-3">
      Your account, locked down. Passkeys and two-step sign-in built in.
    </div>
    <div className="xa-p mt-3">Segregated funds · 2FA · Passkeys</div>
  </>,
];
