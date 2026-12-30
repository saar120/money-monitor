import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { getRouteApi } from '@tanstack/react-router';
import { Search } from 'lucide-react';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { isCategorizing, transactionQueries } from '@/api/transactions';
import { useMonthCommands, usePageCommands } from '@/domain/commands';
import { ScopeSelect } from '@/domain/ScopeSelect';
import { useText } from '@/i18n/text';
import { shiftMonth, thisMonth } from '@/lib/month';
import { shortcutLabel } from '@/platform/shortcuts';
import { Chip } from '@/ui/Chip';
import { MonthTitle } from '@/ui/MonthTitle';
import { Page } from '@/ui/Page';
import { SearchField } from '@/ui/SearchField';
import { Section } from '@/ui/Section';
import { Skeleton } from '@/ui/Skeleton';
import { useEscape } from '@/ui/use-escape';
import { useMonthSwipe } from '@/ui/use-month-swipe';
import { DateRange } from './DateRange';
import { ActiveFilterChips, Filters, SortMenu } from './Filters';
import { Ledger } from './Ledger';
import { LedgerSkeleton } from './LedgerSkeleton';
import { hasDateRange, toFilters, type ActivitySearch } from './search';
import { activityTexts } from './texts';
import { HeaderTotals, MonthInShortRail } from './Totals';
import { TransactionDetails, TransactionDetailsSkeleton } from './TransactionDetails';

const route = getRouteApi('/transactions/');
const nothing: ReadonlySet<number> = new Set();

export function ActivityPending() {
  const text = useText(activityTexts);
  return (
    <Page
      title={text.title}
      wide
      rail={{
        label: text.details,
        idleLabel: text.summary,
        open: false,
        onOpenChange: () => {},
        content: null,
        idle: (
          <div aria-hidden className="grid gap-4 px-3 py-2">
            <Skeleton rounded="small" className="h-3.5 w-24" />
            <Skeleton rounded="small" className="h-8 w-36" />
            <div className="grid grid-cols-2 gap-3">
              <Skeleton rounded="small" className="h-6 w-24" />
              <Skeleton rounded="small" className="h-6 w-24" />
            </div>
            <Skeleton rounded="tile" className="mt-4 h-[208px] w-full" />
          </div>
        ),
      }}
    >
      <div className="@container mx-auto flex min-h-full w-full max-w-[1560px] flex-col px-7 pb-10 max-[960px]:px-5">
        <LedgerSkeleton />
      </div>
    </Page>
  );
}

export function ActivityPage() {
  const text = useText(activityTexts);
  const search = route.useSearch();
  const navigate = route.useNavigate();
  const [selection, setSelection] = useState(nothing);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [detailsInstant, setDetailsInstant] = useState(false);
  const [noteTarget, setNoteTarget] = useState<number | null>(null);
  const lastOpenedIdRef = useRef<number | null>(null);

  const { month = thisMonth(), transactionId } = search;
  const filters = toFilters(search);
  const filtersKey = JSON.stringify(filters);

  // Read cached list data (same query key as Ledger, zero extra network requests) for prev/next stepping.
  const listQuery = useInfiniteQuery(transactionQueries.list(filters));
  const reviewCount = useQuery(transactionQueries.reviewCount()).data ?? 0;
  const loadedIds = listQuery.data?.pages.flatMap((p) => p.transactions.map((t) => t.id)) ?? [];
  const openIndex = transactionId !== undefined ? loadedIds.indexOf(transactionId) : -1;
  const prevId = openIndex > 0 ? loadedIds[openIndex - 1] : undefined;
  const nextId =
    openIndex !== -1 && openIndex < loadedIds.length - 1 ? loadedIds[openIndex + 1] : undefined;

  /** Changes on this page replace the address, so Back always leaves the page. */
  function show(changes: Partial<ActivitySearch>) {
    void navigate({
      search: (current) => ({ ...current, ...changes }),
      replace: true,
      resetScroll: false,
    });
  }

  function find(changes: Partial<ActivitySearch>) {
    setSelection(nothing);
    show(changes);
  }

  function openTransaction(id: number, instant: boolean) {
    setNoteTarget(null);
    lastOpenedIdRef.current = id;
    setDetailsInstant(instant);
    // Names the month too, so a reload shows the same list around it.
    show({ transactionId: id, month });
  }

  function closeTransaction(restoreFocus: boolean) {
    setNoteTarget(null);
    const closedId = transactionId ?? lastOpenedIdRef.current;
    show({ transactionId: undefined });
    if (restoreFocus && closedId !== null) {
      queueMicrotask(() => {
        document
          .querySelector<HTMLElement>(`li[data-transaction="${closedId}"] [data-row-open]`)
          ?.focus();
      });
    }
  }

  // Deep links can open records outside the loaded pages. Only dismiss a record
  // that was actually in the list before the refreshed filters or edits removed it.
  const previouslyListed = useRef<number | undefined>(undefined);
  const dismissMissing = useEffectEvent(() => {
    // Blurring an edited date can refresh the list while a different row is opening.
    if (lastOpenedIdRef.current !== null && lastOpenedIdRef.current !== transactionId) return;
    void navigate({
      search: (current) =>
        current.transactionId === transactionId
          ? { ...current, transactionId: undefined }
          : current,
      replace: true,
      resetScroll: false,
    });
  });
  useEffect(() => {
    if (!listQuery.isSuccess || listQuery.isFetching) return;
    if (transactionId !== undefined && previouslyListed.current === transactionId && openIndex < 0)
      dismissMissing();
    previouslyListed.current = openIndex >= 0 ? transactionId : undefined;
  }, [transactionId, openIndex, listQuery.isSuccess, listQuery.isFetching]);

  function advanceReview(id: number) {
    if (search.review !== 'needed' || id !== transactionId) return;
    const adjacent = nextId ?? prevId;
    if (adjacent === undefined) closeTransaction(false);
    else openTransaction(adjacent, true);
  }

  function focusNoteFor(id: number) {
    openTransaction(id, true);
    setNoteTarget(id);
  }

  useEscape(() => {
    if (transactionId) {
      closeTransaction(true);
    } else if (selection.size > 0 && !isCategorizing()) {
      setSelection(nothing);
    }
  });

  const showingMonth = !hasDateRange(search) && !search.search;
  const swipe = useMonthSwipe((delta) => {
    if (!showingMonth) return;
    const next = shiftMonth(month, delta);
    changeMonth(next);
  });

  function changeMonth(next: string) {
    find({ month: next === thisMonth() ? undefined : next });
  }
  usePageCommands([
    {
      id: 'find',
      label: text.searchLabel,
      keys: shortcutLabel('f'),
      icon: Search,
      run: () => document.querySelector<HTMLInputElement>('input[type="search"]')?.select(),
    },
  ]);
  useMonthCommands(month, changeMonth, { shown: showingMonth });

  const heading = (
    <div data-month={month} className="inline-flex items-center gap-2">
      {hasDateRange(search) ? (
        <DateRange search={search} onChange={find} />
      ) : search.search ? (
        <span className="text-title text-muted">{text.allDates}</span>
      ) : (
        <MonthTitle month={month} onChange={changeMonth} />
      )}
    </div>
  );

  const showReviewChip = reviewCount > 0 || search.review === 'needed';

  return (
    <Page
      title={text.title}
      heading={heading}
      toolbar={<HeaderTotals filters={filters} inRail={!transactionId} />}
      wide
      rail={{
        label: text.details,
        idleLabel: text.summary,
        open: Boolean(transactionId),
        bare: true,
        onOpenChange: (open) => {
          if (!open) closeTransaction(true);
        },
        idle: (
          <MonthInShortRail
            filters={filters}
            search={search}
            onSelectCategory={(category) => find({ category })}
          />
        ),
        content: (mode) =>
          transactionId ? (
            <Section shows={transactionId} loading={<TransactionDetailsSkeleton />}>
              <TransactionDetails
                id={transactionId}
                mode={mode}
                instant={detailsInstant}
                hasPrevious={prevId !== undefined}
                hasNext={nextId !== undefined}
                onPrevious={(instant) => {
                  if (prevId !== undefined) openTransaction(prevId, instant);
                }}
                onNext={(instant) => {
                  if (nextId !== undefined) openTransaction(nextId, instant);
                }}
                onClose={() => closeTransaction(true)}
                onFocusNote={noteTarget === transactionId ? () => setNoteTarget(null) : undefined}
                onReviewed={advanceReview}
              />
            </Section>
          ) : null,
      }}
    >
      <div
        {...swipe}
        className="@container mx-auto flex min-h-full w-full max-w-[1560px] flex-col px-7 pb-10 max-[960px]:px-5"
      >
        {/* Sticky 32px tool row + optional second row of active filter chips */}
        <div className="sticky top-0 z-10 -mx-7 bg-canvas/92 px-7 pt-1 pb-2.5 backdrop-blur-md max-[960px]:-mx-5 max-[960px]:px-5">
          <div className="flex flex-wrap items-center gap-2">
            <SearchField
              label={text.searchLabel}
              value={search.search}
              onSearch={(value) => find({ search: value })}
              className="min-w-[180px] grow"
            />
            <Section>
              <Filters
                search={search}
                onChange={find}
                open={filtersOpen}
                onOpenChange={setFiltersOpen}
              />
            </Section>
            <ScopeSelect value={search.owner} onChange={(owner) => find({ owner })} />
            {showReviewChip && (
              <Chip
                label={text.toReview(reviewCount)}
                icon={<span aria-hidden className="size-1.5 shrink-0 rounded-full bg-warning" />}
                pressed={search.review === 'needed'}
                onPressedChange={(pressed) => find({ review: pressed ? 'needed' : undefined })}
                className="h-8 px-2.5"
              />
            )}
            <SortMenu search={search} onChange={find} />
          </div>

          <ActiveFilterChips
            search={search}
            onChange={find}
            onOpenFilters={() => setFiltersOpen(true)}
            className="mt-2"
          />
        </div>

        <Section shows={filtersKey} loading={<LedgerSkeleton />}>
          <Ledger
            filters={filters}
            search={search}
            selection={selection}
            onSelect={setSelection}
            onFind={find}
            onOpen={openTransaction}
            onFocusNote={focusNoteFor}
            onReviewed={advanceReview}
          />
        </Section>
      </div>
    </Page>
  );
}
