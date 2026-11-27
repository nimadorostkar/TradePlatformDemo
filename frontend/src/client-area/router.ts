import { useCallback, useEffect, useState, type MouseEvent } from 'react';
import { PA_PREFIX, clientAreaBase, terminalHref } from '@/app/surfaces';

/**
 * The client area's routing: real paths driven by the History API. Small
 * on purpose — a handful of pages, no nested layouts, no data loaders — so
 * a dependency-sized router would be mostly unused weight. The terminal
 * keeps its own convention (state in the query string at /).
 *
 * Routes sit under /pa when the client area shares a host with the
 * terminal and at the root on its own subdomain (see app/surfaces.ts), so
 * they are read through getters rather than baked in at import.
 */

export const PA_ROOT = PA_PREFIX;

const PATHS = {
  dashboard: '/dashboard',
  accounts: '/accounts',
  trading: '/trading',
  copyTrading: '/copy-trading',
  wallet: '/wallet',
  deposit: '/payments/deposit',
  withdrawal: '/payments/withdrawal',
  transfer: '/payments/transfer',
  history: '/history',
  verification: '/verification',
  partnership: '/partnership',
  rewards: '/rewards',
  support: '/support',
  profile: '/profile',
  security: '/security',
  documents: '/documents',
  notifications: '/notifications',
  education: '/education',
  // Not a page: loading it ends the session everywhere (app/App.tsx) and
  // lands on the sign-in screen. XFIV Trade's sign-out sends people here.
  signOut: '/sign-out',
} as const;

export type RouteName = keyof typeof PATHS;

/** Addresses that are not pages: no menu entry, no assistant link. */
const NOT_PAGES: ReadonlySet<RouteName> = new Set<RouteName>(['signOut']);

/**
 * Earlier addresses, kept working: other products link to them (the
 * terminal's "create account" and deposit buttons, bookmarks, e-mails). Each
 * lands on its page today, with the tab it meant where it had one.
 */
const ALIASES: Readonly<Record<string, { to: RouteName; search?: string }>> = {
  '/trading/accounts': { to: 'accounts' },
  '/trading/performance': { to: 'history', search: '?tab=trading' },
  '/trading/history': { to: 'history', search: '?tab=orders' },
  '/payments/history': { to: 'history', search: '?tab=financial' },
  '/payments': { to: 'wallet' },
  '/settings': { to: 'profile' },
};
export type Route = string;

/** Absolute paths of every page on the current host. */
export const ROUTES: Readonly<Record<RouteName, Route>> = Object.defineProperties(
  {} as Record<RouteName, Route>,
  Object.fromEntries(
    (Object.keys(PATHS) as RouteName[]).map((name) => [
      name,
      { get: () => clientAreaBase() + PATHS[name], enumerable: true },
    ]),
  ),
);

const NAVIGATE_EVENT = 'pa:navigate';

/**
 * Where a link the server sent (a notification's) leads: a path inside the
 * client area with an optional query. Anything else, an address on another
 * site included, goes to the Dashboard.
 */
export function portalLink(link: string): { href: string; path: string; search: string } {
  const [rawPath = '', rawQuery = ''] = link.split('?', 2);
  const local = /^\/(?!\/)[\w\-/]*$/.test(rawPath);
  const path = clientAreaBase() + (local ? rawPath : PATHS.dashboard);
  const search = local && rawQuery ? `?${new URLSearchParams(rawQuery).toString()}` : '';
  return { href: path + search, path, search };
}

export function isClientAreaPath(pathname: string): boolean {
  return pathname === PA_ROOT || pathname.startsWith(`${PA_ROOT}/`);
}

/** Normalises the address to a known route; unknown ones land on the Dashboard. */
export function resolveRoute(pathname: string): Route {
  return resolveLocation(pathname).route;
}

/**
 * The page an address shows, and the query to put on it when the address
 * was an alias for one of its tabs.
 */
export function resolveLocation(pathname: string): { route: Route; search?: string } {
  const trimmed = pathname.replace(/\/+$/, '') || '/';
  for (const name of Object.keys(PATHS) as RouteName[]) {
    if (trimmed === ROUTES[name]) return { route: ROUTES[name] };
  }
  const base = clientAreaBase();
  const local = base && trimmed.startsWith(base) ? trimmed.slice(base.length) : trimmed;
  const alias = ALIASES[local];
  if (alias) return { route: ROUTES[alias.to], search: alias.search };
  return { route: ROUTES.dashboard };
}

/** The page a bare client-area path names ("/wallet", as the assistant writes it), or null. */
export function pageOfPath(path: string): RouteName | null {
  const trimmed = path.replace(/\/+$/, '');
  return (
    (Object.keys(PATHS) as RouteName[]).find(
      (name) => PATHS[name] === trimmed && !NOT_PAGES.has(name),
    ) ?? null
  );
}

/** Whether an address is the sign-out one (/sign-out, /pa/sign-out on a shared host). */
export function isSignOutPath(pathname: string): boolean {
  return (pathname.replace(/\/+$/, '') || '/') === ROUTES.signOut;
}

/** The client area's own root: '/' on its own origin, '/pa' on a shared host. */
export function clientAreaRoot(): string {
  return clientAreaBase() || '/';
}

/** The page a route belongs to, for highlighting the sidebar. */
export function routeName(route: Route): RouteName | null {
  for (const name of Object.keys(PATHS) as RouteName[]) {
    if (ROUTES[name] === route) return name;
  }
  return null;
}

export function navigate(to: string, options: { replace?: boolean; search?: string } = {}): void {
  const url = to + (options.search ?? '');
  if (options.replace) window.history.replaceState(window.history.state, '', url);
  else window.history.pushState(null, '', url);
  window.dispatchEvent(new Event(NAVIGATE_EVENT));
}

/** The current pathname, re-rendering on navigation and Back/Forward. */
export function usePathname(): string {
  const [pathname, setPathname] = useState(() => window.location.pathname);
  useEffect(() => {
    const update = () => setPathname(window.location.pathname);
    window.addEventListener('popstate', update);
    window.addEventListener(NAVIGATE_EVENT, update);
    return () => {
      window.removeEventListener('popstate', update);
      window.removeEventListener(NAVIGATE_EVENT, update);
    };
  }, []);
  return pathname;
}

/** The full in-app location (path and query), re-rendering when either changes. */
export function useLocationKey(): string {
  const [key, setKey] = useState(() => window.location.pathname + window.location.search);
  useEffect(() => {
    const update = () => setKey(window.location.pathname + window.location.search);
    window.addEventListener('popstate', update);
    window.addEventListener(NAVIGATE_EVENT, update);
    return () => {
      window.removeEventListener('popstate', update);
      window.removeEventListener(NAVIGATE_EVENT, update);
    };
  }, []);
  return key;
}

export function useSearchParam(name: string): string | null {
  const key = useLocationKey();
  void key;
  return new URLSearchParams(window.location.search).get(name);
}

/**
 * A query parameter as page state (a tab, a filter): reading it follows
 * Back/Forward, and setting it replaces the history entry rather than adding
 * one per click.
 */
export function useQueryState<T extends string>(
  name: string,
  allowed: readonly T[],
  fallback: T,
): [T, (value: T) => void] {
  const raw = useSearchParam(name);
  const value = (allowed as readonly string[]).includes(raw ?? '') ? (raw as T) : fallback;
  const set = useCallback(
    (next: T) => {
      const params = new URLSearchParams(window.location.search);
      if (next === fallback) params.delete(name);
      else params.set(name, next);
      const search = params.toString();
      navigate(window.location.pathname, { replace: true, search: search ? `?${search}` : '' });
    },
    [name, fallback],
  );
  return [value, set];
}

/** Click handler for in-app links: same-tab, unmodified clicks route; the rest behave like anchors. */
export function useLinkClick(to: string) {
  return useCallback(
    (event: MouseEvent<HTMLAnchorElement>) => {
      if (event.defaultPrevented || event.button !== 0) return;
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      navigate(to);
    },
    [to],
  );
}

/** The terminal, opened on a given account (its account list honours ?account=). */
export function terminalUrl(login?: string | null): string {
  return terminalHref(login);
}
