import { useMemo } from 'react';
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useServices } from '@/app/providers/services';
import { env } from '@/app/config/env';
import { ClientAreaApi, type AccountKind, type ClientAccount } from './api';
import { requestStepUp } from './step-up';
import { intlLocale, timeZone } from './i18n';

/**
 * Data hooks for the client area. Everything is React Query keyed under
 * 'pa' so a money movement can invalidate exactly what it changed; the
 * account list polls, because balances and equity move while the page is
 * open (positions run in the terminal next door).
 */

export const paKeys = {
  all: ['pa'] as const,
  me: ['pa', 'me'] as const,
  accounts: ['pa', 'accounts'] as const,
  catalogue: ['pa', 'catalogue'] as const,
  transactions: ['pa', 'transactions'] as const,
  verification: ['pa', 'verification'] as const,
  config: ['pa', 'config'] as const,
  security: ['pa', 'security'] as const,
  sessions: ['pa', 'security', 'sessions'] as const,
  activity: ['pa', 'security', 'activity'] as const,
  passkeys: ['pa', 'security', 'passkeys'] as const,
  wallet: ['pa', 'wallet'] as const,
  operations: ['pa', 'operations'] as const,
  paymentMethods: ['pa', 'payment-methods'] as const,
  bankAccounts: ['pa', 'bank-accounts'] as const,
  kycDocuments: ['pa', 'kyc-documents'] as const,
  agreements: ['pa', 'agreements'] as const,
  statements: ['pa', 'statements'] as const,
  notifications: ['pa', 'notifications'] as const,
  notificationPrefs: ['pa', 'notification-prefs'] as const,
  support: ['pa', 'support'] as const,
  tickets: ['pa', 'support', 'tickets'] as const,
  assistant: ['pa', 'support', 'assistant'] as const,
  partners: ['pa', 'partners'] as const,
  rewards: ['pa', 'rewards'] as const,
  copyTrading: ['pa', 'copy-trading'] as const,
};

export function useClientAreaApi(): ClientAreaApi {
  const services = useServices();
  return useMemo(
    () => new ClientAreaApi(env().crmHttpUrl, services.tokens, undefined, requestStepUp),
    [services.tokens],
  );
}

export function useMe() {
  const api = useClientAreaApi();
  return useQuery({ queryKey: paKeys.me, queryFn: ({ signal }) => api.me(signal) });
}

export function useAccounts(options: { poll?: boolean } = {}) {
  const api = useClientAreaApi();
  return useQuery({
    queryKey: paKeys.accounts,
    queryFn: ({ signal }) => api.accounts(signal),
    refetchInterval: options.poll === false ? false : 5_000,
    staleTime: 2_000,
  });
}

export function useCatalogue() {
  const api = useClientAreaApi();
  return useQuery({
    queryKey: paKeys.catalogue,
    queryFn: ({ signal }) => api.catalogue(signal),
    staleTime: Infinity,
  });
}

export function usePortalConfig() {
  const api = useClientAreaApi();
  return useQuery({
    queryKey: paKeys.config,
    queryFn: ({ signal }) => api.config(signal),
    staleTime: Infinity,
  });
}

export function useTransactions() {
  const api = useClientAreaApi();
  return useQuery({
    queryKey: paKeys.transactions,
    queryFn: ({ signal }) => api.transactions(signal),
  });
}

export function useVerification() {
  const api = useClientAreaApi();
  return useQuery({
    queryKey: paKeys.verification,
    queryFn: ({ signal }) => api.verification(signal),
    // The identity step verifies itself after the demo's review delay; poll
    // while something is pending so the page catches up without a reload.
    refetchInterval: (query) =>
      query.state.data?.verification.steps.some((s) => s.status === 'pending') ? 5_000 : false,
  });
}

/** Every verification document the client has uploaded, with its review. */
export function useKycDocuments() {
  const api = useClientAreaApi();
  return useQuery({
    queryKey: paKeys.kycDocuments,
    queryFn: ({ signal }) => api.kycDocuments(signal),
  });
}

/** Re-reads what a verification submission or decision changes. */
export function useInvalidateVerification() {
  const queryClient = useQueryClient();
  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: paKeys.verification }),
      queryClient.invalidateQueries({ queryKey: paKeys.kycDocuments }),
      queryClient.invalidateQueries({ queryKey: paKeys.me }),
    ]);
}

export function useAgreements() {
  const api = useClientAreaApi();
  return useQuery({
    queryKey: paKeys.agreements,
    queryFn: ({ signal }) => api.agreements(signal),
  });
}

export function useAgreementText(id: string | null) {
  const api = useClientAreaApi();
  return useQuery({
    queryKey: [...paKeys.agreements, id],
    queryFn: ({ signal }) => api.agreement(id as string, signal),
    enabled: id !== null,
    staleTime: Infinity,
  });
}

export function useAcceptAgreement() {
  const api = useClientAreaApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { id: string; version: string }) =>
      api.acceptAgreement(input.id, input.version),
    onSuccess: (list) => queryClient.setQueryData(paKeys.agreements, list),
  });
}

export function useStatements() {
  const api = useClientAreaApi();
  return useQuery({
    queryKey: paKeys.statements,
    queryFn: ({ signal }) => api.statements(signal),
  });
}

/** The latest notifications and the unread count, for the bell; polled. */
export function useNotificationSummary() {
  const api = useClientAreaApi();
  return useQuery({
    queryKey: [...paKeys.notifications, 'summary'],
    queryFn: ({ signal }) => api.notifications({ limit: 6 }, signal),
    refetchInterval: 30_000,
  });
}

/** Every notification, newest first, a page at a time. */
export function useNotificationList(filter: { category: string; unread: boolean }) {
  const api = useClientAreaApi();
  return useInfiniteQuery({
    queryKey: [...paKeys.notifications, 'list', filter],
    queryFn: ({ signal, pageParam }) =>
      api.notifications(
        {
          category: filter.category || undefined,
          unread: filter.unread,
          before: pageParam,
          limit: 30,
        },
        signal,
      ),
    initialPageParam: 0,
    getNextPageParam: (last) => (last.more ? last.items[last.items.length - 1]?.id : undefined),
  });
}

export function useMarkNotificationsRead() {
  const api = useClientAreaApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (ids: number[] | null) => api.markNotificationsRead(ids),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: paKeys.notifications }),
  });
}

export function useNotificationPreferences() {
  const api = useClientAreaApi();
  return useQuery({
    queryKey: paKeys.notificationPrefs,
    queryFn: ({ signal }) => api.notificationPreferences(signal),
  });
}

export function useSupportConfig() {
  const api = useClientAreaApi();
  return useQuery({
    queryKey: paKeys.support,
    queryFn: ({ signal }) => api.supportConfig(signal),
    staleTime: 5 * 60_000,
  });
}

export function useTickets() {
  const api = useClientAreaApi();
  return useQuery({ queryKey: paKeys.tickets, queryFn: ({ signal }) => api.tickets(signal) });
}

/** The chat with the support assistant: whether it is on, and the open conversation. */
export function useAssistant(enabled: boolean) {
  const api = useClientAreaApi();
  return useQuery({
    queryKey: paKeys.assistant,
    queryFn: ({ signal }) => api.assistant(signal),
    enabled,
  });
}

/** The partner programme: the application, or the link, referrals and rebates. */
export function usePartners() {
  const api = useClientAreaApi();
  return useQuery({
    queryKey: paKeys.partners,
    queryFn: ({ signal }) => api.partners(signal),
  });
}

/** Points, tier and promotions. */
export function useRewards() {
  const api = useClientAreaApi();
  return useQuery({
    queryKey: paKeys.rewards,
    queryFn: ({ signal }) => api.rewards(signal),
  });
}

/** Strategies on offer, the client's own, and what they copy. Results move with the market. */
export function useCopyTrading() {
  const api = useClientAreaApi();
  return useQuery({
    queryKey: paKeys.copyTrading,
    queryFn: ({ signal }) => api.copyTrading(signal),
    refetchInterval: 15_000,
  });
}

/** One request with its messages; polled while we may still reply. */
export function useTicket(id: number | null) {
  const api = useClientAreaApi();
  return useQuery({
    queryKey: [...paKeys.tickets, id],
    queryFn: ({ signal }) => api.ticket(id as number, signal),
    enabled: id !== null,
    refetchInterval: (query) => (query.state.data?.ticket.status === 'closed' ? false : 20_000),
  });
}

export function useStatement(period: string | null) {
  const api = useClientAreaApi();
  return useQuery({
    queryKey: [...paKeys.statements, period],
    queryFn: ({ signal }) => api.statement(period as string, signal),
    enabled: period !== null,
  });
}

export function useSecurity() {
  const api = useClientAreaApi();
  return useQuery({ queryKey: paKeys.security, queryFn: ({ signal }) => api.security(signal) });
}

/** Re-reads everything a security change can affect, the profile included. */
export function useInvalidateSecurity() {
  const queryClient = useQueryClient();
  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: paKeys.security }),
      queryClient.invalidateQueries({ queryKey: paKeys.me }),
    ]);
}

/** Invalidates what a wallet movement or account change can affect. */
export function useInvalidateMoney() {
  const queryClient = useQueryClient();
  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: paKeys.accounts }),
      queryClient.invalidateQueries({ queryKey: paKeys.transactions }),
      queryClient.invalidateQueries({ queryKey: paKeys.verification }),
      queryClient.invalidateQueries({ queryKey: paKeys.wallet }),
      queryClient.invalidateQueries({ queryKey: paKeys.operations }),
      queryClient.invalidateQueries({ queryKey: paKeys.paymentMethods }),
    ]);
}

/** The wallet; polls while something is on its way, so holds clear on screen. */
export function useWallet() {
  const api = useClientAreaApi();
  return useQuery({
    queryKey: paKeys.wallet,
    queryFn: ({ signal }) => api.wallet(signal),
    refetchInterval: (query) => ((query.state.data?.pendingOperations ?? 0) > 0 ? 5_000 : false),
  });
}

export function useOperations() {
  const api = useClientAreaApi();
  return useQuery({
    queryKey: paKeys.operations,
    queryFn: ({ signal }) => api.operations(signal),
    refetchInterval: (query) =>
      query.state.data?.some((op) => op.status === 'pending') ? 5_000 : false,
  });
}

/** One operation, polled until it is finished. */
export function useOperation(id: number | null) {
  const api = useClientAreaApi();
  return useQuery({
    queryKey: [...paKeys.operations, id],
    queryFn: ({ signal }) => api.operation(id as number, signal),
    enabled: id !== null,
    refetchInterval: (query) => (query.state.data?.status === 'pending' ? 3_000 : false),
  });
}

export function usePaymentMethods() {
  const api = useClientAreaApi();
  return useQuery({
    queryKey: paKeys.paymentMethods,
    queryFn: ({ signal }) => api.paymentMethods(signal),
  });
}

export function useBankAccounts() {
  const api = useClientAreaApi();
  return useQuery({
    queryKey: paKeys.bankAccounts,
    queryFn: ({ signal }) => api.bankAccounts(signal),
  });
}

export function useOpenAccount() {
  const api = useClientAreaApi();
  const services = useServices();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: {
      typeId: number;
      kind: AccountKind;
      currency: string;
      leverage: number;
    }) => api.openAccount(input),
    onSuccess: async () => {
      // The gateway JWT's accounts claim was minted before this account
      // existed; renew it so the terminal can trade the new login at once.
      await services.auth.renew().catch(() => null);
      await queryClient.invalidateQueries({ queryKey: paKeys.accounts });
    },
  });
}

export function totalBalance(
  accounts: readonly ClientAccount[] | undefined,
  kind?: 'real' | 'demo',
) {
  if (!accounts) return 0;
  return accounts
    .filter((a) => (kind ? a.kind === kind : true))
    .reduce((sum, a) => sum + (Number.isFinite(a.balance) ? a.balance : 0), 0);
}

export function formatMoney(value: number | null | undefined, currency = 'USD', digits = 2) {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  return `${new Intl.NumberFormat(intlLocale(), {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(value)} ${currency}`;
}

export function formatSignedMoney(value: number, currency = 'USD') {
  const sign = value > 0 ? '+' : value < 0 ? '−' : '';
  return sign + formatMoney(Math.abs(value), currency);
}

export function formatDateTime(iso: string | number | null | undefined) {
  if (!iso) return '—';
  const date = typeof iso === 'number' ? new Date(iso) : new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat(intlLocale(), {
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: timeZone(),
  }).format(date);
}

/** A date without the time, in the Profile's language and time zone. */
export function formatDate(iso: string | number | null | undefined) {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat(intlLocale(), {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    timeZone: timeZone(),
  }).format(date);
}

/** A plain number (lots, points, counts) in the Profile's language. */
export function formatNumber(value: number, maximumFractionDigits = 2) {
  if (!Number.isFinite(value)) return '—';
  return new Intl.NumberFormat(intlLocale(), { maximumFractionDigits }).format(value);
}
