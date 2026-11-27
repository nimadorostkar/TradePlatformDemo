import { useMemo, useRef, useState, type FormEvent } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Paperclip, Search, Star, X } from 'lucide-react';
import { cn } from '@/components/ui/cn';
import { Button, Field, Input } from '@/components/ui/primitives';
import type { KycDocument, SupportConfig, SupportTicket, TicketDetail, TicketStatus } from '../api';
import {
  formatDateTime,
  paKeys,
  useClientAreaApi,
  useSupportConfig,
  useTicket,
  useTickets,
} from '../hooks';
import { navigate, portalLink, useQueryState, useSearchParam } from '../router';
import {
  Card,
  ErrorNotice,
  ErrorState,
  LoadingState,
  Notice,
  PageHeader,
  Segmented,
  Select,
} from '../components/ui';
import { errorMessage, errorReference } from '../components/format';
import { DocumentList } from '../components/kyc-documents';
import { documentProblem, formatFileSize, readDocumentType } from '../components/document-file';
import { AssistantChat } from '../components/AssistantChat';
import { t } from '../i18n';

const TABS = ['requests', 'chat', 'new', 'help'] as const;
type Tab = (typeof TABS)[number];

const STATUS: Record<TicketStatus, { label: string; tone: string }> = {
  open: { label: 'Waiting for us', tone: 'text-[var(--warning)]' },
  answered: { label: 'Answered', tone: 'text-[var(--positive)]' },
  awaiting_client: { label: 'Waiting for you', tone: 'text-[var(--negative)]' },
  closed: { label: 'Closed', tone: 'text-text-muted' },
};

/** Help: the client's requests, a form to open one, and the help centre. */
export default function SupportPage() {
  const ticketParam = useSearchParam('ticket');
  const ticketId = ticketParam && /^\d+$/.test(ticketParam) ? Number(ticketParam) : null;
  const config = useSupportConfig();
  const [tab, setTab] = useQueryState<Tab>('tab', TABS, 'requests');

  if (config.isPending) return <LoadingState label="Loading support…" />;
  if (config.isError) {
    return (
      <ErrorState
        title="Could not load support"
        description={errorMessage(config.error)}
        reference={errorReference(config.error)}
        onRetry={() => void config.refetch()}
      />
    );
  }
  if (ticketId !== null) return <TicketView id={ticketId} config={config.data} />;

  return (
    <>
      <PageHeader
        title="Support"
        description="Ask the assistant, find an answer in the help centre, or send us a request and follow it here."
      />
      <div className="mb-5">
        <Segmented
          label="Support sections"
          value={tab}
          onChange={setTab}
          options={[
            { value: 'requests', label: 'My requests' },
            { value: 'chat', label: 'Ask the assistant' },
            { value: 'new', label: 'New request' },
            { value: 'help', label: 'Help centre' },
          ]}
        />
      </div>
      {tab === 'requests' && <TicketList config={config.data} onNew={() => setTab('new')} />}
      {tab === 'chat' && <AssistantChat config={config.data} onNewRequest={() => setTab('new')} />}
      {tab === 'new' && <NewTicket config={config.data} />}
      {tab === 'help' && <HelpCentre config={config.data} onAsk={() => setTab('new')} />}
    </>
  );
}

function openTicket(id: number) {
  navigate(window.location.pathname, { search: `?ticket=${id}` });
}

function labelOf(list: { value: string; label: string }[], value: string) {
  const label = list.find((c) => c.value === value)?.label;
  return label ? t(label) : value;
}

function TicketList({ config, onNew }: { config: SupportConfig; onNew: () => void }) {
  const tickets = useTickets();
  if (tickets.isPending) return <LoadingState label="Loading your requests…" />;
  if (tickets.isError) {
    return (
      <ErrorState
        title="Could not load your requests"
        description={errorMessage(tickets.error)}
        reference={errorReference(tickets.error)}
        onRetry={() => void tickets.refetch()}
      />
    );
  }
  if (tickets.data.length === 0) {
    return (
      <Card className="p-6 text-center">
        <p className="text-sm text-text-secondary">{t('You have not sent us a request yet.')}</p>
        <Button type="button" variant="primary" size="md" className="mt-3" onClick={onNew}>
          {t('New request')}
        </Button>
      </Card>
    );
  }
  return (
    <Card className="divide-y divide-[var(--border-default)]">
      {tickets.data.map((ticket) => (
        <button
          key={ticket.id}
          type="button"
          onClick={() => openTicket(ticket.id)}
          className="flex w-full flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 text-start hover:bg-[var(--surface-raised)]"
        >
          <span className="w-24 shrink-0 font-mono text-xs text-text-muted">
            {ticket.reference}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-medium" dir="auto">
              {ticket.subject}
            </span>
            <span className="block text-xs text-text-secondary">
              {labelOf(config.categories, ticket.category)} ·{' '}
              {ticket.messages === 1
                ? t('{n} message', { n: ticket.messages })
                : t('{n} messages', { n: ticket.messages })}{' '}
              · {t('updated {date}', { date: formatDateTime(ticket.updatedAt) })}
            </span>
          </span>
          <StatusText status={ticket.status} />
        </button>
      ))}
    </Card>
  );
}

function StatusText({ status }: { status: TicketStatus }) {
  const s = STATUS[status];
  return <span className={cn('text-xs font-medium', s.tone)}>{t(s.label)}</span>;
}

/** Files added to a request: uploaded at once, sent with the message. */
function Attachments({
  files,
  onChange,
}: {
  files: KycDocument[];
  onChange: (files: KycDocument[]) => void;
}) {
  const api = useClientAreaApi();
  const input = useRef<HTMLInputElement>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const upload = useMutation({
    mutationFn: (file: File) => api.uploadKycDocument('support_attachment', file, file.name),
    onSuccess: (doc) => onChange([...files, doc]),
  });
  const choose = async (file: File | undefined) => {
    if (!file) return;
    setProblem(null);
    upload.reset();
    const why = documentProblem(file, await readDocumentType(file), true);
    if (why) setProblem(why);
    else upload.mutate(file);
  };
  return (
    <div>
      {files.length > 0 && (
        <ul className="mb-2 space-y-1">
          {files.map((f) => (
            <li key={f.id} className="flex items-center gap-2 text-sm">
              <Paperclip className="h-3.5 w-3.5 text-text-muted" aria-hidden />
              <span className="truncate">{f.fileName || t('File')}</span>
              <span className="text-xs text-text-muted">{formatFileSize(f.size)}</span>
              <button
                type="button"
                onClick={() => onChange(files.filter((x) => x.id !== f.id))}
                className="rounded p-0.5 text-text-muted hover:text-text-primary"
                aria-label={
                  f.fileName ? t('Remove {name}', { name: f.fileName }) : t('Remove file')
                }
              >
                <X className="h-3.5 w-3.5" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      )}
      <input
        ref={input}
        type="file"
        accept="image/jpeg,image/png,application/pdf"
        className="sr-only"
        tabIndex={-1}
        aria-hidden
        onChange={(event) => {
          void choose(event.target.files?.[0]);
          event.target.value = '';
        }}
      />
      {files.length < 5 && (
        <Button
          type="button"
          size="sm"
          variant="ghost"
          loading={upload.isPending}
          onClick={() => input.current?.click()}
        >
          <Paperclip className="h-3.5 w-3.5" aria-hidden />
          {t('Attach a file')}
        </Button>
      )}
      <span className="ms-2 text-xs text-text-muted">
        {t('JPEG, PNG or PDF, up to 10 MB each')}
      </span>
      {problem && (
        <p role="alert" className="mt-1 text-xs text-[var(--negative)]">
          {t(problem)}
        </p>
      )}
      {upload.isError && <ErrorNotice error={upload.error} className="mt-2" />}
    </div>
  );
}

const SENSITIVE_NOTE =
  'Never send your password, a one-time code or your full card number. Card and bank numbers are masked when they are saved.';

function NewTicket({ config }: { config: SupportConfig }) {
  const api = useClientAreaApi();
  const queryClient = useQueryClient();
  const [category, setCategory] = useState('');
  const [priority, setPriority] = useState('normal');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [files, setFiles] = useState<KycDocument[]>([]);
  const send = useMutation({
    mutationFn: () =>
      api.openTicket({
        subject,
        category,
        priority,
        message,
        attachments: files.map((f) => f.id),
      }),
    onSuccess: (ticket) => {
      void queryClient.invalidateQueries({ queryKey: paKeys.tickets });
      openTicket(ticket.id);
    },
  });
  return (
    <Card
      as="form"
      onSubmit={(event: FormEvent) => {
        event.preventDefault();
        send.mutate();
      }}
      className="max-w-2xl space-y-4 p-5"
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t('What is it about?')} htmlFor="t-category">
          <Select
            id="t-category"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            required
          >
            <option value="" disabled>
              {t('Choose…')}
            </option>
            {config.categories.map((c) => (
              <option key={c.value} value={c.value}>
                {t(c.label)}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t('How urgent is it?')} htmlFor="t-priority">
          <Select id="t-priority" value={priority} onChange={(e) => setPriority(e.target.value)}>
            {config.priorities.map((c) => (
              <option key={c.value} value={c.value}>
                {t(c.label)}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t('Subject')} htmlFor="t-subject" className="sm:col-span-2">
          <Input
            id="t-subject"
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            className="h-9 text-sm"
            required
            maxLength={120}
          />
        </Field>
        <Field
          label={t('Your message')}
          htmlFor="t-message"
          className="sm:col-span-2"
          hint={t(SENSITIVE_NOTE)}
        >
          <textarea
            id="t-message"
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            required
            maxLength={5000}
            rows={6}
            className="w-full rounded border border-[var(--border-default)] bg-[var(--background-primary)] px-3 py-2 text-sm focus-visible:outline-2 focus-visible:outline-[var(--focus-ring)]"
          />
        </Field>
      </div>
      <Attachments files={files} onChange={setFiles} />
      {send.isError && <ErrorNotice error={send.error} />}
      <Button type="submit" variant="primary" size="lg" loading={send.isPending}>
        {t('Send request')}
      </Button>
    </Card>
  );
}

function TicketView({ id, config }: { id: number; config: SupportConfig }) {
  const ticket = useTicket(id);
  const back = () => navigate(window.location.pathname);
  return (
    <>
      <button
        type="button"
        onClick={back}
        className="mb-4 inline-flex items-center gap-1.5 text-sm text-text-secondary hover:text-text-primary"
      >
        <ArrowLeft className="h-4 w-4 rtl:rotate-180" aria-hidden />
        {t('All requests')}
      </button>
      {ticket.isPending ? (
        <LoadingState label="Loading the request…" />
      ) : ticket.isError ? (
        <ErrorState
          title="Could not load this request"
          description={errorMessage(ticket.error)}
          reference={errorReference(ticket.error)}
          onRetry={() => void ticket.refetch()}
        />
      ) : (
        <TicketThread detail={ticket.data} config={config} />
      )}
    </>
  );
}

function TicketThread({ detail, config }: { detail: TicketDetail; config: SupportConfig }) {
  const { ticket, messages } = detail;
  const api = useClientAreaApi();
  const queryClient = useQueryClient();
  const [body, setBody] = useState('');
  const [files, setFiles] = useState<KycDocument[]>([]);
  const update = (data: { ticket: SupportTicket }) => {
    queryClient.setQueryData([...paKeys.tickets, ticket.id], data);
    void queryClient.invalidateQueries({ queryKey: paKeys.tickets, exact: true });
  };
  const reply = useMutation({
    mutationFn: () =>
      api.replyToTicket(
        ticket.id,
        body,
        files.map((f) => f.id),
      ),
    onSuccess: (data) => {
      update(data);
      setBody('');
      setFiles([]);
    },
  });
  const close = useMutation({ mutationFn: () => api.closeTicket(ticket.id), onSuccess: update });

  return (
    <>
      <PageHeader
        title={ticket.subject}
        description={
          <>
            <span className="font-mono">{ticket.reference}</span> ·{' '}
            {labelOf(config.categories, ticket.category)} ·{' '}
            {t('opened {date}', { date: formatDateTime(ticket.createdAt) })} ·{' '}
            <StatusText status={ticket.status} />
          </>
        }
        actions={
          ticket.status !== 'closed' ? (
            <Button
              type="button"
              size="md"
              loading={close.isPending}
              onClick={() => close.mutate()}
            >
              {t('Close request')}
            </Button>
          ) : undefined
        }
      />
      {close.isError && <ErrorNotice error={close.error} className="mb-4" />}
      <ol className="mb-6 space-y-3" aria-label={t('Messages')}>
        {messages.map((m) =>
          m.author === 'system' ? (
            <li key={m.id} className="text-center text-xs text-text-muted">
              <bdi>{t(m.body)}</bdi> · {formatDateTime(m.createdAt)}
            </li>
          ) : (
            <li
              key={m.id}
              className={cn(
                'max-w-[85%] rounded-lg border p-3',
                m.author === 'client'
                  ? 'ms-auto border-[rgba(var(--info-rgb),0.35)] bg-[rgba(var(--info-rgb),0.06)]'
                  : 'border-[var(--border-default)] bg-[var(--background-secondary)]',
              )}
            >
              <div className="mb-1 text-xs text-text-secondary">
                <span className="font-medium text-text-primary">
                  {m.author === 'client'
                    ? t('You')
                    : !m.authorName || m.authorName === 'Support team'
                      ? t('Support team')
                      : m.authorName}
                </span>{' '}
                · {formatDateTime(m.createdAt)}
              </div>
              <p className="whitespace-pre-wrap break-words text-sm" dir="auto">
                {m.body}
              </p>
              {m.attachments.length > 0 && (
                <div className="mt-2">
                  <DocumentList documents={m.attachments} />
                </div>
              )}
            </li>
          ),
        )}
      </ol>
      {ticket.status === 'closed' ? (
        <Rating ticket={ticket} onRated={update} />
      ) : (
        <Card
          as="form"
          onSubmit={(event: FormEvent) => {
            event.preventDefault();
            reply.mutate();
          }}
          className="space-y-3 p-4"
        >
          {ticket.status === 'awaiting_client' && (
            <Notice tone="info">{t('We are waiting for your reply to go on.')}</Notice>
          )}
          <Field label={t('Reply')} htmlFor="t-reply" hint={t(SENSITIVE_NOTE)}>
            <textarea
              id="t-reply"
              value={body}
              onChange={(e) => setBody(e.target.value)}
              required
              maxLength={5000}
              rows={4}
              className="w-full rounded border border-[var(--border-default)] bg-[var(--background-primary)] px-3 py-2 text-sm focus-visible:outline-2 focus-visible:outline-[var(--focus-ring)]"
            />
          </Field>
          <Attachments files={files} onChange={setFiles} />
          {reply.isError && <ErrorNotice error={reply.error} />}
          <Button type="submit" variant="primary" size="md" loading={reply.isPending}>
            {t('Send reply')}
          </Button>
        </Card>
      )}
    </>
  );
}

function Rating({
  ticket,
  onRated,
}: {
  ticket: SupportTicket;
  onRated: (data: { ticket: SupportTicket }) => void;
}) {
  const api = useClientAreaApi();
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState('');
  const rate = useMutation({
    mutationFn: () => api.rateTicket(ticket.id, rating, comment),
    onSuccess: onRated,
  });
  if (ticket.rating > 0) {
    return (
      <Card className="p-4 text-sm">
        {ticket.ratingComment
          ? t(
              'This request is closed. You rated the help {rating} out of 5: “{comment}” Thank you.',
              {
                rating: ticket.rating,
                comment: ticket.ratingComment,
              },
            )
          : t('This request is closed. You rated the help {rating} out of 5. Thank you.', {
              rating: ticket.rating,
            })}
      </Card>
    );
  }
  return (
    <Card
      as="form"
      onSubmit={(event: FormEvent) => {
        event.preventDefault();
        rate.mutate();
      }}
      className="space-y-3 p-4"
    >
      <p className="text-sm">{t('This request is closed. How did we do?')}</p>
      <div role="radiogroup" aria-label={t('Rating')} className="flex gap-1">
        {[1, 2, 3, 4, 5].map((n) => (
          <button
            key={n}
            type="button"
            role="radio"
            aria-checked={rating === n}
            aria-label={t('{n} out of 5', { n })}
            onClick={() => setRating(n)}
            className="rounded p-1 hover:bg-[var(--surface-raised)]"
          >
            <Star
              className={cn(
                'h-6 w-6',
                n <= rating ? 'fill-[var(--warning)] text-[var(--warning)]' : 'text-text-muted',
              )}
              aria-hidden
            />
          </button>
        ))}
      </div>
      <Field label={t('Anything to add? (optional)')} htmlFor="t-rating-comment">
        <Input
          id="t-rating-comment"
          value={comment}
          onChange={(e) => setComment(e.target.value)}
          className="h-9 text-sm"
          maxLength={1000}
        />
      </Field>
      {rate.isError && <ErrorNotice error={rate.error} />}
      <Button
        type="submit"
        variant="primary"
        size="md"
        disabled={rating === 0}
        loading={rate.isPending}
      >
        {t('Send rating')}
      </Button>
    </Card>
  );
}

function HelpCentre({ config, onAsk }: { config: SupportConfig; onAsk: () => void }) {
  const [topic, setTopic] = useState('');
  const [query, setQuery] = useState('');
  const shown = useMemo(() => {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    return config.faq.filter(
      (e) =>
        (!topic || e.topic === topic) &&
        words.every((w) =>
          // The English too, so a search in either language finds the answer.
          [t(e.question), t(e.answer), e.question, e.answer].join(' ').toLowerCase().includes(w),
        ),
    );
  }, [config.faq, topic, query]);
  return (
    <>
      <div className="mb-4 flex flex-wrap items-end gap-3">
        <label className="relative min-w-64 flex-1 text-sm">
          <span className="mb-1 block text-xs text-text-secondary">
            {t('Search the help centre')}
          </span>
          <Search
            className="pointer-events-none absolute bottom-2.5 start-2.5 h-4 w-4 text-text-muted"
            aria-hidden
          />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="h-9 ps-8 text-sm"
            type="search"
          />
        </label>
        <label className="text-sm">
          <span className="mb-1 block text-xs text-text-secondary">{t('Topic')}</span>
          <Select value={topic} onChange={(e) => setTopic(e.target.value)}>
            <option value="">{t('All topics')}</option>
            {config.topics.map((c) => (
              <option key={c.value} value={c.value}>
                {t(c.label)}
              </option>
            ))}
          </Select>
        </label>
      </div>
      {shown.length === 0 ? (
        <Card className="p-6 text-center text-sm text-text-secondary">
          {t('No answer matches. Try other words, or send us a request.')}
        </Card>
      ) : (
        <Card className="divide-y divide-[var(--border-default)]">
          {shown.map((e) => (
            <details key={e.id} className="group px-4 py-3">
              <summary
                className="cursor-pointer list-none text-sm font-medium marker:hidden"
                dir="auto"
              >
                {t(e.question)}
              </summary>
              <p className="mt-2 text-sm leading-relaxed text-text-secondary" dir="auto">
                {t(e.answer)}
              </p>
              {e.link && (
                <a
                  href={portalLink(e.link).href}
                  onClick={(event) => {
                    event.preventDefault();
                    const target = portalLink(e.link ?? '');
                    navigate(target.path, { search: target.search });
                  }}
                  className="mt-2 inline-block text-sm font-medium text-[var(--brand-text)] hover:underline"
                >
                  {t('Go there')}
                </a>
              )}
            </details>
          ))}
        </Card>
      )}
      <div className="mt-5 flex items-center gap-3 text-sm text-text-secondary">
        {t('Still need help?')}
        <Button type="button" size="md" onClick={onAsk}>
          {t('Send us a request')}
        </Button>
      </div>
    </>
  );
}
