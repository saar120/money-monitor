import { DraftLeaveGuard } from '@/ui/LeaveGuard';
import {
  LOW_CONFIDENCE_REASON,
  NO_CATEGORY_REASON,
  type ReviewUndo,
} from '@shared/transaction-review';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { getRouteApi, Link } from '@tanstack/react-router';
import { Check, Shapes, SkipForward, Sparkles, Tag, Undo2, User } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { accountQueries } from '@/api/accounts';
import { categoryQueries } from '@/api/categories';
import { useCommand } from '@/api/command';
import { ApiError, outcomeUnknown } from '@/api/errors';
import {
  transactionQueries,
  decideReview,
  undoReview,
  replaceTransactions,
  type Transaction,
} from '@/api/transactions';
import { useCategoryOptions } from '@/domain/categories';
import { usePageCommands, type Command } from '@/domain/commands';
import { categoryColor } from '@/domain/colors';
import { CategoryMark } from '@/domain/CategoryMark';
import { MerchantMark } from '@/domain/MerchantMark';
import { useOwnerOptions } from '@/domain/owners';
import { useFormat } from '@/i18n/format';
import { useText } from '@/i18n/text';
import { cn } from '@/lib/cn';
import { merchantName } from '@/lib/merchant';
import { outEasing, prefersReducedMotion } from '@/lib/motion';
import { shortcutLabel } from '@/platform/shortcuts';
import { Amount } from '@/ui/Amount';
import { Kbd } from '@/ui/Button';
import { Drawer } from '@/ui/Drawer';
import { MarkFan } from '@/ui/Mark';
import { Name } from '@/ui/Name';
import { Page } from '@/ui/Page';
import { LoadFailed, Section } from '@/ui/Section';
import { Select } from '@/ui/Select';
import { Skeleton } from '@/ui/Skeleton';
import { Strip } from '@/ui/Strip';
import { remaining, successor, initial, categorize, decision, type Draft } from './model';
import { texts } from './texts';

const route = getRouteApi('/insights/');
type Receipt = { id: number; undo: ReviewUndo };
type Trouble = { message: string; retry?: () => void; conflict?: number };
const button =
  'rounded-control bg-fill px-4 py-2 font-medium hover:bg-hover focus-ring disabled:opacity-50';
function slide() {
  return `translateX(${document.documentElement.dir === 'rtl' ? -28 : 28}px) rotate(-2deg)`;
}
function leave(card: HTMLElement | null) {
  if (!card || prefersReducedMotion()) return;
  const copy = card.cloneNode(true);
  if (!(copy instanceof HTMLElement)) return;
  copy.inert = true;
  copy.removeAttribute('data-review-card');
  copy.setAttribute('aria-hidden', 'true');
  copy.classList.add('absolute', 'inset-x-0', 'top-0', 'z-10');
  card.parentElement?.append(copy);
  const animation = copy.animate([{ opacity: 1 }, { opacity: 0, transform: slide() }], {
    duration: 180,
    easing: outEasing,
  });
  animation.onfinish = () => copy.remove();
}
export function ReviewPage() {
  const text = useText(texts);
  const format = useFormat();
  const search = route.useSearch();
  const [link] = useState(search.transactionId);
  const list = useInfiniteQuery(
    transactionQueries.list({ needsReview: true, sortBy: 'date', sortOrder: 'desc' }),
  );
  const linked = useQuery({
    ...transactionQueries.detail(link ?? 0),
    enabled: Boolean(link),
    refetchOnMount: 'always',
  });
  const categories = useQuery(categoryQueries.all());
  const accounts = useQuery(accountQueries.all());
  const save = useCommand(decideReview);
  const undo = useCommand(undoReview);
  const [selected, select] = useState<number | null>();
  const [drawer, setDrawer] = useState(false);
  const [closed, close] = useState(false);
  const [skipped, setSkipped] = useState(new Set<number>());
  const [history, setHistory] = useState<Transaction[]>([]);
  const [receipt, setReceipt] = useState<Receipt>();
  const [problem, setProblem] = useState<Trouble>();
  const [drafts, setDrafts] = useState<Record<number, Draft>>({});
  const [restored, setRestored] = useState<Transaction>();
  const [notice, setNotice] = useState('');
  const [loading, setLoading] = useState(false);
  const blockUntil = useRef(0);
  const running = useRef(false);
  const card = useRef<HTMLDivElement>(null);
  const animation = useRef<'next' | 'undo' | null>(null);
  const rows =
    list.data?.pages.flatMap((page) => page.transactions).filter((row) => row.needsReview) ?? [];
  for (const extra of [linked.data, restored]) {
    if (
      extra?.needsReview &&
      !rows.some((row) => row.id === extra.id) &&
      !history.some((row) => row.id === extra.id)
    )
      rows.push(extra);
  }
  const queue = remaining(rows, skipped);
  const later = rows.filter((row) => skipped.has(row.id));
  const current =
    queue.find((row) => row.id === (selected === undefined ? link : selected)) ?? queue[0];
  const index = current ? queue.indexOf(current) : 0;
  const waiting = list.hasNextPage ? (list.data?.pages[0]?.pagination.total ?? 0) : rows.length;
  const busy = save.isPending || undo.isPending || loading;
  const locked = busy || Boolean(problem?.retry);
  const pending = list.isPending || Boolean(link && linked.isPending);
  const draft = current ? (drafts[current.id] ?? initial(current)) : undefined;
  const records = categories.data ?? [];
  const byName = new Map(records.map((item) => [item.name, item]));
  const account = accounts.data?.find((item) => item.id === current?.accountId);
  const digits = account?.accountNumber?.replace(/\D/g, '').slice(-4);
  const suggestions = (current?.categorySuggestions ?? [])
    .flatMap((name) => byName.get(name) ?? [])
    .slice(0, 3);
  const missing = accounts.isError || categories.isError;
  const ready =
    !locked && !missing && accounts.isSuccess && categories.isSuccess && !problem?.conflict;
  const { hasNextPage, isFetching, isError, fetchNextPage } = list;
  useEffect(() => {
    if (queue.length < 5 && hasNextPage && !isFetching && !isError && !locked) void fetchNextPage();
  }, [queue.length, hasNextPage, isFetching, isError, fetchNextPage, locked]);
  useEffect(() => {
    if (linked.isError) setNotice(text.missing);
  }, [linked.isError, text.missing]);
  useEffect(() => {
    if (!animation.current) return;
    const back = animation.current === 'undo';
    animation.current = null;
    if (!prefersReducedMotion())
      card.current?.animate(
        [
          { transform: back ? slide() : 'scale(.97)', opacity: back ? 0 : 0.7 },
          { transform: 'none', opacity: 1 },
        ],
        { duration: back ? 200 : 180, easing: outEasing },
      );
  }, [current?.id, history.length]);
  function reason(row: Transaction) {
    const value = row.reviewReason || row.ownerReviewReason;
    return value === LOW_CONFIDENCE_REASON
      ? text.check
      : value === NO_CATEGORY_REASON
        ? text.choose
        : value || text.reason;
  }
  function open(id?: number) {
    select(id ?? null);
    close(false);
    setDrawer(false);
    setProblem(undefined);
    setNotice('');
  }
  function change(next: Draft) {
    setDrafts((old) => ({ ...old, [next.row.id]: next }));
  }
  function clear(id: number) {
    setDrafts((old) => {
      const { [id]: removed, ...copy } = old;
      if (!removed) return old;
      return copy;
    });
  }
  function skip() {
    if (!current || locked) return;
    setSkipped(new Set([...skipped, current.id]));
    open(successor(queue, current.id));
    setNotice(`${text.skipped} ${later.length + 1}`);
  }
  function bring() {
    setSkipped(new Set());
    open(later[0]?.id);
  }
  function fail(error: unknown, row: Transaction | number, retry: () => void, back: boolean) {
    running.current = false;
    const id = typeof row === 'number' ? row : row.id;
    if (outcomeUnknown(error)) {
      // It may have been saved and left the list. The card stays until Retry has told us.
      if (typeof row !== 'number') setRestored(row);
      setProblem({ message: text.unknown, retry });
    } else if (error instanceof ApiError && error.status === 409) {
      if (back) setReceipt(undefined);
      setProblem({ message: back ? text.changed : text.conflict, conflict: id });
    } else setProblem({ message: text.failed });
  }
  function submit(next: Draft, keyboard: boolean) {
    const payload = decision(next);
    if (!payload || running.current) return;
    running.current = true;
    change(next);
    save.mutate(payload, {
      onError: (error) => fail(error, next.row, () => submit(next, keyboard), false),
      onSuccess: (result) => {
        running.current = false;
        blockUntil.current = performance.now() + 180;
        if (!keyboard) {
          leave(card.current);
          animation.current = 'next';
        }
        replaceTransactions([result.transaction]);
        setRestored(undefined);
        setHistory((old) => [result.transaction, ...old]);
        setReceipt({ id: next.row.id, undo: result.undo });
        clear(next.row.id);
        open(successor(queue, next.row.id));
      },
    });
  }
  function reverse(last: Receipt, keyboard: boolean) {
    if (running.current) return;
    running.current = true;
    undo.mutate(
      { id: last.id, expectedVersion: last.undo.afterVersion, ...last.undo },
      {
        onError: (error) => fail(error, last.id, () => reverse(last, keyboard), true),
        onSuccess: ({ transaction }) => {
          running.current = false;
          blockUntil.current = performance.now() + 180;
          if (!keyboard) animation.current = 'undo';
          replaceTransactions([transaction]);
          setHistory((old) => old.slice(1));
          setRestored(transaction);
          setReceipt(undefined);
          open(transaction.id);
          setNotice(text.undone);
        },
      },
    );
  }
  async function reload(id: number) {
    setLoading(true);
    const result = await list.refetch();
    const detail = link === id ? await linked.refetch() : undefined;
    setLoading(false);
    if (result.isError || detail?.isError) return;
    clear(id);
    if (restored?.id === id) setRestored(undefined);
    setProblem(undefined);
  }
  function press(selector: string) {
    card.current?.querySelector<HTMLButtonElement>(selector)?.click();
  }
  // The category and owner lists are the card's first two.
  function openPicker(position: number) {
    card.current?.querySelectorAll<HTMLElement>('[role="combobox"]')[position]?.click();
  }
  const commands: Command[] = [];
  if (current && !closed) {
    for (const [position, name] of suggestions.entries())
      commands.push({
        id: `suggestion-${position}`,
        label: byName.get(name.name)?.label ?? name.name,
        keys: String(position + 1),
        icon: Tag,
        run: () => press(`[data-choice="${position + 1}"]`),
      });
    commands.push(
      {
        id: 'confirm',
        label: text.confirm,
        keys: '↵',
        icon: Check,
        run: () => press('[data-confirm]'),
      },
      { id: 'skip', label: text.skip, keys: 'S', icon: SkipForward, run: skip },
      { id: 'category', label: text.category, keys: 'C', icon: Shapes, run: () => openPicker(0) },
      { id: 'owner', label: text.owner, keys: 'O', icon: User, run: () => openPicker(1) },
    );
  }
  if (receipt)
    commands.push({
      id: 'undo',
      label: text.undo,
      keys: shortcutLabel('z'),
      icon: Undo2,
      run: () => reverse(receipt, true),
    });
  usePageCommands(commands);
  useEffect(() => {
    function key(event: KeyboardEvent) {
      if (
        event.defaultPrevented ||
        drawer ||
        document.querySelector('[role="dialog"],[role="menu"],[role="listbox"]')
      )
        return;
      const target = event.target;
      if (
        target instanceof HTMLElement &&
        target.closest('input,select,textarea,[contenteditable=true],[role=combobox]')
      )
        return;
      const key = event.key.toLowerCase();
      const back = (event.metaKey || event.ctrlKey) && key === 'z' && !event.shiftKey;
      if (event.altKey || (!back && (event.metaKey || event.ctrlKey))) {
        if (
          key === 'enter' &&
          target instanceof HTMLElement &&
          target.closest('[data-review-card] button')
        )
          event.preventDefault();
        return;
      }
      if (key === 'enter' && target instanceof HTMLElement && target.closest('button,a')) {
        if (event.repeat || busy || performance.now() < blockUntil.current) event.preventDefault();
        return;
      }
      if (locked || event.repeat || performance.now() < blockUntil.current) return;
      if (back && receipt) {
        event.preventDefault();
        reverse(receipt, true);
        return;
      }
      if (!current || closed) return;
      const picker = event.code === 'KeyC' ? 0 : event.code === 'KeyO' ? 1 : null;
      if (picker !== null) {
        event.preventDefault();
        openPicker(picker);
        return;
      }
      if (key === 'escape' && window.matchMedia('(min-width:1120px)').matches) {
        close(true);
        document.querySelector<HTMLElement>('[data-review-row][aria-current=true]')?.focus();
        return;
      }
      if (key === 'arrowdown' || key === 'arrowup') {
        event.preventDefault();
        const next = queue[index + (key === 'arrowdown' ? 1 : -1)];
        if (next) open(next.id);
      } else if (key === 's') skip();
      else if (key === 'enter' || /^[123]$/.test(key)) {
        event.preventDefault();
        card.current
          ?.querySelector<HTMLButtonElement>(
            key === 'enter' ? '[data-confirm]' : `[data-choice="${key}"]`,
          )
          ?.click();
      }
    }
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  });
  const error = problem && (
    <Strip
      role="alert"
      tone="critical"
      action={
        problem.retry ? (
          <button disabled={busy} onClick={problem.retry}>
            {text.retry}
          </button>
        ) : problem.conflict ? (
          <button disabled={busy} onClick={() => void reload(problem.conflict ?? 0)}>
            {text.reload}
          </button>
        ) : undefined
      }
    >
      {problem.message}
    </Strip>
  );
  const restore = (
    <button className={button} disabled={locked} onClick={bring}>
      {text.bring}
    </button>
  );
  function rowButton(row: Transaction, dim = false) {
    return (
      <button
        key={row.id}
        data-review-row={dim ? undefined : row.id}
        disabled={dim || locked}
        aria-current={row.id === current?.id}
        title={`${row.description} · ${format.date(row.reportingDate, { year: row.reportingDate.slice(0, 4) !== String(new Date().getFullYear()) })}`}
        className="flex h-[52px] w-full items-center gap-3 rounded-card px-3 text-start row-hover focus-ring aria-[current=true]:bg-selected disabled:opacity-50"
        onClick={(event) => {
          event.currentTarget.blur();
          open(row.id);
        }}
      >
        <MerchantMark
          size={30}
          description={row.description}
          category={row.category}
          categoryColor={byName.get(row.category ?? '')?.color}
        />
        <span className="min-w-0 grow">
          <Name className="font-semibold">{merchantName(row.description)}</Name>
          <span className="block truncate text-small text-muted">{reason(row)}</span>
        </span>
        <span data-amount="">
          <Amount
            value={row.chargedAmount}
            currency={row.chargedCurrency}
            sign="always"
            tone={row.chargedAmount > 0 ? 'positive' : 'default'}
          />
        </span>
      </button>
    );
  }
  const rail = (
    <div
      className="max-h-[calc(100vh-100px)] overflow-y-auto"
      onScroll={({ currentTarget: el }) => {
        if (
          el.scrollHeight - el.scrollTop - el.clientHeight < 180 &&
          hasNextPage &&
          !isFetching &&
          !locked
        )
          void fetchNextPage();
      }}
    >
      {queue.map((row) => rowButton(row))}
      {later.length > 0 && (
        <>
          <div className="flex items-center justify-between p-3 text-muted">
            {text.skipped} {later.length}
            {current && restore}
          </div>
          {later.map((row) => rowButton(row, true))}
        </>
      )}
    </div>
  );
  const accent = categoryColor(current?.category ?? '', byName.get(current?.category ?? '')?.color);
  return (
    <Page
      title={text.title}
      light={{ first: accent, second: 'var(--warning)' }}
      toolbar={
        <button
          className={`${button} min-[1120px]:hidden`}
          disabled={locked}
          onClick={() => setDrawer(true)}
        >
          {text.queue}
        </button>
      }
    >
      <div
        data-review=""
        data-waiting={waiting}
        data-reviewed={history.length}
        data-skipped={later.length}
        aria-busy={pending || categories.isPending || accounts.isPending || busy}
        className="px-4 pb-10"
      >
        <DraftLeaveGuard
          dirty={Object.values(drafts).some((item) => {
            const original = initial(item.row);
            return (
              item.category !== original.category ||
              item.owner !== original.owner ||
              item.date !== original.date ||
              item.included !== original.included
            );
          })}
        />
        {pending ? (
          <Skeleton className="mx-auto h-[580px] max-w-[480px]" rounded="control" />
        ) : list.isError && !problem?.retry ? (
          <LoadFailed onRetry={() => void list.refetch()} />
        ) : (
          <div className="flex gap-7">
            <aside className="sticky top-0 hidden w-[300px] shrink-0 self-start min-[1120px]:block">
              {rail}
            </aside>
            <Drawer open={drawer} onOpenChange={setDrawer} title={text.queue}>
              {rail}
            </Drawer>
            <div className="mx-auto w-full max-w-[480px] min-w-0 pt-3">
              {current && draft && !closed ? (
                <>
                  <div className="mb-6 flex items-center gap-3 text-muted">
                    {text.position(index + 1, Math.max(queue.length, waiting - later.length))}
                    <div className="h-[3px] grow rounded-full bg-fill">
                      <div
                        className="h-full rounded-full bg-ink"
                        style={{
                          width: `${(100 * (index + 1)) / Math.max(queue.length, waiting - later.length)}%`,
                        }}
                      />
                    </div>
                  </div>
                  <div className="relative isolate">
                    {[2, 1].map(
                      (n) =>
                        index + n < queue.length && (
                          <div
                            key={n}
                            className="absolute inset-0 -z-10 rounded-object bg-raised shadow-panel"
                            style={{ transform: `translateY(${n * 9}px) scaleX(${1 - n * 0.06})` }}
                          />
                        ),
                    )}
                    <div
                      key={current.id}
                      ref={card}
                      data-review-card=""
                      className="grid gap-3 rounded-object bg-raised px-7 pt-6 pb-5 shadow-object"
                    >
                      <MerchantMark
                        size={68}
                        sticker
                        surface="raised"
                        description={current.description}
                        category={current.category}
                        categoryColor={accent}
                      />
                      <div data-amount="">
                        <Amount
                          value={current.chargedAmount}
                          currency={current.chargedCurrency}
                          sign="always"
                          size="lg"
                          tone={current.chargedAmount > 0 ? 'positive' : 'default'}
                        />
                      </div>
                      <div>
                        <h2 title={current.description} className="text-heading select-text">
                          <bdi>{merchantName(current.description)}</bdi>
                        </h2>
                        <div className="text-muted">
                          {format.weekdayDate(current.reportingDate)}{' '}
                          {account && (
                            <>
                              · <bdi>{account.displayName}</bdi>{' '}
                              {digits && <bdi>•••• {digits}</bdi>}
                            </>
                          )}
                        </div>
                      </div>
                      <Strip
                        tone="warning"
                        icon={<Sparkles size={15} />}
                        action={
                          current.confidence != null
                            ? text.sure(Math.round(current.confidence * 100))
                            : null
                        }
                      >
                        <span data-reason="">{reason(current)}</span>
                      </Strip>
                      {error}
                      {missing && (
                        <LoadFailed
                          onRetry={() => {
                            void categories.refetch();
                            void accounts.refetch();
                          }}
                        />
                      )}
                      {!draft.row.resourceVersion && (
                        <Strip role="alert" tone="critical">
                          {text.update}
                        </Strip>
                      )}
                      <Section>
                        <Fields
                          {...{ draft, change, ready, locked, skip, submit, busy }}
                          suggestions={suggestions.map((item) => item.name)}
                        />
                      </Section>
                    </div>
                  </div>
                </>
              ) : (
                !closed && (
                  <div className="grid justify-items-center gap-4 py-20">
                    {error}
                    {later.length ? (
                      <>
                        <h2 className="text-heading">
                          {text.skipped} {later.length}
                        </h2>
                        {restore}
                      </>
                    ) : (
                      !hasNextPage && (
                        <>
                          <MarkFan>
                            {history.slice(0, 5).map((row) => (
                              <MerchantMark
                                key={row.id}
                                size={48}
                                description={row.description}
                                category={row.category}
                              />
                            ))}
                          </MarkFan>
                          <h2 className="text-heading">{text.done}</h2>
                          <Link to="/transactions">{text.activity}</Link>
                        </>
                      )
                    )}
                  </div>
                )
              )}
            </div>
          </div>
        )}
        <div role="status" className="sticky bottom-3 z-20 mt-7 flex justify-center gap-3">
          {notice}
          {receipt && history[0] && (
            <div className="flex items-center gap-4 rounded-card bg-ink px-4 py-3 text-on-ink shadow-popup">
              {text.saved(merchantName(history[0].description))}
              <button
                disabled={locked}
                className="font-semibold focus-ring"
                onClick={(event) => reverse(receipt, event.detail === 0)}
              >
                {text.undo}
              </button>
            </div>
          )}
        </div>
      </div>
    </Page>
  );
}

function Fields({
  draft: pendingDraft,
  change,
  ready,
  locked,
  skip,
  submit,
  busy,
  suggestions,
}: {
  draft: Draft;
  change: (draft: Draft) => void;
  ready: boolean;
  locked: boolean;
  skip: () => void;
  submit: (draft: Draft, keyboard: boolean) => void;
  busy: boolean;
  suggestions: string[];
}) {
  const text = useText(texts);
  const format = useFormat();
  const categories = useCategoryOptions();
  const originalOwner = initial(pendingDraft.row).owner;
  const owners = useOwnerOptions(originalOwner);
  const draft = owners.some(({ value }) => value === pendingDraft.owner)
    ? pendingDraft
    : { ...pendingDraft, owner: originalOwner };

  const records = useQuery(categoryQueries.all()).data ?? [];
  function choose(name: string) {
    return categorize(draft, name, records.find((item) => item.name === name)?.ignoredFromStats);
  }
  function field(label: string, control: ReactNode) {
    return (
      <label className="flex h-[38px] items-center justify-between gap-3 text-muted">
        <span>{label}</span>
        {control}
      </label>
    );
  }
  const rowStyle = '-mx-2.5 h-[38px] w-[calc(100%+20px)]';
  const style = 'rounded-small bg-transparent text-end font-[550] text-ink focus-ring';
  return (
    <fieldset disabled={locked} className="grid min-w-0 gap-3">
      {suggestions.length > 0 && (
        <div className="grid auto-cols-fr grid-flow-col gap-2">
          {suggestions.map((name, index) => {
            const next = choose(name);
            const color = categoryColor(name, records.find((item) => item.name === name)?.color);
            const label = categories.find((item) => item.value === name)?.label ?? name;
            return (
              <button
                key={name}
                data-choice={index + 1}
                disabled={!ready || !decision(next)}
                aria-pressed={draft.category === name}
                className="grid min-h-[84px] min-w-0 content-between rounded-control p-3 text-start font-semibold shadow-panel hover:brightness-105 focus-ring aria-pressed:outline-2 aria-pressed:outline-offset-2 aria-pressed:outline-ink"
                style={{
                  background: `linear-gradient(160deg,color-mix(in srgb,${color} 22%,var(--raised)),color-mix(in srgb,${color} 50%,var(--raised)))`,
                }}
                onClick={(event) => submit(next, event.detail === 0)}
              >
                <span className="flex justify-between">
                  <CategoryMark category={name} color={color} size={28} />
                  <Kbd className="self-start">{String(index + 1)}</Kbd>
                </span>
                <span data-label="" className="truncate">
                  {label}
                </span>
              </button>
            );
          })}
        </div>
      )}
      <div>
        <Select
          look="row"
          rowLabel={text.category}
          value={draft.category}
          options={categories}
          searchable={false}
          disabled={locked}
          onChange={(category) => change(choose(category))}
          className={rowStyle}
        />
        <Select
          look="row"
          rowLabel={text.owner}
          value={draft.owner}
          options={owners}
          searchable={false}
          disabled={locked}
          onChange={(owner) => change({ ...draft, owner })}
          className={rowStyle}
        />
        {field(
          text.date,
          <span className="group/date relative flex justify-end">
            {/* Without a date of its own it counts on the bank's date, which says more than dd/mm/yyyy. */}
            {!draft.date && (
              <span
                aria-hidden
                className="pointer-events-none absolute inset-y-0 end-7 font-[550] text-ink group-focus-within/date:hidden rtl:end-2.5"
              >
                {format.date(draft.row.date)}
              </span>
            )}
            <input
              className={cn(style, !draft.date && 'not-focus:text-transparent')}
              aria-label={text.date}
              type="date"
              min="2000-01-01"
              key={draft.row.resourceVersion}
              defaultValue={draft.date === 'invalid' ? '' : draft.date}
              onInput={(event) =>
                change({
                  ...draft,
                  date: event.currentTarget.validity.badInput
                    ? 'invalid'
                    : event.currentTarget.value,
                })
              }
            />
          </span>,
        )}
        <Select
          look="row"
          rowLabel={text.reports}
          value={draft.included ? 'yes' : 'no'}
          options={[
            { value: 'yes', label: text.yes },
            { value: 'no', label: text.no },
          ]}
          disabled={locked}
          onChange={(answer) => change({ ...draft, included: answer === 'yes', touched: true })}
          className={rowStyle}
        />
      </div>
      <div className="flex gap-2">
        <button className={button} onClick={skip}>
          {text.skip} <Kbd>S</Kbd>
        </button>
        <button
          data-confirm=""
          className="h-10 grow rounded-control bg-ink font-semibold text-on-ink focus-ring disabled:opacity-50"
          disabled={!ready || !decision(draft)}
          onClick={(event) => submit(draft, event.detail === 0)}
        >
          {busy ? text.saving : text.confirm} <Kbd className="bg-on-ink/15 text-on-ink">↵</Kbd>
        </button>
      </div>
    </fieldset>
  );
}
