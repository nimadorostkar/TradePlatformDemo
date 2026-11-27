import { useEffect, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Lock } from 'lucide-react';
import { cn } from '@/components/ui/cn';
import { Button } from '@/components/ui/primitives';
import { serverText, type NotificationPreference, type PortalNotification } from '../api';
import {
  formatDateTime,
  paKeys,
  useClientAreaApi,
  useMarkNotificationsRead,
  useNotificationList,
  useNotificationPreferences,
} from '../hooks';
import { navigate, portalLink } from '../router';
import {
  Card,
  ErrorNotice,
  ErrorState,
  LoadingState,
  Notice,
  PageHeader,
  SectionTitle,
  Select,
} from '../components/ui';
import { errorMessage, errorReference } from '../components/format';
import { t } from '../i18n';

const CATEGORY_LABEL: Record<string, string> = {
  security: 'Security',
  account: 'Account',
  payments: 'Payments',
  trading: 'Trading',
  support: 'Support',
  partners: 'Partners',
  rewards: 'Rewards',
  marketing: 'News',
};

/** Every notification, filtered and marked read here, and what to receive. */
export default function NotificationsPage() {
  return (
    <>
      <PageHeader
        title="Notifications"
        description="What happened on your account, newest first. Choose below which ones you receive."
      />
      <NotificationList />
      <Preferences />
    </>
  );
}

function NotificationList() {
  const [category, setCategory] = useState('');
  const [unread, setUnread] = useState(false);
  const list = useNotificationList({ category, unread });
  const markRead = useMarkNotificationsRead();
  const items = list.data?.pages.flatMap((p) => p.items) ?? [];
  const unreadTotal = list.data?.pages[0]?.unread ?? 0;

  const follow = (n: PortalNotification) => {
    if (!n.read) markRead.mutate([n.id]);
    if (n.link) {
      const target = portalLink(n.link);
      navigate(target.path, { search: target.search });
    }
  };

  return (
    <section className="mb-8">
      <div className="mb-3 flex flex-wrap items-end gap-3">
        <label className="text-sm">
          <span className="mb-1 block text-xs text-text-secondary">{t('Show')}</span>
          <Select value={category} onChange={(e) => setCategory(e.target.value)}>
            <option value="">{t('All categories')}</option>
            {Object.entries(CATEGORY_LABEL).map(([id, label]) => (
              <option key={id} value={id}>
                {t(label)}
              </option>
            ))}
          </Select>
        </label>
        <label className="flex h-9 items-center gap-2 text-sm">
          <input type="checkbox" checked={unread} onChange={(e) => setUnread(e.target.checked)} />
          {t('Unread only')}
        </label>
        <div className="ms-auto">
          <Button
            type="button"
            size="md"
            disabled={unreadTotal === 0}
            loading={markRead.isPending && markRead.variables === null}
            onClick={() => markRead.mutate(null)}
          >
            {unreadTotal > 0 ? t('Mark all read ({n})', { n: unreadTotal }) : t('Mark all read')}
          </Button>
        </div>
      </div>
      {list.isPending ? (
        <LoadingState label="Loading notifications…" />
      ) : list.isError ? (
        <ErrorState
          title="Could not load notifications"
          description={errorMessage(list.error)}
          reference={errorReference(list.error)}
          onRetry={() => void list.refetch()}
        />
      ) : items.length === 0 ? (
        <Card className="p-6 text-center text-sm text-text-secondary">
          {unread || category ? t('Nothing matches.') : t('No notifications yet.')}
        </Card>
      ) : (
        <Card className="divide-y divide-[var(--border-default)]">
          {items.map((n) => (
            <div key={n.id} className="flex items-start gap-3 px-4 py-3">
              <span
                className={cn(
                  'mt-1.5 h-2 w-2 shrink-0 rounded-full',
                  n.read ? 'bg-transparent' : 'bg-[var(--brand-primary)]',
                )}
                aria-hidden
              />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-baseline gap-x-2">
                  <span className={cn('text-sm', !n.read && 'font-semibold')} dir="auto">
                    {serverText(n.title, n.titleTemplate, n.vars)}
                  </span>
                  <span className="text-2xs uppercase tracking-wide text-text-muted">
                    {t(CATEGORY_LABEL[n.category] ?? n.category)}
                  </span>
                  {!n.read && <span className="sr-only">{t('unread')}</span>}
                </div>
                {n.body && (
                  <p className="mt-0.5 whitespace-pre-line text-sm text-text-secondary" dir="auto">
                    {serverText(n.body, n.bodyTemplate, n.vars)}
                  </p>
                )}
                <div className="mt-1 text-xs text-text-muted">{formatDateTime(n.createdAt)}</div>
              </div>
              <div className="flex shrink-0 gap-1">
                {n.link && (
                  <Button type="button" size="sm" variant="ghost" onClick={() => follow(n)}>
                    {t('Open')}
                  </Button>
                )}
                {!n.read && (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => markRead.mutate([n.id])}
                    aria-label={t('Mark read: {title}', {
                      title: serverText(n.title, n.titleTemplate, n.vars),
                    })}
                  >
                    {t('Mark read')}
                  </Button>
                )}
              </div>
            </div>
          ))}
        </Card>
      )}
      {list.hasNextPage && (
        <div className="mt-3 text-center">
          <Button
            type="button"
            size="md"
            loading={list.isFetchingNextPage}
            onClick={() => void list.fetchNextPage()}
          >
            {t('Show older')}
          </Button>
        </div>
      )}
      {markRead.isError && <ErrorNotice error={markRead.error} className="mt-3" />}
    </section>
  );
}

function Preferences() {
  const api = useClientAreaApi();
  const queryClient = useQueryClient();
  const prefs = useNotificationPreferences();
  const [draft, setDraft] = useState<NotificationPreference[] | null>(null);
  useEffect(() => {
    if (prefs.data) setDraft(prefs.data.categories);
  }, [prefs.data]);
  const save = useMutation({
    mutationFn: (rows: NotificationPreference[]) =>
      api.setNotificationPreferences(
        Object.fromEntries(
          rows.filter((r) => !r.locked).map((r) => [r.id, { inApp: r.inApp, email: r.email }]),
        ),
      ),
    onSuccess: (data) => queryClient.setQueryData(paKeys.notificationPrefs, data),
  });

  const set = (id: string, field: 'inApp' | 'email', value: boolean) => {
    save.reset();
    setDraft((rows) => rows?.map((r) => (r.id === id ? { ...r, [field]: value } : r)) ?? null);
  };
  const changed =
    draft !== null &&
    prefs.data !== undefined &&
    JSON.stringify(draft) !== JSON.stringify(prefs.data.categories);

  return (
    <section className="mb-8">
      <SectionTitle>{t('What you receive')}</SectionTitle>
      {prefs.isPending || draft === null ? (
        prefs.isError ? (
          <ErrorNotice error={prefs.error} />
        ) : (
          <LoadingState label="Loading preferences…" />
        )
      ) : (
        <Card className="p-5">
          {!prefs.data?.emailAvailable && (
            <Notice tone="info" className="mb-4">
              {t(
                'Email is not set up on this server yet, so only in-app notifications are sent. Your email choices are kept for when it is.',
              )}
            </Notice>
          )}
          <table className="w-full text-sm">
            <thead>
              <tr className="text-start text-xs text-text-secondary">
                <th className="pb-2 text-start font-medium">{t('Category')}</th>
                <th className="w-20 pb-2 text-center font-medium">{t('In app')}</th>
                <th className="w-20 pb-2 text-center font-medium">{t('Email')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-default)]">
              {draft.map((row) => (
                <tr key={row.id}>
                  <td className="py-2.5 pe-3">
                    <div className="flex items-center gap-1.5 font-medium">
                      {t(row.label)}
                      {row.locked && (
                        <Lock className="h-3.5 w-3.5 text-text-muted" aria-label={t('Always on')} />
                      )}
                    </div>
                    <div className="text-xs text-text-secondary">{t(row.description)}</div>
                  </td>
                  <td className="text-center">
                    <input
                      type="checkbox"
                      className="h-4 w-4"
                      checked={row.inApp}
                      disabled={row.locked}
                      onChange={(e) => set(row.id, 'inApp', e.target.checked)}
                      aria-label={t('{label} in the app', { label: t(row.label) })}
                    />
                  </td>
                  <td className="text-center">
                    <input
                      type="checkbox"
                      className="h-4 w-4"
                      checked={row.email}
                      disabled={row.locked}
                      onChange={(e) => set(row.id, 'email', e.target.checked)}
                      aria-label={t('{label} by email', { label: t(row.label) })}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {save.isError && <ErrorNotice error={save.error} className="mt-3" />}
          {save.isSuccess && !changed && (
            <Notice tone="success" className="mt-3">
              {t('Saved.')}
            </Notice>
          )}
          <div className="mt-4 flex gap-2">
            <Button
              type="button"
              variant="primary"
              size="md"
              disabled={!changed}
              loading={save.isPending}
              onClick={() => save.mutate(draft)}
            >
              {t('Save preferences')}
            </Button>
            {changed && (
              <Button
                type="button"
                size="md"
                onClick={() => setDraft(prefs.data?.categories ?? null)}
              >
                {t('Undo changes')}
              </Button>
            )}
          </div>
        </Card>
      )}
    </section>
  );
}
