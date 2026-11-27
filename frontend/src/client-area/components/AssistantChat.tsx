import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Bot, RotateCcw, Send, UserRound } from 'lucide-react';
import { cn } from '@/components/ui/cn';
import { Button } from '@/components/ui/primitives';
import type { AssistantMessage, AssistantState, SupportConfig } from '../api';
import { formatDateTime, paKeys, useAssistant, useClientAreaApi } from '../hooks';
import { ROUTES, navigate, useLinkClick, type RouteName } from '../router';
import { Card, ErrorNotice, ErrorState, LoadingState, Notice, Select } from './ui';
import { errorMessage, errorReference } from './format';
import { assistantParts } from './assistant-text';
import { t } from '../i18n';

const SUGGESTIONS = [
  'What is my wallet balance?',
  'Where is my last withdrawal?',
  'What do I still need for verification?',
];

/** The chat with the support assistant, and the way to a person. */
export function AssistantChat({
  config,
  onNewRequest,
}: {
  config: SupportConfig;
  onNewRequest: () => void;
}) {
  const api = useClientAreaApi();
  const queryClient = useQueryClient();
  const state = useAssistant(config.assistant);
  const [draft, setDraft] = useState('');
  const [asking, setAsking] = useState<string | null>(null);
  const [handingOff, setHandingOff] = useState(false);
  const end = useRef<HTMLDivElement>(null);

  const setConversation = (conversation: AssistantState['conversation']) =>
    queryClient.setQueryData<AssistantState>(paKeys.assistant, (old) =>
      old ? { ...old, conversation } : old,
    );

  const ask = useMutation({
    mutationFn: (message: string) => api.askAssistant(message),
    onMutate: (message) => {
      setAsking(message);
      setDraft('');
    },
    onSuccess: (data) => setConversation(data.conversation),
    // The question goes back in the box, to send again.
    onError: (_error, message) => setDraft(message),
    onSettled: () => setAsking(null),
  });
  const restart = useMutation({
    mutationFn: () => api.newAssistantConversation(),
    onSuccess: () => {
      setConversation(null);
      setHandingOff(false);
      ask.reset();
    },
  });

  const messages = state.data?.conversation?.messages ?? [];
  const count = messages.length;
  useEffect(() => {
    end.current?.scrollIntoView({ block: 'nearest' });
  }, [count, asking]);

  if (!config.assistant) {
    return (
      <Card className="p-6 text-center">
        <p className="text-sm text-text-secondary">
          {t(
            'The assistant is not set up on this server yet. Search the help centre, or send us a request and the team will answer.',
          )}
        </p>
        <Button type="button" variant="primary" size="md" className="mt-3" onClick={onNewRequest}>
          {t('New request')}
        </Button>
      </Card>
    );
  }
  if (state.isPending) return <LoadingState label="Loading the assistant…" />;
  if (state.isError) {
    return (
      <ErrorState
        title="Could not load the assistant"
        description={errorMessage(state.error)}
        reference={errorReference(state.error)}
        onRetry={() => void state.refetch()}
      />
    );
  }

  const { conversation, limits } = state.data;
  const turnsLeft = conversation?.turnsLeft ?? limits.turns;
  const send = (text: string) => {
    const message = text.trim();
    if (message && !ask.isPending && turnsLeft > 0) ask.mutate(message);
  };
  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    send(draft);
  };
  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      send(draft);
    }
  };

  return (
    <Card className="flex flex-col">
      <div className="flex items-center justify-between gap-3 border-b border-[var(--border-default)] px-4 py-3">
        <div className="flex items-center gap-2">
          <Bot className="h-4 w-4 text-[var(--brand-text)]" aria-hidden />
          <span className="text-sm font-semibold">{t('XFIV assistant')}</span>
        </div>
        {conversation && (
          <Button
            type="button"
            size="sm"
            variant="ghost"
            loading={restart.isPending}
            disabled={ask.isPending}
            onClick={() => restart.mutate()}
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden />
            {t('New conversation')}
          </Button>
        )}
      </div>

      <div
        role="log"
        aria-live="polite"
        aria-label={t('Conversation with the assistant')}
        className="max-h-[32rem] min-h-56 space-y-3 overflow-y-auto px-4 py-4"
      >
        {messages.length === 0 && !asking && (
          <div className="text-sm text-text-secondary">
            <p>
              {t(
                'Ask about your balances, payments, accounts or verification. The assistant looks at your account to answer and tells you where to go for anything you want to do.',
              )}
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              {SUGGESTIONS.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => send(t(s))}
                  className="rounded-full border border-[var(--border-default)] px-3 py-1 text-xs text-text-primary hover:bg-[var(--surface-raised)]"
                >
                  {t(s)}
                </button>
              ))}
            </div>
          </div>
        )}
        {messages.map((m) => (
          <Bubble key={m.id} message={m} />
        ))}
        {asking && (
          <>
            <Bubble message={{ id: 0, role: 'user', body: asking, createdAt: '' }} />
            <p className="flex items-center gap-2 text-sm text-text-muted" role="status">
              <Bot className="h-4 w-4 animate-pulse" aria-hidden />
              {t('Looking into it…')}
            </p>
          </>
        )}
        <div ref={end} />
      </div>

      <div className="border-t border-[var(--border-default)] px-4 py-3">
        {ask.isError && <ErrorNotice error={ask.error} className="mb-3" />}
        {restart.isError && <ErrorNotice error={restart.error} className="mb-3" />}
        {turnsLeft === 0 ? (
          <Notice tone="info" className="mb-3">
            {t('This conversation is full. Start a new one, or talk to a person.')}
          </Notice>
        ) : (
          turnsLeft <= 5 && (
            <p className="mb-2 text-xs text-text-muted">
              {turnsLeft === 1
                ? t('{n} question left in this conversation.', { n: turnsLeft })
                : t('{n} questions left in this conversation.', { n: turnsLeft })}
            </p>
          )
        )}
        <form onSubmit={onSubmit} className="flex items-end gap-2">
          <label htmlFor="assistant-message" className="sr-only">
            {t('Your question')}
          </label>
          <textarea
            id="assistant-message"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={onKeyDown}
            maxLength={limits.messageLength}
            rows={2}
            disabled={turnsLeft === 0}
            placeholder={t('Ask a question')}
            className="min-h-10 w-full flex-1 resize-y rounded border border-[var(--border-default)] bg-[var(--background-primary)] px-3 py-2 text-sm focus-visible:outline-2 focus-visible:outline-[var(--focus-ring)]"
          />
          <Button
            type="submit"
            variant="primary"
            size="md"
            loading={ask.isPending}
            disabled={!draft.trim() || turnsLeft === 0}
            aria-label={t('Send')}
          >
            <Send className="h-4 w-4 rtl:-scale-x-100" aria-hidden />
          </Button>
        </form>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <p className="max-w-prose text-xs text-text-muted">
            {t(
              'The assistant can read your account but cannot change anything, and it can be wrong. Never send passwords, codes or full card numbers.',
            )}
          </p>
          {conversation && messages.length > 0 ? (
            <Button
              type="button"
              size="sm"
              disabled={ask.isPending}
              onClick={() => setHandingOff((v) => !v)}
              aria-expanded={handingOff}
            >
              <UserRound className="h-3.5 w-3.5" aria-hidden />
              {t('Talk to a person')}
            </Button>
          ) : (
            <Button type="button" size="sm" onClick={onNewRequest}>
              <UserRound className="h-3.5 w-3.5" aria-hidden />
              {t('Talk to a person')}
            </Button>
          )}
        </div>
        {handingOff && conversation && (
          <HandOff config={config} onCancel={() => setHandingOff(false)} />
        )}
      </div>
    </Card>
  );
}

function Bubble({ message }: { message: AssistantMessage }) {
  const mine = message.role === 'user';
  return (
    <div className={cn('flex', mine ? 'justify-end' : 'justify-start')}>
      <div
        className={cn(
          'max-w-[85%] rounded-lg px-3 py-2 text-sm',
          mine
            ? 'bg-[var(--brand-primary)] text-white'
            : 'border border-[var(--border-default)] bg-[var(--surface-raised)]',
        )}
      >
        <span className="sr-only">{mine ? t('You:') : t('Assistant:')}</span>
        <p className="whitespace-pre-line break-words" dir="auto">
          {mine
            ? message.body
            : assistantParts(message.body).map((part, i) =>
                part.page ? (
                  <PageLink key={i} page={part.page} text={part.text} />
                ) : (
                  <span key={i}>{part.text}</span>
                ),
              )}
        </p>
        {message.createdAt && (
          <span className={cn('mt-1 block text-2xs', mine ? 'text-white/75' : 'text-text-muted')}>
            {formatDateTime(message.createdAt)}
          </span>
        )}
      </div>
    </div>
  );
}

function PageLink({ page, text }: { page: RouteName; text: string }) {
  const onClick = useLinkClick(ROUTES[page]);
  return (
    <a
      href={ROUTES[page]}
      onClick={onClick}
      className="font-medium text-[var(--brand-text)] underline"
    >
      {text}
    </a>
  );
}

/** Sends the conversation to the team as a support request. */
function HandOff({ config, onCancel }: { config: SupportConfig; onCancel: () => void }) {
  const api = useClientAreaApi();
  const queryClient = useQueryClient();
  const [category, setCategory] = useState('');
  const [note, setNote] = useState('');
  const handOff = useMutation({
    mutationFn: () => api.handOffAssistant(category, note.trim()),
    onSuccess: (ticket) => {
      void queryClient.invalidateQueries({ queryKey: paKeys.tickets });
      queryClient.setQueryData<AssistantState>(paKeys.assistant, (old) =>
        old ? { ...old, conversation: null } : old,
      );
      navigate(window.location.pathname, { search: `?ticket=${ticket.id}` });
    },
  });
  return (
    <form
      className="mt-3 rounded border border-[var(--border-default)] p-3"
      onSubmit={(event) => {
        event.preventDefault();
        handOff.mutate();
      }}
    >
      <p className="mb-3 text-sm">
        {t('We will open a request with this conversation, and the team will reply there.')}
      </p>
      <div className="flex flex-wrap items-end gap-3">
        <label className="text-sm">
          <span className="mb-1 block text-xs text-text-secondary">{t('What is it about?')}</span>
          <Select value={category} onChange={(e) => setCategory(e.target.value)} required>
            <option value="" disabled>
              {t('Choose')}
            </option>
            {config.categories.map((c) => (
              <option key={c.value} value={c.value}>
                {t(c.label)}
              </option>
            ))}
          </Select>
        </label>
        <label className="min-w-56 flex-1 text-sm">
          <span className="mb-1 block text-xs text-text-secondary">
            {t('Anything to add? (optional)')}
          </span>
          <input
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={1000}
            className="h-9 w-full rounded border border-[var(--border-default)] bg-[var(--background-primary)] px-3 text-sm focus-visible:outline-2 focus-visible:outline-[var(--focus-ring)]"
          />
        </label>
      </div>
      {handOff.isError && <ErrorNotice error={handOff.error} className="mt-3" />}
      <div className="mt-3 flex gap-2">
        <Button
          type="submit"
          variant="primary"
          size="md"
          loading={handOff.isPending}
          disabled={!category}
        >
          {t('Send to the team')}
        </Button>
        <Button type="button" size="md" onClick={onCancel}>
          {t('Cancel')}
        </Button>
      </div>
    </form>
  );
}
