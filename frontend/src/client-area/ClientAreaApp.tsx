import { Suspense, lazy, useEffect, useRef, useState, type ReactNode } from 'react';
import {
  ArrowLeftRight,
  ArrowDownToLine,
  ArrowUpFromLine,
  BarChart3,
  Bell,
  BookOpen,
  CandlestickChart,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleUser,
  Clock,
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
import { formatMoney, totalBalance, useAccounts, useMe, useVerification } from './hooks';
import { isRtl, setLanguage, t, useLocale, useTimeZone } from './i18n';
import '@fontsource/vazirmatn/arabic-400.css';
import '@fontsource/vazirmatn/arabic-500.css';
import '@fontsource/vazirmatn/arabic-600.css';
import '@fontsource/vazirmatn/arabic-700.css';
import './i18n/fonts.css';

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
    items: [{ label: 'Support', to: 'support', icon: LifeBuoy }],
  },
  {
    title: 'Learn',
    icon: BookOpen,
    items: [{ label: 'Education', to: 'education', icon: BookOpen }],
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
  const [collapsed, setCollapsed] = useState(() => {
    try {
      return localStorage.getItem('pa.sidebar') === 'collapsed';
    } catch {
      return false;
    }
  });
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

  const toggleCollapsed = () => {
    setCollapsed((value) => {
      try {
        localStorage.setItem('pa.sidebar', value ? 'expanded' : 'collapsed');
      } catch {
        /* per-browser convenience only */
      }
      return !value;
    });
  };

  // Every text is looked up when it renders: a new language or time zone
  // renders the client area afresh.
  return (
    <div
      key={`${locale}:${zone ?? ''}`}
      className="flex h-full min-h-0 flex-col bg-[var(--background-primary)] text-text-primary"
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
      <TopBar onMenu={() => setDrawerOpen(true)} />
      <div className="flex min-h-0 flex-1">
        <Sidebar
          route={route}
          collapsed={collapsed}
          onToggleCollapsed={toggleCollapsed}
          className="hidden lg:flex"
        />
        {drawerOpen && (
          <div className="fixed inset-0 z-40 lg:hidden">
            <button
              type="button"
              aria-label={t('Close menu')}
              onClick={() => setDrawerOpen(false)}
              className="absolute inset-0 bg-black/40"
            />
            <Sidebar
              route={route}
              collapsed={false}
              onToggleCollapsed={() => setDrawerOpen(false)}
              className="relative z-10 flex h-full w-72 shadow-[var(--shadow-panel)]"
              closeIcon
            />
          </div>
        )}
        <main
          ref={mainRef}
          id="pa-main"
          tabIndex={-1}
          className="min-w-0 flex-1 overflow-y-auto focus:outline-none"
        >
          <StatusBanner serviceError={accounts.error} />
          {heldReturn && <ReturnNotice url={heldReturn} onClose={() => setHeldReturn(null)} />}
          <VerificationBanner />
          <div className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 lg:px-10 lg:py-8">
            <Suspense fallback={<LoadingState label={t('Loading…')} />}>{pageFor(route)}</Suspense>
          </div>
        </main>
      </div>
      <Toaster />
      <StepUpHost />
    </div>
  );
}

function TopBar({ onMenu }: { onMenu: () => void }) {
  const brand = useBrand();
  const services = useServices();
  const [theme, setTheme] = useClientAreaTheme();
  const [logoFailed, setLogoFailed] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const me = useMe();
  const accounts = useAccounts();
  const activeLogin = useSessionStore((s) => s.activeLogin);
  const total = totalBalance(accounts.data, 'real');

  useEffect(() => {
    if (!menuOpen) return;
    const close = () => setMenuOpen(false);
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [menuOpen]);

  return (
    <header className="flex h-14 shrink-0 items-center gap-3 border-b border-[var(--border-default)] bg-[var(--background-primary)] px-4 sm:px-6">
      <button
        type="button"
        aria-label={t('Open menu')}
        onClick={onMenu}
        className="rounded p-1.5 text-text-secondary hover:bg-[var(--surface-raised)] lg:hidden"
      >
        <Menu className="h-5 w-5" />
      </button>
      <a
        href={ROUTES.dashboard}
        onClick={useLinkClick(ROUTES.dashboard)}
        className="flex items-center"
      >
        {!logoFailed ? (
          <BrandLogo variant="compact" className="h-6 w-auto" onFail={() => setLogoFailed(true)} />
        ) : (
          <span className="text-base font-semibold">{brand.platformName}</span>
        )}
      </a>
      <div className="ms-auto flex items-center gap-1 sm:gap-2">
        <a
          href={ROUTES.dashboard}
          onClick={useLinkClick(ROUTES.dashboard)}
          className="hidden items-center gap-2 rounded px-2 py-1 text-sm hover:bg-[var(--surface-raised)] sm:flex"
          title={t('Total balance across real accounts')}
        >
          <Wallet className="h-4 w-4 text-text-secondary" aria-hidden />
          <span className="font-semibold tabular-nums">{formatMoney(total)}</span>
        </a>
        <NotificationBell />
        <button
          type="button"
          onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
          aria-label={t(theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme')}
          className="rounded p-2 text-text-secondary hover:bg-[var(--surface-raised)] hover:text-text-primary"
        >
          {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
        </button>
        <a
          href={terminalUrl(activeLogin)}
          className="hidden items-center gap-1.5 rounded bg-[var(--brand-primary)] px-3 py-1.5 text-sm font-medium text-[var(--brand-primary-contrast)] hover:brightness-110 sm:flex"
        >
          {t('Trade')}
          <ExternalLink className="h-3.5 w-3.5" aria-hidden />
        </a>
        <div className="relative" onMouseDown={(event) => event.stopPropagation()}>
          <button
            type="button"
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            aria-label={t('Account menu')}
            onClick={() => setMenuOpen((open) => !open)}
            className="flex items-center gap-1 rounded p-1.5 text-text-secondary hover:bg-[var(--surface-raised)] hover:text-text-primary"
          >
            <CircleUser className="h-5 w-5" />
            <ChevronDown className="h-3 w-3" aria-hidden />
          </button>
          {menuOpen && (
            <div
              role="menu"
              className="absolute end-0 top-10 z-50 w-64 rounded border border-[var(--border-strong)] bg-[var(--surface-overlay)] p-1 shadow-[var(--shadow-panel)]"
            >
              <div className="px-3 py-2">
                <div className="truncate text-sm font-medium">{me.data?.name || t('Trader')}</div>
                <div className="truncate text-2xs text-text-muted">{me.data?.email ?? ''}</div>
              </div>
              <div className="my-1 border-t border-[var(--border-default)]" />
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
              <div className="my-1 border-t border-[var(--border-default)]" />
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  markSignedOut();
                  services.auth.signOut();
                  useSessionStore.getState().reset();
                }}
                className="flex w-full items-center gap-2 rounded px-3 py-1.5 text-start text-sm text-text-secondary hover:bg-[var(--surface-raised)] hover:text-text-primary"
              >
                <LogOut className="h-4 w-4" aria-hidden />
                {t('Sign out')}
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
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
      className="flex items-center gap-2 rounded px-3 py-1.5 text-sm text-text-secondary hover:bg-[var(--surface-raised)] hover:text-text-primary"
    >
      <Icon className="h-4 w-4" aria-hidden />
      {children}
    </a>
  );
}

function Sidebar({
  route,
  collapsed,
  onToggleCollapsed,
  className,
  closeIcon = false,
}: {
  route: Route;
  collapsed: boolean;
  onToggleCollapsed: () => void;
  className?: string;
  closeIcon?: boolean;
}) {
  const activeLogin = useSessionStore((s) => s.activeLogin);
  const brand = useBrand();
  const [open, setOpen] = useState<Record<string, boolean>>({});
  return (
    <nav
      aria-label={t('Client area')}
      className={cn(
        'shrink-0 flex-col border-e border-[var(--border-default)] bg-[var(--background-primary)] transition-[width]',
        collapsed ? 'w-16' : 'w-64',
        className,
      )}
    >
      <div className="flex-1 overflow-y-auto py-3">
        {NAV.map((group) => {
          const isOpen = open[group.title] ?? true;
          return (
            <div key={group.title} className="mb-2">
              <button
                type="button"
                onClick={() => setOpen((o) => ({ ...o, [group.title]: !isOpen }))}
                aria-expanded={isOpen}
                className={cn(
                  'flex w-full items-center gap-3 px-4 py-2 text-sm font-medium text-text-primary hover:bg-[var(--surface-raised)]',
                  collapsed && 'justify-center px-0',
                )}
                title={t(group.title)}
              >
                <group.icon className="h-4 w-4 shrink-0 text-text-secondary" aria-hidden />
                {!collapsed && <span className="flex-1 text-start">{t(group.title)}</span>}
                {!collapsed && (
                  <ChevronDown
                    className={cn(
                      'h-3.5 w-3.5 transition-transform',
                      !isOpen && '-rotate-90 rtl:rotate-90',
                    )}
                    aria-hidden
                  />
                )}
              </button>
              {isOpen &&
                group.items.map((item) => {
                  const href = item.to === 'terminal' ? terminalUrl(activeLogin) : ROUTES[item.to];
                  const active = href === route;
                  return (
                    <SidebarLink
                      key={item.label}
                      href={href}
                      external={item.to === 'terminal'}
                      active={active}
                      collapsed={collapsed}
                      icon={item.icon}
                      badge={item.badge}
                    >
                      {item.to === 'terminal' ? productName(brand.brokerName) : t(item.label)}
                    </SidebarLink>
                  );
                })}
            </div>
          );
        })}
      </div>
      <div className="border-t border-[var(--border-default)] p-2">
        <button
          type="button"
          onClick={onToggleCollapsed}
          aria-label={t(
            closeIcon ? 'Close menu' : collapsed ? 'Expand sidebar' : 'Collapse sidebar',
          )}
          className="flex w-full items-center justify-center rounded p-2 text-text-secondary hover:bg-[var(--surface-raised)]"
        >
          {closeIcon ? (
            <X className="h-4 w-4" />
          ) : collapsed ? (
            <ChevronRight className="h-4 w-4 rtl:rotate-180" />
          ) : (
            <ChevronLeft className="h-4 w-4 rtl:rotate-180" />
          )}
        </button>
      </div>
    </nav>
  );
}

function SidebarLink({
  href,
  external,
  active,
  collapsed,
  icon: Icon,
  badge,
  children,
}: {
  href: string;
  external: boolean;
  active: boolean;
  collapsed: boolean;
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
      title={collapsed ? String(children) : undefined}
      className={cn(
        'mx-2 my-0.5 flex items-center gap-3 rounded px-3 py-2 text-sm',
        collapsed ? 'justify-center px-0' : 'ps-11',
        active
          ? 'bg-[var(--surface-raised)] font-medium text-text-primary ring-1 ring-[var(--border-strong)]'
          : 'text-text-secondary hover:bg-[var(--surface-raised)] hover:text-text-primary',
      )}
    >
      {collapsed ? (
        <Icon className="h-4 w-4" aria-hidden />
      ) : (
        <>
          <span className="flex-1">{children}</span>
          {badge && (
            <span className="rounded-full bg-[rgba(var(--info-rgb),0.15)] px-2 py-0.5 text-2xs font-medium text-[var(--info)]">
              {badge}
            </span>
          )}
          {external && <ExternalLink className="h-3.5 w-3.5 text-text-muted" aria-hidden />}
        </>
      )}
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
      className="flex flex-wrap items-center gap-3 border-b border-[rgba(var(--info-rgb),0.35)] bg-[rgba(var(--info-rgb),0.08)] px-4 py-3 sm:px-6 lg:px-10"
    >
      <p className="flex-1 text-sm">{t('You are signed in.')}</p>
      <a
        href={url}
        className="inline-flex items-center gap-1.5 rounded bg-[var(--brand-primary)] px-4 py-2 text-sm font-medium text-[var(--brand-primary-contrast)] hover:brightness-110"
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
    <div className="flex flex-wrap items-center gap-3 border-b border-[rgba(var(--warning-rgb),0.35)] bg-[rgba(var(--warning-rgb),0.10)] px-4 py-3 sm:px-6 lg:px-10">
      <span className="flex h-9 w-9 items-center justify-center rounded-full border-2 border-[rgba(var(--warning-rgb),0.6)] text-[var(--warning)]">
        <Clock className="h-4 w-4" aria-hidden />
      </span>
      <p className="flex-1 text-sm">{message}</p>
      <a
        href={ROUTES.verification}
        onClick={onVerification}
        className="rounded bg-[var(--brand-primary)] px-4 py-2 text-sm font-medium text-[var(--brand-primary-contrast)] hover:brightness-110"
      >
        {t(!data.profileComplete ? 'Complete' : 'Continue')}
      </a>
    </div>
  );
}
