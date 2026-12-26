import { useMutation, useQuery } from '@tanstack/react-query';
import { getRouteApi, Link } from '@tanstack/react-router';
import {
  ArrowDown,
  ArrowUp,
  History,
  Plus,
  Square,
  Trash2,
  ArrowUpRight,
  LoaderCircle,
} from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  advisorQueries,
  askAdvisor,
  cancelAdvisorReply,
  createAdvisorSession,
  deleteAdvisorSession,
  readAdvisorReply,
  type AdvisorSessionSummary,
  type AdvisorChart,
} from '@/api/advisor';
import { ApiError } from '@/api/errors';
import { queryClient } from '@/api/query-client';
import { usePageCommands } from '@/domain/commands';
import { useFormat } from '@/i18n/format';
import { useText } from '@/i18n/text';
import { contextMenu } from '@/platform/context-menu';
import { Page } from '@/ui/Page';
import { Drawer } from '@/ui/Drawer';
import { Skeleton } from '@/ui/Skeleton';
import { LoadFailed } from '@/ui/Section';
import { Answer } from './Answer';
import { texts } from './texts';

const route = getRouteApi('/chat');
type Pending = {
  id: string;
  question: string;
  text: string;
  chart?: AdvisorChart;
  status?: string;
  accepted?: boolean;
  error?: 'lost' | 'sendError' | 'busy' | 'createError';
};
function dayKey(date: Date) {
  return new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()))
    .toISOString()
    .slice(0, 10);
}
function Loading({ history = false }: { history?: boolean }) {
  return (
    <div className="space-y-3 p-4 motion-safe:animate-pulse">
      {Array.from({ length: history ? 6 : 3 }, (_, index) => (
        <Skeleton
          key={index}
          className={history ? 'h-8' : index % 2 ? 'h-24' : 'ms-auto h-11 w-2/3'}
        />
      ))}
    </div>
  );
}
export function AdvisorPage() {
  const text = useText(texts);
  const format = useFormat();
  const { chat } = route.useSearch();
  const navigate = route.useNavigate();
  const key = chat ?? '';
  const [drawer, setDrawer] = useState(false);
  const [target, setTarget] = useState<AdvisorSessionSummary>();
  const dialog = useRef<HTMLDialogElement>(null);
  const sessions = useQuery({ ...advisorQueries.sessions(), retryOnMount: false });
  const [drafts, setDrafts] = useState<Record<string, string | undefined>>({});
  const [runs, setRuns] = useState<Record<string, Pending | undefined>>({});
  const controllers = useRef(new Set<AbortController>());
  const create = useMutation({
    ...createAdvisorSession,
    meta: { changes: ['advisor'], showsOwnError: true },
  });
  const remove = useMutation({
    ...deleteAdvisorSession,
    meta: { changes: ['advisor'], showsOwnError: true },
  });
  const stop = useMutation(cancelAdvisorReply);
  const current = runs[key];
  const session = useQuery({
    ...advisorQueries.session(key),
    // A chat that is being deleted is not read again.
    enabled: Boolean(chat) && !(remove.variables === chat && !remove.isError),
    refetchOnMount: 'always',
  });
  const messages = session.data?.messages ?? [];
  const last = messages.at(-1);
  const saved = session.data?.replies?.at(-1);
  const pending =
    current && saved?.id === current.id && saved.state !== 'generating' ? undefined : current;
  const following = !pending && saved?.state === 'generating' ? saved.id : undefined;
  const poll = useQuery({
    ...advisorQueries.reply(key, following ?? ''),
    enabled: Boolean(following),
    staleTime: 0,
    refetchInterval: (query) => (query.state.data?.reply.state === 'generating' ? 750 : false),
  });
  const running = Boolean(following || (pending && !pending.error));
  const problem =
    pending?.error ??
    (following && poll.isError
      ? 'lost'
      : !pending &&
          last?.role === 'user' &&
          saved &&
          saved.state !== 'completed' &&
          saved.state !== 'generating'
        ? saved.error === 'authentication_failed'
          ? 'authentication'
          : saved.state
        : undefined);
  const question = pending?.question ?? last?.content ?? '';
  const draft = drafts[key] ?? (problem && problem !== 'lost' ? question : '');
  const input = useRef<HTMLTextAreaElement>(null);
  const viewport = useRef<HTMLDivElement>(null);
  const [away, setAway] = useState(false);
  const pinned = useRef(true);
  const today = new Date();
  const yesterday = new Date(today);
  yesterday.setDate(today.getDate() - 1);
  const title =
    sessions.data?.find((item) => item.id === key)?.title ??
    session.data?.meta.title ??
    text.newChat;

  useEffect(() => {
    const listeners = controllers.current;
    return () => {
      for (const controller of listeners) controller.abort();
    };
  }, []);
  useEffect(() => {
    if (following && poll.data && poll.data.state !== 'generating') {
      void queryClient.invalidateQueries({ queryKey: ['advisor', 'session', key] });
      void queryClient.invalidateQueries({ queryKey: ['advisor', 'sessions'] });
    }
  }, [following, poll.data, key]);
  useLayoutEffect(() => {
    pinned.current = true;
    if (viewport.current) viewport.current.scrollTop = viewport.current.scrollHeight;
  }, [key]);
  useLayoutEffect(() => {
    const node = viewport.current;
    if (node && pinned.current) node.scrollTop = node.scrollHeight;
    const field = input.current;
    if (
      field &&
      !running &&
      document.activeElement === document.body &&
      !window.getSelection()?.toString()
    )
      field.focus();
  }, [running, session.data, pending, problem]);
  function open(id?: string) {
    setDrawer(false);
    stop.reset();
    if (id === chat && id) void session.refetch();
    void navigate({ search: { chat: id }, replace: true });
  }
  function patch(id: string, run: Pending) {
    setRuns((old) => ({ ...old, [id]: run }));
  }
  async function check(id: string, run: Pending) {
    try {
      await readAdvisorReply(id, run.id);
      await queryClient.invalidateQueries({ queryKey: ['advisor'] });
      setRuns((old) => (old[id]?.id === run.id ? { ...old, [id]: undefined } : old));
    } catch (error) {
      patch(id, {
        ...run,
        error: error instanceof ApiError && error.status === 404 ? 'sendError' : 'lost',
      });
    }
  }
  async function send(value: string) {
    const message = value.trim();
    if (!message || running || problem === 'lost' || create.isPending) return;
    let id = key;
    let run: Pending = { question: message, id: crypto.randomUUID(), text: '' };
    pinned.current = true;
    setAway(false);
    stop.reset();
    const controller = new AbortController();
    controllers.current.add(controller);
    try {
      if (!id) {
        try {
          const result = await create.mutateAsync({ id: crypto.randomUUID() });
          id = result.session.id;
        } catch {
          patch('', { ...run, error: 'createError' });
          return;
        }
        if (controller.signal.aborted) return;
        setRuns((old) => ({ ...old, '': undefined }));
        open(id);
      }
      setDrafts((old) => {
        const next = { ...old };
        if (!draft || draft.trim() === message) next[key] = undefined;
        else if (key) next[id] = draft;
        return next;
      });
      patch(id, run);
      try {
        for await (const event of askAdvisor({
          message,
          sessionId: id,
          submissionId: run.id,
          signal: controller.signal,
        })) {
          switch (event.type) {
            case 'accepted':
              run = { ...run, accepted: true };
              void queryClient.invalidateQueries({ queryKey: ['advisor', 'sessions'] });
              break;
            case 'text_delta':
              run = { ...run, text: run.text + event.text, status: undefined };
              break;
            case 'status':
              run = { ...run, status: event.text };
              break;
            case 'chart':
              run = { ...run, chart: event.chart };
              break;
            case 'result':
              run = { ...run, text: event.text, status: undefined };
              break;
          }
          patch(id, run);
        }
      } catch (error) {
        if (controller.signal.aborted) return;
        if (error instanceof ApiError && error.status === 409) {
          patch(id, { ...run, error: 'busy' });
          return;
        }
      }
      if (!controller.signal.aborted) await check(id, run);
    } finally {
      controllers.current.delete(controller);
    }
  }
  function askRemove(item: AdvisorSessionSummary) {
    remove.reset();
    setTarget(item);
    dialog.current?.showModal();
  }
  usePageCommands([{ id: 'new-chat', label: text.newChat, icon: Plus, run: () => open() }]);
  const history = (
    <div id="advisor-history" className="h-full overflow-y-auto px-4 pb-5" data-history="">
      <button
        className="flex h-9 w-full items-center gap-2 rounded-control px-3 font-medium hover:bg-hover"
        disabled={create.isPending}
        onClick={() => open()}
      >
        <Plus size={16} />
        {text.newChat}
      </button>
      {sessions.isPending ? (
        <Loading history />
      ) : sessions.isError ? (
        <LoadFailed onRetry={() => void sessions.refetch()} />
      ) : (
        sessions.data.map((item, index) => {
          const day = dayKey(new Date(item.updatedAt));
          const previous = sessions.data[index - 1];
          return (
            <div key={item.id}>
              {(!previous || dayKey(new Date(previous.updatedAt)) !== day) && (
                <h2 className="px-3 pt-5 pb-1 text-[12px] font-medium text-muted">
                  {day === dayKey(today)
                    ? text.today
                    : day === dayKey(yesterday)
                      ? text.yesterday
                      : format.date(day, { year: true })}
                </h2>
              )}
              <div
                data-chat-row=""
                onContextMenu={contextMenu(() => [
                  { label: text.remove, run: () => askRemove(item) },
                ])}
                className="group flex items-center rounded-control hover:bg-hover has-aria-current:bg-selected"
              >
                <button
                  data-chat-title=""
                  disabled={create.isPending}
                  aria-current={item.id === key || undefined}
                  className="h-9 min-w-0 grow truncate ps-3 text-start"
                  title={item.title}
                  onClick={() => open(item.id)}
                >
                  <bdi className="block truncate rtl:text-right">{item.title}</bdi>
                </button>
                <button
                  aria-label={`${text.remove} ${item.title}`}
                  className="p-2 text-muted group-focus-within:opacity-100 group-hover:opacity-100 pointer-fine:opacity-0"
                  onClick={() => askRemove(item)}
                >
                  <Trash2 size={14} />
                </button>
              </div>
            </div>
          );
        })
      )}
    </div>
  );
  const showQuestion =
    pending && !pending.error && !(last?.role === 'user' && last.content === pending.question);
  const replyId = pending?.id ?? following;
  return (
    <Page
      wide
      title={text.title}
      heading={
        <div className="flex min-w-0 items-center gap-3">
          <button
            className="min-[1000px]:hidden"
            aria-label={text.history}
            aria-expanded={drawer}
            aria-controls="advisor-history"
            onClick={() => setDrawer(true)}
          >
            <History size={18} />
          </button>
          <span className="truncate text-title" title={title}>
            <bdi>{title}</bdi>
          </span>
        </div>
      }
    >
      <div className="flex h-full text-[14px]" data-advisor="">
        <aside className="hidden w-[232px] shrink-0 min-[1000px]:block">{history}</aside>
        <Drawer title={text.history} open={drawer} onOpenChange={setDrawer} width="sm">
          {drawer && history}
        </Drawer>
        <div className="relative flex min-w-0 grow flex-col px-6 pb-6">
          {chat && session.isError ? (
            <div data-open-error="">
              <LoadFailed onRetry={() => void session.refetch()} />
            </div>
          ) : chat && session.isPending && !pending ? (
            <Loading />
          ) : (
            <>
              <div
                ref={viewport}
                className="min-h-0 grow overflow-y-auto overscroll-contain"
                onScroll={(event) => {
                  const node = event.currentTarget;
                  pinned.current = node.scrollHeight - node.scrollTop - node.clientHeight < 24;
                  setAway(!pinned.current);
                }}
              >
                <div className="mx-auto flex min-h-full max-w-[680px] flex-col gap-6 py-6">
                  {!messages.length && !showQuestion && (
                    <div className="m-auto">
                      <h2 className="mb-5 text-[28px] leading-[34px] font-[620]">{text.welcome}</h2>
                      {[
                        text.categories,
                        text.food,
                        text.save,
                        text.subscriptions,
                        text.categorize,
                      ].map((item) => (
                        <button
                          key={item}
                          data-suggestion=""
                          disabled={running || problem === 'lost' || create.isPending}
                          className="-mx-3 flex min-h-11 w-full items-center gap-3 rounded-control px-3 text-start hover:bg-hover"
                          onClick={() => void send(item)}
                        >
                          <ArrowUpRight size={16} className="text-muted rtl:-rotate-90" />
                          {item}
                        </button>
                      ))}
                    </div>
                  )}
                  {messages.map((message, index) =>
                    message.role === 'user' ? (
                      <Question key={message.id ?? index} value={message.content} />
                    ) : (
                      <Answer
                        key={message.id ?? index}
                        text={message.content}
                        chart={message.chart}
                      />
                    ),
                  )}
                  {showQuestion && <Question value={pending.question} />}
                  {pending && !pending.error && (pending.text || pending.chart) && (
                    <Answer text={pending.text} chart={pending.chart} />
                  )}
                  {(running || create.isPending) &&
                    !problem &&
                    (!pending?.text || pending.status) && (
                      <div
                        data-activity=""
                        role="status"
                        className="flex items-center gap-2 text-muted"
                      >
                        <LoaderCircle className="motion-safe:animate-spin" size={16} />
                        {pending?.status
                          ? (text.status(pending.status) ?? text.working)
                          : text.thinking}
                      </div>
                    )}
                </div>
              </div>
              <div
                data-composer={
                  problem === 'lost'
                    ? 'unresolved'
                    : problem
                      ? 'failed'
                      : running
                        ? 'answering'
                        : 'ready'
                }
                className="relative mx-auto w-full max-w-[680px]"
              >
                {away && (
                  <button
                    className="absolute start-1/2 bottom-full mb-3 rounded-full bg-raised p-2 shadow-object"
                    aria-label={text.jump}
                    onClick={() => {
                      const node = viewport.current;
                      if (node) node.scrollTop = node.scrollHeight;
                    }}
                  >
                    <ArrowDown size={18} />
                  </button>
                )}
                {stop.isError && <div role="alert">{text.stopError}</div>}
                {problem && (
                  <div role="alert" className="mb-3 flex flex-wrap items-center gap-3 text-muted">
                    {text[problem]}
                    {problem === 'authentication' && (
                      <Link className="underline" to="/settings">
                        {text.settings}
                      </Link>
                    )}
                    {problem === 'lost' ? (
                      <button
                        onClick={() => (pending ? void check(key, pending) : void poll.refetch())}
                      >
                        {text.check}
                      </button>
                    ) : (
                      <button className="font-medium text-ink" onClick={() => void send(question)}>
                        {text.retry}
                      </button>
                    )}
                  </div>
                )}
                <div className="flex min-h-11 items-end gap-2 rounded-object bg-raised px-1.5 shadow-object">
                  <textarea
                    ref={input}
                    rows={1}
                    maxLength={10000}
                    dir="auto"
                    aria-label={text.placeholder}
                    placeholder={text.placeholder}
                    className="max-h-40 min-h-11 min-w-0 grow resize-none bg-transparent px-3 py-3 leading-5 outline-none [field-sizing:content]"
                    value={draft}
                    disabled={create.isPending}
                    onChange={(event) => {
                      const value = event.target.value;
                      setDrafts((old) => ({ ...old, [key]: value }));
                    }}
                    onKeyDown={(event) => {
                      if (
                        event.key === 'Enter' &&
                        !event.shiftKey &&
                        !event.nativeEvent.isComposing
                      ) {
                        event.preventDefault();
                        void send(draft);
                      }
                    }}
                  />
                  <button
                    aria-label={running ? text.stop : text.send}
                    className="my-1.5 grid size-8 place-items-center rounded-full bg-ink text-on-ink disabled:opacity-40"
                    disabled={
                      running
                        ? stop.isPending || Boolean(pending && !pending.accepted)
                        : !draft.trim() || problem === 'lost' || create.isPending
                    }
                    onClick={() => {
                      if (running && replyId) stop.mutate({ sessionId: key, replyId });
                      else void send(draft);
                    }}
                  >
                    {running ? <Square size={13} fill="currentColor" /> : <ArrowUp size={18} />}
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
      <dialog
        ref={dialog}
        role="alertdialog"
        aria-label={text.confirm}
        className="m-auto w-80 rounded-object bg-raised p-6 text-ink shadow-popup backdrop:bg-ink/30"
        onCancel={(event) => {
          if (remove.isPending) event.preventDefault();
        }}
      >
        <h2 className="text-title">{text.confirm}</h2>
        <p className="my-3 wrap-anywhere">
          <bdi>{target?.title}</bdi>
        </p>
        {remove.isError && (
          <p role="alert" className="mb-3 text-critical">
            {text.deleteError}
          </p>
        )}
        <div className="flex justify-end gap-4">
          <button disabled={remove.isPending} onClick={() => dialog.current?.close()}>
            {text.cancel}
          </button>
          <button
            className="text-critical"
            disabled={remove.isPending}
            onClick={() => {
              if (target)
                remove.mutate(target.id, {
                  onSuccess: () => {
                    dialog.current?.close();
                    setDrafts((old) => {
                      const next = { ...old };
                      next[target.id] = undefined;
                      return next;
                    });
                    if (target.id === key) open();
                  },
                });
            }}
          >
            {text.remove}
          </button>
        </div>
      </dialog>
    </Page>
  );
}
function Question({ value }: { value: string }) {
  return (
    <div
      data-message="user"
      className="max-w-[84%] self-end rounded-tile bg-fill px-4 py-3 whitespace-pre-wrap wrap-anywhere select-text"
      dir="auto"
    >
      {value}
    </div>
  );
}
