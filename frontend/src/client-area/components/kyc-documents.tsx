import { useMutation } from '@tanstack/react-query';
import { Eye, FileText, Image as ImageIcon } from 'lucide-react';
import { Button } from '@/components/ui/primitives';
import type { KycDocument } from '../api';
import { formatDateTime, useClientAreaApi } from '../hooks';
import { t } from '../i18n';
import { ErrorNotice } from './ui';
import { formatFileSize, popupBlocked } from './document-file';

/**
 * Opens one of the client's own documents through a link the server signs
 * for two minutes. A photo opens in a new tab (opened before the request,
 * so the browser does not block it); a PDF downloads.
 */
function useViewDocument() {
  const api = useClientAreaApi();
  return useMutation({
    mutationFn: async (doc: KycDocument) => {
      const pdf = doc.contentType === 'application/pdf';
      const tab = pdf ? null : window.open('about:blank', '_blank');
      if (!pdf && !tab) throw popupBlocked('document');
      try {
        const link = await api.kycDocumentLink(doc.id);
        const href = api.url(link.url);
        if (tab) {
          tab.opener = null;
          tab.location.href = href;
        } else {
          const a = document.createElement('a');
          a.href = href;
          a.rel = 'noopener';
          a.click();
        }
      } catch (error) {
        tab?.close();
        throw error;
      }
    },
  });
}

/** English: translated where shown. */
const REVIEW_LABEL: Record<string, string> = {
  pending: 'In review',
  approved: 'Approved',
  rejected: 'Not accepted',
  expired: 'Expired',
};

export function DocumentList({
  documents,
  showReview = false,
}: {
  documents: KycDocument[];
  showReview?: boolean;
}) {
  const view = useViewDocument();
  return (
    <>
      <ul className="divide-y divide-[var(--border-default)] rounded border border-[var(--border-default)]">
        {documents.map((doc) => {
          const pdf = doc.contentType === 'application/pdf';
          const Icon = pdf ? FileText : ImageIcon;
          const label = t(doc.label);
          return (
            <li key={doc.id} className="flex items-center gap-3 px-3 py-2 text-sm">
              <Icon className="h-4 w-4 shrink-0 text-text-secondary" aria-hidden />
              <div className="min-w-0 flex-1">
                <div className="font-medium">{label}</div>
                <div className="truncate text-xs text-text-muted">
                  <bdi>{doc.fileName || t('File')}</bdi> · <bdi>{formatFileSize(doc.size)}</bdi> ·{' '}
                  {formatDateTime(doc.createdAt)}
                  {showReview && (
                    <>
                      {' · '}
                      {doc.review
                        ? t(REVIEW_LABEL[doc.review.status] ?? doc.review.status)
                        : t('Not submitted')}
                    </>
                  )}
                </div>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => view.mutate(doc)}
                loading={view.isPending && view.variables?.id === doc.id}
                aria-label={
                  pdf ? t('Download {name}', { name: label }) : t('View {name}', { name: label })
                }
              >
                <Eye className="h-3.5 w-3.5" aria-hidden />
                {pdf ? t('Download') : t('View')}
              </Button>
            </li>
          );
        })}
      </ul>
      {view.isError && <ErrorNotice error={view.error} className="mt-2" />}
    </>
  );
}
