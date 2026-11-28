import { cn } from '@/components/ui/cn';
import type { ClientAccount } from '../api';
import { formatMoney } from '../hooks';
import { t } from '../i18n';
import { BigMoney, useFxRef } from './fx';

/**
 * A trading account drawn as a reflective metal card: lime-tinted for real
 * money, plain steel for demo. It tilts toward the pointer, a light band
 * sweeps across it and its polished edge catches the light (after React
 * Bits' Reflective Card, without the camera).
 */
export function AccountCard({
  account,
  className,
  index,
}: {
  account: ClientAccount;
  className?: string;
  index?: number;
}) {
  const ref = useFxRef<HTMLDivElement>('tilt', 7);
  const real = account.kind === 'real';
  const level = account.margin > 0 ? (account.equity / account.margin) * 100 : null;
  return (
    <div
      ref={ref}
      className={cn(
        'xf-metal xf-rise flex min-h-[230px] flex-col p-5',
        real && 'xf-metal--lime',
        className,
      )}
      style={index !== undefined ? { ['--i' as string]: index } : undefined}
    >
      <span className="xf-metal__reflect" aria-hidden />
      <span className="xf-metal__tint" aria-hidden />
      <span className="xf-metal__grain" aria-hidden />
      <span className="xf-metal__band" aria-hidden />
      <span className="xf-metal__glare" aria-hidden />
      <div className="flex items-center gap-2">
        <img src="/brand/xfiv-mark-on-dark.svg" alt="" className="h-6 w-auto" />
        <span className="xf-metal__chip xf-metal__chip--kind ms-auto">{t(account.kind)}</span>
        <span className="xf-metal__chip">
          <span
            className={cn('h-1.5 w-1.5 rounded-full', real ? 'bg-[#d7fe03]' : 'bg-white/70')}
            aria-hidden
          />
          1:{account.leverage}
        </span>
      </div>
      <div className="mt-auto pt-6">
        <div className="xf-metal__k">
          {account.type.platform} {account.type.title}
        </div>
        <div className="whitespace-nowrap font-display text-[26px] font-medium leading-8 tracking-tight">
          <BigMoney text={formatMoney(account.balance, account.currency)} />
        </div>
      </div>
      <div className="mt-4 grid grid-cols-[auto_minmax(0,1fr)_auto] gap-3 border-t border-white/15 pt-3 text-[14px]">
        <div>
          <div className="xf-metal__k">{t('Account')}</div>
          <div className="font-display font-semibold tabular-nums">#{account.login}</div>
        </div>
        <div>
          <div className="xf-metal__k">{t('Equity')}</div>
          <div className="font-display font-semibold tabular-nums" dir="ltr">
            {formatMoney(account.equity, account.currency).replace(/\s*[A-Z]{3}$/, '')}
          </div>
        </div>
        <div>
          <div className="xf-metal__k whitespace-nowrap">{t('Level')}</div>
          <div className="font-display font-semibold tabular-nums">
            {level === null ? '—' : `${level.toFixed(0)}%`}
          </div>
        </div>
      </div>
    </div>
  );
}

/** The SVG filter that ripples the metal's reflection. Render once per page. */
export function MetalDefs() {
  return (
    <svg width="0" height="0" className="absolute" aria-hidden focusable="false">
      <filter id="xf-warp">
        <feTurbulence type="fractalNoise" baseFrequency="0.008 0.02" numOctaves="2" seed="7" />
        <feDisplacementMap in="SourceGraphic" scale="38" />
      </filter>
    </svg>
  );
}
