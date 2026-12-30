import { Menu as BaseMenu } from '@base-ui/react/menu';
import { useToday } from '@/lib/use-today';
import { useSuspenseInfiniteQuery, useSuspenseQuery } from '@tanstack/react-query';
import {
  Check,
  CheckCircle2,
  Copy,
  Eye,
  EyeOff,
  PanelRightOpen,
  Search,
  SearchX,
  SquareCheck,
  StickyNote,
  Tag,
} from 'lucide-react';
import { useEffect, useEffectEvent, useId, useRef, useState } from 'react';
import { categoryQueries } from '@/api/categories';
import {
  editTransaction,
  isCategorizing,
  transactionQueries,
  useTransactionEdits,
  withEdit,
  type Transaction,
  type TransactionFilters,
} from '@/api/transactions';
import { useCategoryOptions } from '@/domain/categories';
import { categoryColor } from '@/domain/colors';
import { useOwnerOptions } from '@/domain/owners';
import { useFormat } from '@/i18n/format';
import { useText } from '@/i18n/text';
import { uncategorized } from '@/lib/category';
import { cn } from '@/lib/cn';
import { merchantName } from '@/lib/merchant';
import { ownerKey } from '@/lib/owner';
import { useContextMenu, type ContextMenuEntry } from '@/platform/context-menu';
import { usePageCommands, type Command } from '@/domain/commands';
import { Button } from '@/ui/Button';
import { EmptyState } from '@/ui/EmptyState';
import { MenuItem, MenuSeparator } from '@/ui/Menu';
import { popupClass } from '@/ui/popup';
import { LoadFailed } from '@/ui/Section';
import { SelectMenu } from '@/ui/Select';
import { toasts } from '@/ui/toast';
import { FailedEdits } from './FailedEdits';
import { groupTransactionsByDay, merchantSearch } from './model';
import { noFilters, type ActivitySearch } from './search';
import { SelectionBar } from './SelectionBar';
import { activityTexts } from './texts';
import { TransactionRow } from './TransactionRow';

interface LedgerProps {
  filters: TransactionFilters;
  search: ActivitySearch;
  selection: ReadonlySet<number>;
  onSelect: (selection: ReadonlySet<number>) => void;
  onFind: (changes: Partial<ActivitySearch>) => void;
  onOpen: (id: number, instant: boolean) => void;
  onReviewed: (id: number) => void;
  onFocusNote: (id: number) => void;
}

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  const tag = target.tagName;
  if (
    (tag === 'INPUT' && !target.matches('input[type="checkbox"]')) ||
    tag === 'TEXTAREA' ||
    tag === 'SELECT'
  )
    return true;
  return Boolean(
    target.closest('[role="dialog"],[role="menu"],[role="listbox"],[role="combobox"]'),
  );
}

function focusedTransactionId(): number | null {
  const active = document.activeElement;
  if (!(active instanceof HTMLElement)) return null;
  const li = active.closest<HTMLElement>('li[data-transaction]');
  return li?.dataset.transaction ? Number(li.dataset.transaction) : null;
}

/** The matching transactions grouped by day, with shared row menus, shortcuts and bulk actions. */
export function Ledger({
  filters,
  search,
  selection,
  onSelect,
  onFind,
  onOpen,
  onReviewed,
  onFocusNote,
}: LedgerProps) {
  const text = useText(activityTexts);
  const format = useFormat();
  const {
    data: listData,
    hasNextPage,
    isFetchingNextPage,
    isFetchNextPageError,
    fetchNextPage,
  } = useSuspenseInfiniteQuery(transactionQueries.list(filters));
  const categoriesData = useSuspenseQuery(categoryQueries.all()).data;
  const edits = useTransactionEdits();
  const categories = useCategoryOptions();
  const owners = useOwnerOptions();
  const categoryLabels = new Map(categories.map(({ value, label }) => [value, label]));
  const categoryColors = new Map(
    categoriesData.map(({ name, color }) => [name, categoryColor(name, color)]),
  );
  const ownerLabels = new Map(owners.map(({ value, label }) => [value, label]));

  const categoryMenuId = useId();
  const [categoryMenu, setCategoryMenu] = useState<{
    id: number;
    anchor: HTMLElement;
    open: boolean;
  } | null>(null);
  const [rowMenu, setRowMenu] = useState<{
    id: number;
    anchor: HTMLElement;
    open: boolean;
  } | null>(null);
  const [lastChecked, setLastChecked] = useState<number | null>(null);
  const contextRowIdRef = useRef<number | null>(null);
  // Where the row keys act once the focus has left for the search window.
  const [focusedRow, setFocusedRow] = useState<number | null>(null);
  const loadMoreSentinelRef = useRef<HTMLDivElement>(null);

  const { pages } = listData;
  const { pagination, contextToken } = pages.at(-1)!;
  const rawTransactions = pages.flatMap((page) => page.transactions);
  const transactions = rawTransactions.map((tx) => withEdit(tx, edits));
  const byId = new Map(transactions.map((tx) => [tx.id, tx]));
  const selected = transactions.filter(({ id }) => selection.has(id));
  const anchor = selection.size > 0 ? lastChecked : null;
  const isDateSort = !search.sort || search.sort === 'date';
  const showYear = Boolean(search.search || search.startDate || search.endDate);
  const today = useToday();

  const activeCategoryTx = categoryMenu ? byId.get(categoryMenu.id) : undefined;
  const activeMenuTx = rowMenu ? byId.get(rowMenu.id) : undefined;

  // Infinite scroll: fetch next page when scrolling near the bottom; Load more button stays as fallback.
  const canAutoLoad = hasNextPage && !isFetchingNextPage && !isFetchNextPageError;
  useEffect(() => {
    const sentinel = loadMoreSentinelRef.current;
    if (!sentinel || !canAutoLoad) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          void fetchNextPage({ cancelRefetch: false });
        }
      },
      { rootMargin: '280px' },
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [canAutoLoad, fetchNextPage]);

  // Another database (sample data) has other rows behind the same ids.
  const selectionContext = useRef(contextToken);
  useEffect(() => {
    if (selectionContext.current === contextToken) return;
    selectionContext.current = contextToken;
    onSelect(new Set());
  }, [contextToken, onSelect]);

  function toggle(id: number, range: boolean) {
    if (isCategorizing()) return;
    const next = new Set(selection);
    const shouldCheck = !next.has(id);
    if (range && anchor !== null) {
      const start = transactions.findIndex((item) => item.id === anchor);
      const end = transactions.findIndex((item) => item.id === id);
      if (start !== -1 && end !== -1) {
        const [from, to] = start < end ? [start, end] : [end, start];
        for (let index = from; index <= to; index++) {
          const rowId = transactions[index]!.id;
          if (shouldCheck) next.add(rowId);
          else next.delete(rowId);
        }
        setLastChecked(id);
        onSelect(next);
        return;
      }
    }
    if (shouldCheck) next.add(id);
    else next.delete(id);
    setLastChecked(id);
    onSelect(next);
  }

  function openCategory(id: number, trigger: HTMLElement) {
    setRowMenu(null);
    setCategoryMenu({ id, anchor: trigger, open: true });
  }

  function openRowMenu(id: number, trigger: HTMLElement) {
    setCategoryMenu(null);
    setRowMenu({ id, anchor: trigger, open: true });
  }

  function openCategoryForRow(id: number) {
    const rowEl = document.querySelector<HTMLElement>(`li[data-transaction="${id}"]`);
    const trigger =
      rowEl?.querySelector<HTMLElement>('[role="combobox"]') ??
      rowEl?.querySelector<HTMLElement>('[data-row-open]');
    if (trigger) openCategory(id, trigger);
  }

  function review(transaction: Transaction) {
    editTransaction(transaction, { reviewed: true });
    onReviewed(transaction.id);
  }

  async function copyValue(value: string) {
    try {
      await navigator.clipboard.writeText(value);
      toasts.add({ title: text.copied });
    } catch {
      toasts.add({ title: text.copyFailed });
    }
  }

  function buildMenuEntries(id: number | null): ContextMenuEntry[] {
    if (id === null) return [];
    const tx = byId.get(id);
    if (!tx) return [];
    const name = merchantName(tx.description);
    const canReview = Boolean(tx.category && tx.category !== uncategorized);
    const entries: ContextMenuEntry[] = [
      { label: text.openDetails, run: () => onOpen(tx.id, false) },
    ];
    if (tx.needsReview) {
      entries.push({
        label: text.markReviewed,
        disabled: !canReview,
        run: () => review(tx),
      });
    }
    entries.push(
      { label: text.setCategoryMenu, run: () => openCategoryForRow(tx.id) },
      {
        label: tx.ignored ? text.includeInReportsMenu : text.leaveOutOfReports,
        run: () => editTransaction(tx, { ignored: !tx.ignored }),
      },
      'separator',
      {
        label: text.showAllFrom(name),
        run: () => onFind({ search: merchantSearch(tx.description) }),
      },
      {
        label: text.copyAmount,
        run: () => void copyValue(format.signedAmount(tx.chargedAmount, tx.chargedCurrency)),
      },
      {
        label: text.copyDescription,
        run: () => void copyValue(tx.description),
      },
    );
    return entries;
  }

  const target = byId.get(search.transactionId ?? focusedRow ?? 0);
  const rowCommands: Command[] = target
    ? [
        {
          id: 'set-category',
          label: text.setCategoryMenu,
          keys: 'C',
          icon: Tag,
          run: () => openCategoryForRow(target.id),
        },
        {
          id: 'note',
          label: text.note,
          keys: 'N',
          icon: StickyNote,
          run: () => onFocusNote(target.id),
        },
        {
          id: 'select',
          label: text.select(merchantName(target.description)),
          keys: 'X',
          icon: SquareCheck,
          run: () => toggle(target.id, false),
        },
      ]
    : [];
  if (target?.needsReview && target.category && target.category !== uncategorized) {
    rowCommands.push({
      id: 'mark-reviewed',
      label: text.markReviewed,
      keys: 'R',
      icon: Check,
      run: () => review(target),
    });
  }
  usePageCommands(rowCommands);

  // One native context menu handler on the whole list, never one per row.
  const nativeMenu = useContextMenu(() => buildMenuEntries(contextRowIdRef.current));

  // Ledger keyboard shortcuts: ↑ ↓ navigate, C category, N note, X select, R mark reviewed.
  const onKeyDown = useEffectEvent((event: KeyboardEvent) => {
    if (
      event.defaultPrevented ||
      event.metaKey ||
      event.ctrlKey ||
      event.altKey ||
      isTypingTarget(event.target)
    ) {
      return;
    }
    if (transactions.length === 0) return;

    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      const delta = event.key === 'ArrowDown' ? 1 : -1;
      const openId = search.transactionId;
      const focusedId = focusedTransactionId();
      const targetId = openId ?? focusedId;
      // Only handle arrows when details are open, a row is focused, or no button has focus.
      if (targetId === null && document.activeElement instanceof HTMLButtonElement) {
        return;
      }
      event.preventDefault();
      const currentIdx =
        targetId !== null ? transactions.findIndex((tx) => tx.id === targetId) : -1;
      const nextIdx =
        currentIdx === -1
          ? delta > 0
            ? 0
            : transactions.length - 1
          : Math.max(0, Math.min(transactions.length - 1, currentIdx + delta));
      const nextTx = transactions[nextIdx];
      if (!nextTx) return;
      if (openId !== undefined) {
        if (nextTx.id !== openId) onOpen(nextTx.id, true);
        document
          .querySelector<HTMLElement>(`li[data-transaction="${nextTx.id}"]`)
          ?.scrollIntoView({ block: 'nearest' });
      } else {
        document
          .querySelector<HTMLElement>(`li[data-transaction="${nextTx.id}"] [data-row-open]`)
          ?.focus();
      }
      return;
    }

    if (event.shiftKey) return;
    const key = event.key.toLowerCase();
    const targetId = search.transactionId ?? focusedTransactionId();
    if (targetId === null) return;
    const targetTx = byId.get(targetId);
    if (!targetTx) return;

    if (key === 'c' || event.code === 'KeyC') {
      event.preventDefault();
      openCategoryForRow(targetTx.id);
    } else if (key === 'n' || event.code === 'KeyN') {
      event.preventDefault();
      onFocusNote(targetTx.id);
    } else if (key === 'x' || event.code === 'KeyX') {
      event.preventDefault();
      toggle(targetTx.id, false);
    } else if (key === 'r' || event.code === 'KeyR') {
      if (targetTx.needsReview && targetTx.category && targetTx.category !== uncategorized) {
        event.preventDefault();
        review(targetTx);
      }
    }
  });

  useEffect(() => {
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  function dayHeading(date: string, kind: 'today' | 'yesterday' | 'date'): string {
    if (kind === 'today') return text.today;
    if (kind === 'yesterday') return text.yesterday;
    return showYear ? format.date(date, { year: true }) : format.weekdayDate(date);
  }

  function renderRow(tx: Transaction) {
    const category = tx.category ?? uncategorized;
    const owner = ownerKey(tx.expenseOwnerType, tx.expenseOwnerMemberId);
    return (
      <TransactionRow
        key={tx.id}
        transaction={tx}
        categoryLabel={categoryLabels.get(category) ?? category}
        categoryColor={categoryColors.get(category)}
        ownerLabel={ownerLabels.get(owner) ?? ''}
        showDate={!isDateSort}
        showYear={showYear}
        open={tx.id === search.transactionId}
        selected={selection.has(tx.id)}
        categoryOpen={Boolean(categoryMenu?.open && categoryMenu.id === tx.id)}
        menuOpen={Boolean(rowMenu?.open && rowMenu.id === tx.id)}
        categoryListId={`${categoryMenuId}-list`}
        onToggle={toggle}
        onOpen={onOpen}
        onOpenCategory={openCategory}
        onOpenMenu={openRowMenu}
      />
    );
  }

  if (transactions.length === 0) {
    return (
      <>
        <FailedEdits />
        <EmptyState
          icon={<SearchX size={20} />}
          title={text.empty}
          action={
            <Button onClick={() => onFind({ ...noFilters, search: '' })}>
              {text.clearFilters}
            </Button>
          }
        />
      </>
    );
  }

  const dayGroups = isDateSort ? groupTransactionsByDay(transactions, today) : null;

  return (
    <div
      data-selecting={selection.size > 0 ? '' : undefined}
      className="group/list relative flex min-h-full flex-col"
      onFocus={(event) => {
        const row = event.target.closest<HTMLElement>('li[data-transaction]');
        if (row) setFocusedRow(Number(row.dataset.transaction));
      }}
      onContextMenu={(event) => {
        const li = (event.target as HTMLElement | null)?.closest<HTMLElement>(
          'li[data-transaction]',
        );
        contextRowIdRef.current = li?.dataset.transaction ? Number(li.dataset.transaction) : null;
        if (contextRowIdRef.current !== null) nativeMenu.onContextMenu(event);
      }}
    >
      <FailedEdits />

      {dayGroups ? (
        <div className="flex flex-col">
          {dayGroups.map((group, index) => (
            <section
              key={group.date}
              data-day-group={group.date}
              className={index > 0 ? 'mt-5' : 'mt-1'}
            >
              <div className="flex h-8 items-baseline justify-between gap-4">
                <h2 className="text-body font-semibold text-ink">
                  {dayHeading(group.date, group.kind)}
                </h2>
                {group.sums.length > 0 && (index < dayGroups.length - 1 || !hasNextPage) && (
                  <div data-day-sum="" className="me-10 shrink-0">
                    <span
                      dir="ltr"
                      className="inline-flex items-baseline gap-3 text-small font-normal text-ghost tabular-nums"
                    >
                      {group.sums.map(({ currency, amount }) => (
                        <span key={currency}>{format.signedAmount(amount, currency)}</span>
                      ))}
                    </span>
                  </div>
                )}
              </div>
              <ul>{group.transactions.map(renderRow)}</ul>
            </section>
          ))}
        </div>
      ) : (
        <ul className="mt-2">{transactions.map(renderRow)}</ul>
      )}

      {/* One shared category picker anchored to whichever row triggered it. */}
      <SelectMenu
        id={categoryMenuId}
        open={Boolean(categoryMenu?.open && activeCategoryTx)}
        anchor={categoryMenu?.anchor ?? null}
        value={activeCategoryTx ? (activeCategoryTx.category ?? uncategorized) : null}
        options={categories}
        onChange={(next) => {
          if (activeCategoryTx)
            editTransaction(activeCategoryTx, {
              category: next === uncategorized ? null : next,
            });
        }}
        onClose={() => setCategoryMenu((current) => (current ? { ...current, open: false } : null))}
      />

      {/* One shared floating row menu anchored to whichever row's more button was clicked. */}
      <BaseMenu.Root
        open={Boolean(rowMenu?.open && activeMenuTx)}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) setRowMenu((current) => (current ? { ...current, open: false } : null));
        }}
      >
        <BaseMenu.Portal>
          <BaseMenu.Positioner
            anchor={rowMenu?.anchor ?? null}
            side="bottom"
            align="end"
            sideOffset={4}
            className="z-30"
          >
            <BaseMenu.Popup className={cn(popupClass, 'min-w-48 p-1.5')}>
              {activeMenuTx && (
                <>
                  <MenuItem
                    icon={<PanelRightOpen size={14} />}
                    onClick={() => onOpen(activeMenuTx.id, false)}
                  >
                    {text.openDetails}
                  </MenuItem>
                  {activeMenuTx.needsReview && (
                    <MenuItem
                      icon={<CheckCircle2 size={14} />}
                      disabled={!activeMenuTx.category || activeMenuTx.category === uncategorized}
                      onClick={() => review(activeMenuTx)}
                    >
                      {text.markReviewed}
                    </MenuItem>
                  )}
                  <MenuItem
                    icon={<Tag size={14} />}
                    onClick={() => {
                      const id = activeMenuTx.id;
                      setRowMenu(null);
                      queueMicrotask(() => openCategoryForRow(id));
                    }}
                  >
                    {text.setCategoryMenu}
                  </MenuItem>
                  <MenuItem
                    icon={activeMenuTx.ignored ? <Eye size={14} /> : <EyeOff size={14} />}
                    onClick={() =>
                      editTransaction(activeMenuTx, { ignored: !activeMenuTx.ignored })
                    }
                  >
                    {activeMenuTx.ignored ? text.includeInReportsMenu : text.leaveOutOfReports}
                  </MenuItem>
                  <MenuSeparator />
                  <MenuItem
                    icon={<Search size={14} />}
                    onClick={() => onFind({ search: merchantSearch(activeMenuTx.description) })}
                  >
                    {text.showAllFrom(merchantName(activeMenuTx.description))}
                  </MenuItem>
                  <MenuItem
                    icon={<Copy size={14} />}
                    onClick={() =>
                      void copyValue(
                        format.signedAmount(
                          activeMenuTx.chargedAmount,
                          activeMenuTx.chargedCurrency,
                        ),
                      )
                    }
                  >
                    {text.copyAmount}
                  </MenuItem>
                  <MenuItem
                    icon={<Copy size={14} />}
                    onClick={() => void copyValue(activeMenuTx.description)}
                  >
                    {text.copyDescription}
                  </MenuItem>
                </>
              )}
            </BaseMenu.Popup>
          </BaseMenu.Positioner>
        </BaseMenu.Portal>
      </BaseMenu.Root>

      <div ref={loadMoreSentinelRef} aria-hidden className="h-1" />

      <footer className="mt-4 flex items-center gap-4 border-t border-line py-4 text-small text-muted">
        <span>{text.count(transactions.length, pagination.total)}</span>
        {isFetchNextPageError ? (
          <LoadFailed onRetry={() => void fetchNextPage()} />
        ) : (
          hasNextPage && (
            <Button
              variant="secondary"
              disabled={isFetchingNextPage}
              onClick={() => void fetchNextPage({ cancelRefetch: false })}
            >
              {text.loadMore}
            </Button>
          )
        )}
      </footer>

      <SelectionBar
        selected={selected}
        totalLoaded={transactions.length}
        contextToken={contextToken}
        onSelect={(next) => {
          setLastChecked(null);
          onSelect(next);
        }}
        onSelectAll={() => {
          setLastChecked(null);
          onSelect(new Set(transactions.map(({ id }) => id)));
        }}
      />
    </div>
  );
}
