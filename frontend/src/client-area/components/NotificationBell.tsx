import { useEffect, useState } from 'react';
import { Bell } from 'lucide-react';
import { cn } from '@/components/ui/cn';
import { serverText, type PortalNotification } from '../api';
import { formatDateTime, useMarkNotificationsRead, useNotificationSummary } from '../hooks';
import { ROUTES, navigate, portalLink, useLinkClick } from '../router';
import { t } from '../i18n';

/** The bell in the top bar: the unread count and the latest few. */
export function NotificationBell() {
  const summary = useNotificationSummary();
  const markRead = useMarkNotificationsRead();
  const [open, setOpen] = useState(false);
  const seeAll = useLinkClick(ROUTES.notifications);
  const unread = summary.data?.unread ?? 0;

  useEffect(() => {
    if (!open) return;
    const close = () => setOpen(false);
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const follow = (n: PortalNotification) => {
    setOpen(false);
    if (!n.read) markRead.mutate([n.id]);
    if (n.link) {
      const target = portalLink(n.link);
      navigate(target.path, { search: target.search });
    }
  };

  return (
    <div className="relative" onMouseDown={(event) => event.stopPropagation()}>
      <button
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={unread > 0 ? t('Notifications, {n} unread', { n: unread }) : t('Notifications')}
        onClick={() => setOpen((o) => !o)}
        className="xf-icon-btn"
      >
        <Bell className="h-[18px] w-[18px]" aria-hidden />
        {unread > 0 && (
          <span className="absolute -end-0.5 -top-0.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-[var(--negative-fill)] px-1 text-[10px] font-semibold leading-none text-white">
            {unread > 99 ? '99+' : unread}
          </span>
        )}
      </button>
      {open && (
        <div
          role="dialog"
          aria-label={t('Notifications')}
          className="xf-menu absolute !start-auto end-0 top-14 z-50 w-96 max-w-[calc(100vw-2rem)] !p-2"
        >
          <div className="flex items-center justify-between px-3 pb-2 pt-1">
            <span className="font-display text-lg font-medium">{t('Notifications')}</span>
            {unread > 0 && (
              <button
                type="button"
                onClick={() => markRead.mutate(null)}
                className="text-xs text-text-secondary hover:text-text-primary hover:underline"
              >
                {t('Mark all read')}
              </button>
            )}
          </div>
          {summary.isPending ? (
            <p className="px-3 py-4 text-sm text-text-muted">{t('Loading…')}</p>
          ) : !summary.data || summary.data.items.length === 0 ? (
            <p className="px-3 py-4 text-sm text-text-muted">{t('Nothing yet.')}</p>
          ) : (
            <ul className="max-h-96 overflow-y-auto">
              {summary.data.items.map((n) => (
                <li key={n.id}>
                  <button
                    type="button"
                    onClick={() => follow(n)}
                    className="flex w-full gap-3 rounded-[14px] px-3 py-2.5 text-start transition-colors hover:bg-[var(--surface-raised)]"
                  >
                    <span
                      className={cn(
                        'mt-1.5 h-2 w-2 shrink-0 rounded-full',
                        n.read ? 'bg-transparent' : 'bg-[var(--brand-primary)]',
                      )}
                      aria-hidden
                    />
                    <span className="min-w-0 flex-1">
                      <span className={cn('block text-sm', !n.read && 'font-semibold')} dir="auto">
                        {serverText(n.title, n.titleTemplate, n.vars)}
                        {!n.read && <span className="sr-only"> {t('(unread)')}</span>}
                      </span>
                      {n.body && (
                        <span className="line-clamp-2 block text-xs text-text-secondary" dir="auto">
                          {serverText(n.body, n.bodyTemplate, n.vars)}
                        </span>
                      )}
                      <span className="block text-2xs text-text-muted">
                        {formatDateTime(n.createdAt)}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          <a
            href={ROUTES.notifications}
            onClick={(event) => {
              setOpen(false);
              seeAll(event);
            }}
            className="mt-1 block rounded-full bg-[var(--surface-raised)] px-3 py-2.5 text-center text-sm font-semibold text-text-primary transition-colors hover:bg-[var(--text-primary)] hover:text-[var(--background-secondary)]"
          >
            {t('See all notifications')}
          </a>
        </div>
      )}
    </div>
  );
}
