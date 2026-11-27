import { useEffect, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Download, FileText, Printer } from 'lucide-react';
import { Button, EmptyState, ErrorState, LoadingState } from '@/components/ui/primitives';
import { Modal } from '@/components/ui/Modal';
import { TradingError } from '@/domain/common/errors';
import type { Agreement } from '../api';
import {
  formatDateTime,
  formatSignedMoney,
  formatMoney,
  paKeys,
  useAcceptAgreement,
  useAgreementText,
  useAgreements,
  useClientAreaApi,
  useKycDocuments,
  useStatement,
  useStatements,
} from '../hooks';
import { ROUTES, useLinkClick } from '../router';
import {
  Card,
  Chip,
  ErrorNotice,
  Notice,
  PageHeader,
  Row,
  SectionTitle,
  Select,
} from '../components/ui';
import { errorMessage, errorReference } from '../components/format';
import { agreementBlocks, saveBlob } from '../components/agreement-text';
import { DocumentList } from '../components/kyc-documents';
import { popupBlocked } from '../components/document-file';

/** Agreements, monthly statements and the documents the client sent us. */
export default function DocumentsPage() {
  return (
    <>
      <PageHeader
        title="Documents"
        description="The agreements between you and us, your monthly statements, and the documents you sent for verification."
      />
      <Agreements />
      <Statements />
      <VerificationDocuments />
    </>
  );
}

function Agreements() {
  const agreements = useAgreements();
  const [reading, setReading] = useState<Agreement | null>(null);

  return (
    <section className="mb-8">
      <SectionTitle>Agreements</SectionTitle>
      {agreements.isPending ? (
        <LoadingState label="Loading agreements…" />
      ) : agreements.isError ? (
        <ErrorState
          title="Could not load the agreements"
          description={errorMessage(agreements.error)}
          reference={errorReference(agreements.error)}
          onRetry={() => void agreements.refetch()}
        />
      ) : (
        <Card className="divide-y divide-[var(--border-default)]">
          {agreements.data.map((a) => (
            <div key={a.id} className="flex flex-wrap items-center gap-4 px-5 py-4">
              <FileText className="h-5 w-5 shrink-0 text-text-secondary" aria-hidden />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium">{a.title}</span>
                  <Chip>Version {a.version}</Chip>
                  {!a.required && <Chip>Optional</Chip>}
                </div>
                <p className="mt-0.5 text-sm text-text-secondary">{a.summary}</p>
                <AcceptanceText agreement={a} />
              </div>
              <Button type="button" size="md" onClick={() => setReading(a)}>
                {a.upToDate ? 'Read' : 'Read and accept'}
              </Button>
            </div>
          ))}
        </Card>
      )}
      {reading && <AgreementDialog agreement={reading} onClose={() => setReading(null)} />}
    </section>
  );
}

function AcceptanceText({ agreement: a }: { agreement: Agreement }) {
  if (a.upToDate && a.accepted) {
    return (
      <p className="mt-1 flex items-center gap-1.5 text-xs text-[var(--positive)]">
        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden />
        You accepted version {a.accepted.version} on {formatDateTime(a.accepted.acceptedAt)}
      </p>
    );
  }
  if (a.accepted) {
    return (
      <p className="mt-1 text-xs text-[var(--warning)]">
        Version {a.version} replaces the version {a.accepted.version} you accepted on{' '}
        {formatDateTime(a.accepted.acceptedAt)}. Please read it.
      </p>
    );
  }
  return (
    <p className="mt-1 text-xs text-text-muted">Not accepted yet · in effect from {a.effective}</p>
  );
}

function AgreementDialog({ agreement, onClose }: { agreement: Agreement; onClose: () => void }) {
  const text = useAgreementText(agreement.id);
  const accept = useAcceptAgreement();
  const queryClient = useQueryClient();
  // The list can be older than the text: accept the version actually shown.
  const version = text.data?.agreement.version ?? agreement.version;
  const accepted = agreement.upToDate && agreement.accepted?.version === version;

  useEffect(() => {
    if (accept.error instanceof TradingError && accept.error.code === 'version_changed') {
      void queryClient.invalidateQueries({ queryKey: paKeys.agreements });
    }
  }, [accept.error, queryClient]);

  return (
    <Modal
      title={agreement.title}
      titleId="agreement-title"
      onClose={onClose}
      className="flex max-h-[85vh] max-w-2xl flex-col"
    >
      <div className="mt-1 text-xs text-text-muted">
        Version {version} · in effect from {text.data?.agreement.effective ?? agreement.effective}
      </div>
      <div className="mt-3 min-h-0 flex-1 overflow-y-auto pr-1 text-sm leading-relaxed">
        {text.isPending ? (
          <LoadingState label="Loading the text…" />
        ) : text.isError ? (
          <ErrorNotice error={text.error} />
        ) : (
          agreementBlocks(text.data.text).map((block, i) =>
            block.kind === 'template' ? (
              <Notice key={i} tone="info" className="mb-3">
                <strong>Template text.</strong> {block.text}
              </Notice>
            ) : block.kind === 'heading' ? (
              <h3 key={i} className="mb-1 mt-4 font-semibold">
                {block.text}
              </h3>
            ) : (
              <p key={i} className="mb-2">
                {block.text}
              </p>
            ),
          )
        )}
      </div>
      {accept.isError && <ErrorNotice error={accept.error} className="mt-3" />}
      {accept.isSuccess && (
        <Notice tone="success" className="mt-3">
          Accepted. A record of it is kept with the version and time.
        </Notice>
      )}
      <div className="mt-4 flex justify-end gap-2">
        <Button type="button" size="md" onClick={onClose}>
          Close
        </Button>
        {!accepted && !accept.isSuccess && (
          <Button
            type="button"
            variant="primary"
            size="md"
            loading={accept.isPending}
            disabled={!text.isSuccess}
            onClick={() => accept.mutate({ id: agreement.id, version })}
          >
            I have read and accept version {version}
          </Button>
        )}
      </div>
    </Modal>
  );
}

function Statements() {
  const api = useClientAreaApi();
  const statements = useStatements();
  const periods = statements.data?.periods ?? [];
  const [chosen, setChosen] = useState<string | null>(null);
  const period = chosen ?? periods[0]?.period ?? null;
  const statement = useStatement(period);

  const html = useMutation({
    mutationFn: async (p: string) => {
      // Opened before the request so the browser does not block it.
      const tab = window.open('about:blank', '_blank');
      if (!tab) throw popupBlocked('statement');
      try {
        const blob = await api.statementFile(p, 'html');
        const url = URL.createObjectURL(new Blob([blob], { type: 'text/html' }));
        tab.opener = null;
        tab.location.href = url;
        setTimeout(() => URL.revokeObjectURL(url), 60_000);
      } catch (error) {
        tab.close();
        throw error;
      }
    },
  });
  const csv = useMutation({
    mutationFn: async (p: string) =>
      saveBlob(await api.statementFile(p, 'csv'), `statement-${p}.csv`),
  });

  return (
    <section className="mb-8">
      <SectionTitle>Monthly statements</SectionTitle>
      <Card className="p-5">
        {statements.isPending ? (
          <LoadingState label="Loading statements…" />
        ) : statements.isError ? (
          <ErrorState
            title="Could not load statements"
            description={errorMessage(statements.error)}
            reference={errorReference(statements.error)}
            onRetry={() => void statements.refetch()}
          />
        ) : period === null ? (
          <EmptyState title="No statements yet" />
        ) : (
          <>
            <div className="flex flex-wrap items-end gap-3">
              <label className="text-sm">
                <span className="mb-1 block text-xs text-text-secondary">Month</span>
                <Select
                  value={period}
                  onChange={(e) => setChosen(e.target.value)}
                  className="min-w-48"
                >
                  {periods.map((p) => (
                    <option key={p.period} value={p.period}>
                      {p.label}
                    </option>
                  ))}
                </Select>
              </label>
              <Button
                type="button"
                size="md"
                onClick={() => html.mutate(period)}
                loading={html.isPending}
              >
                <Printer className="h-3.5 w-3.5" aria-hidden />
                View and print
              </Button>
              <Button
                type="button"
                size="md"
                onClick={() => csv.mutate(period)}
                loading={csv.isPending}
              >
                <Download className="h-3.5 w-3.5" aria-hidden />
                Download CSV
              </Button>
            </div>
            {(html.isError || csv.isError) && (
              <ErrorNotice error={html.error ?? csv.error} className="mt-3" />
            )}
            <div className="mt-5">
              {statement.isPending ? (
                <LoadingState label="Loading the statement…" />
              ) : statement.isError ? (
                <ErrorNotice error={statement.error} />
              ) : (
                <div className="grid gap-4 md:grid-cols-2">
                  {statement.data.sections.map((section) => (
                    <div
                      key={section.kind + (section.login ?? '')}
                      className="rounded border border-[var(--border-default)] p-4"
                    >
                      <div className="mb-2 flex items-baseline justify-between gap-2">
                        <span className="font-medium">{section.title}</span>
                        <span className="text-xs text-text-muted">
                          {section.lines.length}{' '}
                          {section.lines.length === 1 ? 'movement' : 'movements'}
                        </span>
                      </div>
                      <div className="space-y-1">
                        <Row
                          label="Opening balance"
                          value={formatMoney(section.opening, statement.data.currency)}
                        />
                        <Row
                          label="Money in"
                          value={formatSignedMoney(section.credits, statement.data.currency)}
                        />
                        <Row
                          label="Money out"
                          value={formatSignedMoney(
                            -Math.abs(section.debits),
                            statement.data.currency,
                          )}
                        />
                        <Row
                          label="Closing balance"
                          value={formatMoney(section.closing, statement.data.currency)}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
            <p className="mt-4 text-xs text-text-muted">
              Months run in UTC. The printable statement lists every movement; the CSV opens in any
              spreadsheet.
            </p>
          </>
        )}
      </Card>
    </section>
  );
}

function VerificationDocuments() {
  const documents = useKycDocuments();
  const goVerify = useLinkClick(ROUTES.verification);
  return (
    <section className="mb-8">
      <SectionTitle>Verification documents</SectionTitle>
      {documents.isPending ? (
        <LoadingState label="Loading documents…" />
      ) : documents.isError ? (
        <ErrorState
          title="Could not load your documents"
          description={errorMessage(documents.error)}
          reference={errorReference(documents.error)}
          onRetry={() => void documents.refetch()}
        />
      ) : documents.data.length === 0 ? (
        <Card className="p-5 text-sm text-text-secondary">
          You have not sent any documents yet.{' '}
          <a
            href={ROUTES.verification}
            onClick={goVerify}
            className="font-medium text-[var(--brand-primary)] hover:underline"
          >
            Go to verification
          </a>
        </Card>
      ) : (
        <>
          <DocumentList documents={documents.data} showReview />
          <p className="mt-2 text-xs text-text-muted">
            Your documents are stored encrypted. Each view uses a link that works for two minutes
            and is recorded.
          </p>
        </>
      )}
    </section>
  );
}
