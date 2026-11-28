import { Suspense, lazy, useEffect, useRef, useState, type ReactNode } from 'react';
import {
  ArrowLeftRight,
  ArrowUpRight,
  ArrowDownToLine,
  ArrowUpFromLine,
  BarChart3,
  Bell,
  BookOpen,
  CandlestickChart,
  ChevronDown,
  CircleUser,
  Copy,
  ExternalLink,
  FileText,
  Gift,
  Handshake,
  History,
  Home,
  KeyRound,
  LayoutGrid,
  LifeBuoy,
  LogOut,
  Menu,
  Moon,
  ShieldCheck,
  Sun,
  UserRound,
  Wallet,
  X,
} from 'lucide-react';
import { Toaster } from '@/components/ui/Toaster';
import { StepUpHost } from './components/StepUpDialog';
import { cn } from '@/components/ui/cn';
import { BrandLogo } from '@/components/ui/BrandLogo';
import { LoadingState } from './components/ui';
import { useBrand } from '@/app/providers/brand-provider';
import { useServices } from '@/app/providers/services';
import { useSessionStore } from '@/stores/session-store';
import { resumeReturnUrl } from '@/features/auth/arrival';
import { markSignedOut } from '@/features/auth/sign-out';
import { applyClientAreaTheme, useClientAreaTheme } from './theme';
import {
  ROUTES,
  navigate,
  resolveLocation,
  resolveRoute,
  terminalUrl,
  useLinkClick,
  useLocationKey,
  usePathname,
  type Route,
  type RouteName,
} from './router';
import { StatusBanner } from './components/status';
import { NotificationBell } from './components/NotificationBell';
import { MetalDefs } from './components/AccountCard';
import { formatMoney, totalBalance, useAccounts, useMe, useVerification } from './hooks';
import { isRtl, setLanguage, t, useLocale, useTimeZone } from './i18n';
import '@fontsource/vazirmatn/arabic-400.css';
import '@fontsource/vazirmatn/arabic-500.css';
import '@fontsource/vazirmatn/arabic-600.css';
import '@fontsource/vazirmatn/arabic-700.css';
import './i18n/fonts.css';
import './xfiv.css';

/**
 * The client area: everything a trader manages outside the terminal —
 * accounts, deposits and withdrawals, transfers, history, verification and
 * profile. One shell (top bar, sidebar, verification banner) around a page
 * chosen by the path under /pa. Same session and services as the terminal;
 * the terminal itself is one click away and opens on the account chosen.
 */

const DashboardPage = lazy(() => import('./pages/DashboardPage'));
const AccountsPage = lazy(() => import('./pages/AccountsPage'));
const TradingPage = lazy(() => import('./pages/TradingPage'));
const DepositPage = lazy(() => import('./pages/DepositPage'));
const WithdrawalPage = lazy(() => import('./pages/WithdrawalPage'));
const TransferPage = lazy(() => import('./pages/TransferPage'));
const WalletPage = lazy(() => import('./pages/WalletPage'));
const HistoryPage = lazy(() => import('./pages/HistoryPage'));
const VerificationPage = lazy(() => import('./pages/VerificationPage'));
const ProfilePage = lazy(() => import('./pages/ProfilePage'));
const SecurityPage = lazy(() => import('./pages/SecurityPage'));
const EducationPage = lazy(() => import('./pages/EducationPage'));
const DocumentsPage = lazy(() => import('./pages/DocumentsPage'));
const NotificationsPage = lazy(() => import('./pages/NotificationsPage'));
const SupportPage = lazy(() => import('./pages/SupportPage'));
const PartnershipPage = lazy(() => import('./pages/PartnershipPage'));
const RewardsPage = lazy(() => import('./pages/RewardsPage'));
const CopyTradingPage = lazy(() => import('./pages/CopyTradingPage'));

/** The page each route shows. A route with no page yet falls back to the Dashboard. */
const PAGES: Partial<Record<RouteName, () => ReactNode>> = {
  dashboard: () => <DashboardPage />,
  accounts: () => <AccountsPage />,
  trading: () => <TradingPage />,
  deposit: () => <DepositPage />,
  withdrawal: () => <WithdrawalPage />,
  transfer: () => <TransferPage />,
  wallet: () => <WalletPage />,
  history: () => <HistoryPage />,
  verification: () => <VerificationPage />,
  profile: () => <ProfilePage />,
  security: () => <SecurityPage />,
  education: () => <EducationPage />,
  documents: () => <DocumentsPage />,
  notifications: () => <NotificationsPage />,
  support: () => <SupportPage />,
  partnership: () => <PartnershipPage />,
  rewards: () => <RewardsPage />,
  copyTrading: () => <CopyTradingPage />,
};

function pageFor(route: Route): ReactNode {
  for (const [name, page] of Object.entries(PAGES) as [RouteName, () => ReactNode][]) {
    if (ROUTES[name] === route) return page();
  }
  return <DashboardPage />;
}

type NavItem = { label: string; to: RouteName | 'terminal'; icon: typeof Wallet; badge?: string };

const NAV: { title: string; icon: typeof Wallet; items: NavItem[] }[] = [
  {
    title: 'Overview',
    icon: Home,
    items: [{ label: 'Dashboard', to: 'dashboard', icon: Home }],
  },
  {
    title: 'Trading',
    icon: BarChart3,
    items: [
      { label: 'My accounts', to: 'accounts', icon: LayoutGrid },
      { label: 'Trading', to: 'trading', icon: CandlestickChart },
      { label: 'Copy trading', to: 'copyTrading', icon: Copy },
      // Named for the product it opens (XFIV Trade), see Sidebar.
      { label: 'terminal', to: 'terminal', icon: ExternalLink },
    ],
  },
  {
    title: 'Funds',
    icon: Wallet,
    items: [
      { label: 'Wallet', to: 'wallet', icon: Wallet },
      { label: 'Deposit', to: 'deposit', icon: ArrowDownToLine },
      { label: 'Withdrawal', to: 'withdrawal', icon: ArrowUpFromLine },
      { label: 'Transfer', to: 'transfer', icon: ArrowLeftRight },
      { label: 'History', to: 'history', icon: History },
    ],
  },
  {
    title: 'Partners',
    icon: Handshake,
    items: [
      { label: 'Partnership', to: 'partnership', icon: Handshake },
      { label: 'Rewards', to: 'rewards', icon: Gift },
    ],
  },
  {
    title: 'Account',
    icon: CircleUser,
    items: [
      { label: 'Verification', to: 'verification', icon: ShieldCheck },
      { label: 'Profile', to: 'profile', icon: UserRound },
      { label: 'Security', to: 'security', icon: KeyRound },
      { label: 'Documents', to: 'documents', icon: FileText },
      { label: 'Notifications', to: 'notifications', icon: Bell },
    ],
  },
  {
    title: 'Help',
    icon: LifeBuoy,
    items: [
      { label: 'Support', to: 'support', icon: LifeBuoy },
      { label: 'Education', to: 'education', icon: BookOpen },
    ],
  },
];

export function ClientAreaApp() {
  const pathname = usePathname();
  const location = resolveLocation(pathname);
  const route = location.route;
  const locationKey = useLocationKey();
  const mainRef = useRef<HTMLElement>(null);
  const accounts = useAccounts();
  const me = useMe();
  const locale = useLocale();
  const zone = useTimeZone();
  const [theme] = useClientAreaTheme();
  const [drawerOpen, setDrawerOpen] = useState(false);
  // XFIV Trade's address the visitor came from, when going straight back
  // would be a loop (features/auth/arrival.ts).
  const [heldReturn, setHeldReturn] = useState<string | null>(null);

  // Signed in already and sent here by XFIV Trade (?returnUrl=): go back once
  // an authenticated call has worked, not on the restored token alone.
  const meLoaded = me.isSuccess;
  useEffect(() => {
    if (!meLoaded) return;
    const outcome = resumeReturnUrl();
    if (outcome.kind === 'held') setHeldReturn(outcome.url);
  }, [meLoaded]);

  // The client area's own theme, light by default (see theme.ts).
  useEffect(() => {
    applyClientAreaTheme(theme);
  }, [theme]);

  // Language and time zone follow the Profile (i18n/index.ts).
  const language = me.data?.language;
  const timezone = me.data?.timezone;
  useEffect(() => {
    if (language !== undefined) setLanguage(language, timezone);
  }, [language, timezone]);

  // Persian and Arabic read right to left; the terminal outside the client
  // area gets the document back as it was.
  useEffect(() => {
    const html = document.documentElement;
    const before = { lang: html.lang, dir: html.dir };
    html.lang = locale;
    html.dir = isRtl(locale) ? 'rtl' : 'ltr';
    return () => {
      html.lang = before.lang;
      html.dir = before.dir;
    };
  }, [locale]);

  // /pa itself is not a page, and an earlier address is an alias: land on
  // the page it means without leaving a dead entry in the history.
  useEffect(() => {
    // /sign-out is handled when the page loads (app/App.tsx): reached by an
    // in-app link, load it.
    if (route === ROUTES.signOut) {
      window.location.replace(route);
      return;
    }
    if (pathname.replace(/\/+$/, '') !== route) {
      navigate(route, { replace: true, search: location.search ?? window.location.search });
    }
  }, [pathname, route, location.search]);

  // A new page or tab starts at the top: the page scrolls inside <main>.
  useEffect(() => {
    mainRef.current?.scrollTo?.({ top: 0 });
  }, [locationKey]);

  // The menu drawer on small screens closes with Escape, like a dialog.
  useEffect(() => {
    if (!drawerOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setDrawerOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [drawerOpen]);

  useEffect(() => {
    setDrawerOpen(false);
  }, [route]);

  // Every text is looked up when it renders: a new language or time zone
  // renders the client area afresh.
  return (
    <div
      key={`${locale}:${zone ?? ''}`}
      className="xf-ca flex h-full min-h-0 flex-col bg-[var(--background-primary)] text-text-primary"
    >
      <a
        href="#pa-main"
        onClick={(event) => {
          event.preventDefault();
          mainRef.current?.focus();
        }}
        className="sr-only z-50 rounded bg-[var(--surface-raised)] px-3 py-2 text-sm font-medium focus:not-sr-only focus:fixed focus:start-3 focus:top-3"
      >
        {t('Skip to content')}
      </a>
      <main
        ref={mainRef}
        id="pa-main"
        tabIndex={-1}
        className="min-h-0 min-w-0 flex-1 overflow-y-auto focus:outline-none"
      >
        <TopBar route={route} onMenu={() => setDrawerOpen(true)} />
        <div className="mx-auto w-full max-w-[1440px] px-3 sm:px-6 lg:px-8">
          <StatusBanner serviceError={accounts.error} />
          {heldReturn && <ReturnNotice url={heldReturn} onClose={() => setHeldReturn(null)} />}
          <VerificationBanner />
        </div>
        <div
          key={route}
          className="xf-page mx-auto w-full max-w-[1440px] px-3 pb-16 pt-6 sm:px-6 lg:px-8 lg:pt-8"
        >
          <Suspense fallback={<LoadingState label={t('Loading…')} />}>{pageFor(route)}</Suspense>
        </div>
      </main>
      {drawerOpen && (
        <div className="fixed inset-0 z-40 xl:hidden">
          <button
            type="button"
            aria-label={t('Close menu')}
            onClick={() => setDrawerOpen(false)}
            className="absolute inset-0 bg-black/40 backdrop-blur-[2px]"
          />
          <Sidebar
            route={route}
            onClose={() => setDrawerOpen(false)}
            className="xf-menu relative !inset-auto z-10 m-3 flex h-[calc(100%-24px)] w-80 max-w-[calc(100%-24px)] !p-3"
          />
        </div>
      )}
      <MetalDefs />
      <Toaster />
      <StepUpHost />
    </div>
  );
}

function TopBar({ route, onMenu }: { route: Route; onMenu: () => void }) {
  const brand = useBrand();
  const services = useServices();
  const [theme, setTheme] = useClientAreaTheme();
  const [logoFailed, setLogoFailed] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const me = useMe();
  const accounts = useAccounts();
  const activeLogin = useSessionStore((s) => s.activeLogin);
  const total = totalBalance(accounts.data, 'real');
  const name = me.data?.name || t('Trader');

  useEffect(() => {
    if (!menuOpen) return;
    const close = () => setMenuOpen(false);
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [menuOpen]);

  return (
    <header className="xf-topbar sticky top-0 z-30 isolate px-3 pb-3 pt-3 sm:px-6 sm:pt-5 lg:px-8">
      <div className="mx-auto flex w-full max-w-[1440px] items-center gap-2 sm:gap-3">
        <button
          type="button"
          aria-label={t('Open menu')}
          onClick={onMenu}
          className="xf-icon-btn xl:hidden"
        >
          <Menu className="h-5 w-5" />
        </button>
        <a
          href={ROUTES.dashboard}
          onClick={useLinkClick(ROUTES.dashboard)}
          className="flex h-11 items-center rounded-full px-2"
        >
          {!logoFailed ? (
            <BrandLogo
              variant="compact"
              className="h-7 w-auto"
              onFail={() => setLogoFailed(true)}
            />
          ) : (
            <span className="font-display text-xl font-semibold">{brand.platformName}</span>
          )}
        </a>
        <nav aria-label={t('Client area')} className="xf-nav mx-auto hidden xl:flex">
          {NAV.map((group) => (
            <NavGroup key={group.title} group={group} route={route} />
          ))}
        </nav>
        <div className="ms-auto flex items-center gap-2 xl:ms-0">
          <a
            href={ROUTES.wallet}
            onClick={useLinkClick(ROUTES.wallet)}
            className="hidden h-11 items-center gap-2 rounded-full bg-[var(--background-secondary)] px-4 text-sm shadow-[var(--shadow-card)] transition-transform hover:-translate-y-px md:flex"
            title={t('Total balance across real accounts')}
          >
            <Wallet className="h-4 w-4 text-text-secondary" aria-hidden />
            <span className="font-display text-[15px] font-semibold tabular-nums">
              {formatMoney(total)}
            </span>
          </a>
          <NotificationBell />
          <button
            type="button"
            onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
            aria-label={t(theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme')}
            className="xf-icon-btn hidden sm:inline-grid"
          >
            {theme === 'dark' ? (
              <Sun className="h-[18px] w-[18px]" />
            ) : (
              <Moon className="h-[18px] w-[18px]" />
            )}
          </button>
          <a
            href={terminalUrl(activeLogin)}
            className="hidden h-11 items-center gap-2 bg-[var(--brand-primary)] ps-5 pe-1.5 text-sm text-[var(--brand-primary-contrast)] sm:flex"
          >
            {t('Trade')}
            <span className="grid h-8 w-8 place-items-center rounded-full bg-[var(--brand-primary-contrast)] text-[var(--brand-primary)]">
              <ArrowUpRight className="h-4 w-4" aria-hidden />
            </span>
          </a>
          <div className="relative" onMouseDown={(event) => event.stopPropagation()}>
            <button
              type="button"
              aria-haspopup="menu"
              aria-expanded={menuOpen}
              aria-label={t('Account menu')}
              onClick={() => setMenuOpen((open) => !open)}
              className="grid h-11 w-11 place-items-center rounded-full bg-[var(--card-inverse)] font-display text-base font-semibold text-[var(--brand-primary)] transition-transform hover:scale-105 active:scale-95"
            >
              {name.trim().slice(0, 1).toUpperCase()}
            </button>
            {menuOpen && (
              <div role="menu" className="xf-menu !start-auto end-0 w-72">
                <div className="flex items-center gap-3 px-3 py-2">
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-[var(--card-inverse)] font-display font-semibold text-[var(--brand-primary)]">
                    {name.trim().slice(0, 1).toUpperCase()}
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-semibold">{name}</span>
                    <span className="block truncate text-xs text-text-muted">
                      {me.data?.email ?? ''}
                    </span>
                  </span>
                </div>
                <div className="my-1 h-px bg-[var(--border-default)]" />
                <MenuLink to={ROUTES.profile} icon={UserRound} onPick={() => setMenuOpen(false)}>
                  {t('Profile')}
                </MenuLink>
                <MenuLink to={ROUTES.security} icon={KeyRound} onPick={() => setMenuOpen(false)}>
                  {t('Security')}
                </MenuLink>
                <MenuLink
                  to={ROUTES.verification}
                  icon={ShieldCheck}
                  onPick={() => setMenuOpen(false)}
                >
                  {t('Verification')}
                </MenuLink>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
                  className="xf-menu__link w-full text-start sm:hidden"
                >
                  <span className="xf-menu__icon">
                    {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
                  </span>
                  {t(theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme')}
                </button>
                <div className="my-1 h-px bg-[var(--border-default)]" />
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    markSignedOut();
                    services.auth.signOut();
                    useSessionStore.getState().reset();
                  }}
                  className="xf-menu__link w-full text-start"
                >
                  <span className="xf-menu__icon">
                    <LogOut className="h-4 w-4" aria-hidden />
                  </span>
                  {t('Sign out')}
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </header>
  );
}

/** One pill in the top navigation: a direct link, or a group that opens a menu. */
function NavGroup({ group, route }: { group: (typeof NAV)[number]; route: Route }) {
  const activeLogin = useSessionStore((s) => s.activeLogin);
  const brand = useBrand();
  const [open, setOpen] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);
  const hrefOf = (item: NavItem) =>
    item.to === 'terminal' ? terminalUrl(activeLogin) : ROUTES[item.to];
  const active = group.items.some((item) => hrefOf(item) === route);
  const single = group.items.length === 1 ? group.items[0] : null;
  const singleClick = useLinkClick(single ? hrefOf(single) : ROUTES.dashboard);

  useEffect(() => {
    if (!open) return;
    const onDown = (event: MouseEvent) => {
      if (!boxRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  useEffect(() => setOpen(false), [route]);

  if (single) {
    return (
      <a
        href={hrefOf(single)}
        onClick={singleClick}
        aria-current={active ? 'page' : undefined}
        data-active={active ? '' : undefined}
        className="xf-nav__item"
      >
        {t(single.label)}
      </a>
    );
  }
  return (
    <div ref={boxRef} className="relative">
      <button
        type="button"
        aria-expanded={open}
        aria-haspopup="true"
        onClick={() => setOpen((o) => !o)}
        data-active={active ? '' : undefined}
        className="xf-nav__item"
      >
        {t(group.title)}
        <ChevronDown
          className={cn('h-3.5 w-3.5 transition-transform duration-300', open && 'rotate-180')}
          aria-hidden
        />
      </button>
      {open && (
        <div className="xf-menu">
          {group.items.map((item) => {
            const href = hrefOf(item);
            return (
              <SidebarLink
                key={item.label}
                href={href}
                external={item.to === 'terminal'}
                active={href === route}
                icon={item.icon}
                badge={item.badge}
              >
                {item.to === 'terminal' ? productName(brand.brokerName) : t(item.label)}
              </SidebarLink>
            );
          })}
        </div>
      )}
    </div>
  );
}

function MenuLink({
  to,
  icon: Icon,
  onPick,
  children,
}: {
  to: Route;
  icon: typeof UserRound;
  onPick: () => void;
  children: ReactNode;
}) {
  const onClick = useLinkClick(to);
  return (
    <a
      href={to}
      role="menuitem"
      onClick={(event) => {
        onClick(event);
        onPick();
      }}
      className="xf-menu__link"
    >
      <span className="xf-menu__icon">
        <Icon className="h-4 w-4" aria-hidden />
      </span>
      {children}
    </a>
  );
}

/** The navigation drawer on screens narrower than the pill bar. */
function Sidebar({
  route,
  onClose,
  className,
}: {
  route: Route;
  onClose: () => void;
  className?: string;
}) {
  const activeLogin = useSessionStore((s) => s.activeLogin);
  const brand = useBrand();
  return (
    <nav aria-label={t('Client area')} className={cn('flex-col', className)}>
      <div className="flex items-center justify-between px-2 pb-2">
        <BrandLogo variant="compact" className="h-6 w-auto" />
        <button
          type="button"
          onClick={onClose}
          aria-label={t('Close menu')}
          className="xf-icon-btn !h-10 !w-10"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
      <div className="flex-1 overflow-y-auto">
        {NAV.map((group) => (
          <div key={group.title} className="mb-2">
            {group.items.length > 1 && (
              <div className="px-3 pb-1 pt-3 text-xs font-medium text-text-muted">
                {t(group.title)}
              </div>
            )}
            {group.items.map((item) => {
              const href = item.to === 'terminal' ? terminalUrl(activeLogin) : ROUTES[item.to];
              return (
                <SidebarLink
                  key={item.label}
                  href={href}
                  external={item.to === 'terminal'}
                  active={href === route}
                  icon={item.icon}
                  badge={item.badge}
                >
                  {item.to === 'terminal' ? productName(brand.brokerName) : t(item.label)}
                </SidebarLink>
              );
            })}
          </div>
        ))}
      </div>
    </nav>
  );
}

function SidebarLink({
  href,
  external,
  active,
  icon: Icon,
  badge,
  children,
}: {
  href: string;
  external: boolean;
  active: boolean;
  icon: typeof Wallet;
  badge?: string;
  children: ReactNode;
}) {
  const onClick = useLinkClick(href);
  return (
    <a
      href={href}
      onClick={external ? undefined : onClick}
      aria-current={active ? 'page' : undefined}
      className="xf-menu__link"
    >
      <span className="xf-menu__icon">
        <Icon className="h-4 w-4" aria-hidden />
      </span>
      <span className="flex-1">{children}</span>
      {badge && (
        <span className="rounded-full bg-[var(--brand-primary)] px-2 py-0.5 text-2xs font-semibold text-[var(--brand-primary-contrast)]">
          {badge}
        </span>
      )}
      {external && <ArrowUpRight className="h-4 w-4 text-text-muted" aria-hidden />}
    </a>
  );
}

/** The web terminal's name: XFIV Trade, never translated. */
function productName(brokerName: string): string {
  return `${brokerName} Trade`;
}

/**
 * Signed in, sent here by XFIV Trade, and this tab went straight back to it
 * a moment ago: going again would be a loop, so the person decides.
 */
function ReturnNotice({ url, onClose }: { url: string; onClose: () => void }) {
  const brand = useBrand();
  return (
    <div
      role="status"
      className="mt-4 flex flex-wrap items-center gap-3 rounded-[24px] bg-[var(--background-secondary)] px-4 py-3 shadow-[var(--shadow-card)]"
    >
      <p className="flex-1 text-sm">{t('You are signed in.')}</p>
      <a
        href={url}
        className="inline-flex h-10 items-center gap-1.5 bg-[var(--brand-primary)] px-5 text-sm text-[var(--brand-primary-contrast)]"
      >
        {t('Continue to {product}', { product: productName(brand.brokerName) })}
        <ExternalLink className="h-4 w-4" aria-hidden />
      </a>
      <button
        type="button"
        onClick={onClose}
        aria-label={t('Close')}
        className="rounded p-1.5 text-text-secondary hover:bg-[var(--surface-raised)] hover:text-text-primary"
      >
        <X className="h-4 w-4" />
      </button>
    </div>
  );
}

/**
 * The onboarding prompt across the top of every page until the trader is
 * verified: what to do next, and a button that goes there.
 */
function VerificationBanner() {
  const verification = useVerification();
  const pathname = usePathname();
  const onVerification = useLinkClick(ROUTES.verification);
  const data = verification.data?.verification;
  if (!data || data.verified || resolveRoute(pathname) === ROUTES.verification) return null;
  const next = data.steps.find((s) => s.status !== 'verified');
  const refused = next?.review?.status === 'rejected' || next?.review?.status === 'expired';
  const step = next ? t(next.title) : t('Verification');
  const message = !data.profileComplete
    ? t('Hello. Fill in your account details to make your first deposit')
    : next?.status === 'pending'
      ? data.autoReviewSeconds > 0
        ? t('Your documents are being reviewed — here that takes under a minute')
        : t('Your documents are being reviewed — we will let you know when it is done')
      : refused
        ? t('{step}: please send your documents again', { step })
        : t('Next step: {step} to raise your deposit limit', { step: step.toLowerCase() });
  return (
    <div className="xf-rise mt-4 flex flex-wrap items-center gap-3 rounded-[24px] bg-[var(--card-inverse)] py-2.5 pe-2.5 ps-3 text-[var(--on-inverse)]">
      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-[var(--brand-primary)] text-[var(--brand-primary-contrast)]">
        <ShieldCheck className="h-[18px] w-[18px]" aria-hidden />
      </span>
      <p className="flex-1 text-sm">{message}</p>
      <a
        href={ROUTES.verification}
        onClick={onVerification}
        className="inline-flex h-10 items-center bg-[var(--brand-primary)] px-5 text-sm text-[var(--brand-primary-contrast)]"
      >
        {t(!data.profileComplete ? 'Complete' : 'Continue')}
      </a>
    </div>
  );
}
