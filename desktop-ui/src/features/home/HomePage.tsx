import { todayInIsrael } from '@shared/dates';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { getRouteApi, useRouterState } from '@tanstack/react-router';
import { Undo2 } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { accountQueries } from '@/api/accounts';
import { budgetQueries } from '@/api/budgets';
import { categoryQueries } from '@/api/categories';
import { recurringQueries } from '@/api/recurring';
import { summaryQueries } from '@/api/summary';
import { transactionQueries } from '@/api/transactions';
import { CategoryGlyph } from '@/domain/CategoryMark';
import { neutralColor } from '@/domain/colors';
import { useMonthCommands } from '@/domain/commands';
import { ScopeSelect } from '@/domain/ScopeSelect';
import { useText } from '@/i18n/text';
import { monthPeriods, monthRange, shiftMonth, thisMonth, type Month } from '@/lib/month';
import { ownerFilters, type OwnerKey } from '@/lib/owner';
import type { MonthAndOwner } from '@/lib/search-params';
import { RewindStrip } from './rewind/RewindStrip';
import { useRewind } from './rewind/useRewind';
import { RewindBar } from './rewind/RewindBar';
import type { CategoryStripItem } from '@/ui/CategoryStrip';
import { MonthTitle } from '@/ui/MonthTitle';
import { Page } from '@/ui/Page';
import { ObjectCard } from '@/ui/ObjectCard';
import { LoadFailed } from '@/ui/Section';
import { useMonthSwipe } from '@/ui/use-month-swipe';
import { homeBoardViewChoice, useHomeBoardView } from './board-view';
import { HomeColumn } from './HomeColumn';
import { HomeEmpty } from './HomeEmpty';
import { HomeHero } from './HomeHero';
import { HomeSkeleton } from './HomeSkeleton';
import { buildAttentionItems, computeHomeState, type HomeModelInput } from './model';
import { MonthBoard, type MonthBoardHandle } from './MonthBoard';
import {
  homeReviewQueueQuery,
  monthTransactionsQuery,
  readLastHomeVisit,
  writeLastHomeVisit,
} from './queries';
import { homeTexts } from './texts';

const route = getRouteApi('/');

// The loader already asked. Asking again on mount would hide its failure behind empty figures.
const once = { retryOnMount: false } as const;

/** While the first data is still on its way. */
export function HomePending() {
  return (
    <Page title={useText(homeTexts).title}>
      <HomeSkeleton />
    </Page>
  );
}

// Keep the live model independent of the transient day and query observer objects.
function useLiveMonth({
  month,
  today,
  scope,
  transactions,
  prevTransactions,
  budgets,
  prevMonthDaily,
  categories,
  recurring,
  flow,
}: HomeModelInput) {
  const input = {
    month,
    today,
    scope,
    transactions,
    prevTransactions,
    budgets,
    prevMonthDaily,
    categories,
    recurring,
    flow,
  };
  return { input, state: computeHomeState(input) };
}

export function HomePage() {
  const text = useText(homeTexts);
  const queryClient = useQueryClient();
  const search = route.useSearch();
  const navigate = route.useNavigate();

  const today = todayInIsrael();
  const month: Month = search.month ?? thisMonth();
  const scope: OwnerKey | null = search.owner ?? null;
  const view = useHomeBoardView();
  // The month last asked for. It runs ahead of `month` while that one's figures load, so a
  // second press moves on from it.
  const asked = useRouterState({
    select: ({ location }) =>
      location.pathname === '/' ? ((location.search as MonthAndOwner).month ?? thisMonth()) : month,
  });

  const boardRef = useRef<MonthBoardHandle>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const [previousVisit] = useState<string | null>(() => readLastHomeVisit());
  const visitRecordedRef = useRef(false);

  const [selectedDayByMonth, setSelectedDayByMonth] = useState<{ month: Month; day: number }>({
    month,
    day: month === today.slice(0, 7) ? Number(today.slice(8, 10)) : 0,
  });
  const [scrubDay, setScrubDay] = useState<number | null>(null);
  const [instantRoll, setInstantRoll] = useState(false);
  const [layoutBox, setLayoutBox] = useState({ width: 1000, height: 800 });

  useLayoutEffect(() => {
    const node = contentRef.current;
    if (!node) return;
    const measure = () => {
      const rect = node.getBoundingClientRect();
      if (rect.width > 0) {
        setLayoutBox({ width: Math.round(rect.width), height: window.innerHeight });
      }
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    window.addEventListener('resize', measure);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, []);

  const { current: range, prevMonth } = monthPeriods(month, today);
  const whose = ownerFilters(scope);

  // Core queries: each degrades independently so one failure never blanks the rest.
  const accountsQuery = useQuery({ ...accountQueries.all(), ...once });
  const categoriesQuery = useQuery({ ...categoryQueries.all(), ...once });
  const budgetsQuery = useQuery({
    ...budgetQueries.progress({ referenceDate: range.endDate }),
    ...once,
  });
  const flowQuery = useQuery({
    ...summaryQueries.cashflowDetail({
      startDate: range.startDate,
      endDate: range.endDate,
      ...whose,
    }),
    ...once,
  });
  const prevDailyQuery = useQuery({
    ...summaryQueries.byGroup('day', {
      ...monthRange(prevMonth),
      expensesOnly: true,
      ...whose,
    }),
    ...once,
  });
  const monthTxQuery = useQuery({
    ...monthTransactionsQuery({
      startDate: range.startDate,
      endDate: range.endDate,
      ...whose,
    }),
    ...once,
  });
  const prevMonthTxQuery = useQuery({
    ...monthTransactionsQuery(monthRange(prevMonth)),
    // Only the budget line of a running month is drawn against them.
    enabled: scope === null && month >= thisMonth(),
  });
  const recurringQuery = useQuery({ ...recurringQueries.list(), ...once });
  const reviewCountQuery = useQuery(transactionQueries.reviewCount());
  const reviewQueueQuery = useQuery({ ...homeReviewQueueQuery(), ...once });
  const sinceQuery = useQuery({
    ...transactionQueries.since(previousVisit ?? today),
    enabled: previousVisit !== null,
  });

  // Record this visit only after the "since" check succeeds (or on first visit once accounts load).
  useEffect(() => {
    if (visitRecordedRef.current) return;
    if (previousVisit === null) {
      if (accountsQuery.isSuccess) {
        visitRecordedRef.current = true;
        writeLastHomeVisit(new Date().toISOString());
      }
    } else if (sinceQuery.isSuccess) {
      visitRecordedRef.current = true;
      writeLastHomeVisit(new Date().toISOString());
    }
  }, [previousVisit, accountsQuery.isSuccess, sinceQuery.isSuccess]);

  function updateSearch(changes: Partial<MonthAndOwner>) {
    void navigate({
      search: (current) => ({ ...current, ...changes }),
      replace: true,
      resetScroll: false,
    });
  }

  function changeMonth(next: Month, instant: boolean) {
    if (next === asked) return;
    boardRef.current?.prepareMonthTurn(instant);
    setScrubDay(null);
    setInstantRoll(instant);
    updateSearch({ month: next === thisMonth() ? undefined : next });
  }

  function retryAllFailed() {
    void queryClient.invalidateQueries();
  }

  const swipe = useMonthSwipe((delta) => changeMonth(shiftMonth(asked, delta), false));

  const isNoAccounts = accountsQuery.isSuccess && accountsQuery.data.length === 0;
  useMonthCommands(asked, (next) => changeMonth(next, true), { shown: !isNoAccounts });
  const isInitialLoading =
    accountsQuery.isPending &&
    monthTxQuery.isPending &&
    flowQuery.isPending &&
    budgetsQuery.isPending;

  const { input, state } = useLiveMonth({
    month,
    today,
    scope,
    transactions: monthTxQuery.data ?? [],
    prevTransactions: prevMonthTxQuery.data,
    budgets: budgetsQuery.data ?? [],
    prevMonthDaily: prevDailyQuery.data,
    categories: categoriesQuery.data ?? [],
    recurring: recurringQuery.data?.payments,
    flow: flowQuery.data,
  });
  const rewind = useRewind(
    boardRef,
    accountsQuery.data?.length && monthTxQuery.isSuccess && asked === month ? state.liveDay : 0,
    `${month}/${scope}`,
  );
  const rewinding = rewind.day !== undefined;
  const shown =
    rewinding && rewind.day !== state.liveDay ? computeHomeState(input, rewind.day) : state;

  const selectedDay =
    selectedDayByMonth.month === month
      ? selectedDayByMonth.day
      : state.monthKind === 'current'
        ? state.liveDay
        : 0;

  const attentionItems = buildAttentionItems(budgetsQuery.data ?? [], accountsQuery.data ?? []);

  // Responsive dimensions matching `3-screens-desktop.md`:
  // height >= 400; width = min(content - col - gap, 1.55 * height); col 320 (280 under 900), gap 36 (24).
  const stacked = layoutBox.width < 700;
  const baseColWidth = layoutBox.width < 900 ? 280 : 320;
  const gap = layoutBox.width < 900 ? 24 : 36;
  const cardHeight = Math.max(400, Math.min(640, layoutBox.height - 376));
  const cardWidth = stacked
    ? layoutBox.width
    : Math.max(360, Math.round(Math.min(layoutBox.width - baseColWidth - gap, cardHeight * 1.55)));

  // Category strip items: click opens Explore category, Cmd/Ctrl-click opens its transactions.
  const categoryItems: CategoryStripItem[] = state.categories.map((cat) => ({
    id: cat.id,
    label: cat.id === 'uncategorized' ? text.uncategorized : cat.label,
    value: cat.value,
    color: cat.color,
    icon: <CategoryGlyph category={cat.id} label={cat.label} />,
    onSelect: (event) => {
      event.preventDefault();
      if (event.metaKey || event.ctrlKey) {
        void navigate({
          to: '/transactions',
          search: {
            startDate: range.startDate,
            endDate: range.endDate,
            category: cat.id,
            status: 'completed',
            inclusion: 'included',
            owner: scope ?? undefined,
          },
        });
      } else {
        void navigate({
          to: '/explore/category/$name',
          params: { name: cat.id },
          search: { month, owner: scope ?? undefined },
        });
      }
    },
  }));
  const stripItems: CategoryStripItem[] =
    state.refunded > 0
      ? [
          ...categoryItems,
          {
            id: '__refunded__',
            label: text.refunded,
            value: state.refunded,
            color: neutralColor,
            icon: <Undo2 />,
            onSelect: () =>
              void navigate({ to: '/explore', search: { month, owner: scope ?? undefined } }),
          },
        ]
      : categoryItems;

  const summaryFailed = flowQuery.isError;
  const budgetsFailed = budgetsQuery.isError;
  const boardFailed = monthTxQuery.isError;
  const figuresFailed =
    summaryFailed ||
    budgetsFailed ||
    prevDailyQuery.isError ||
    recurringQuery.isError ||
    categoriesQuery.isError;

  const pageLight = isNoAccounts || isInitialLoading ? undefined : state.pageLight;

  return (
    <>
      <Page
        title={text.title}
        heading={isNoAccounts ? undefined : <MonthTitle month={asked} onChange={changeMonth} />}
        toolbar={
          isNoAccounts ? undefined : (
            <ScopeSelect
              value={search.owner}
              onChange={(owner) => {
                setScrubDay(null);
                setInstantRoll(false);
                updateSearch({ owner });
              }}
            />
          )
        }
        light={pageLight}
      >
        <div ref={contentRef} {...swipe}>
          {isInitialLoading ? (
            <HomeSkeleton />
          ) : isNoAccounts ? (
            <HomeEmpty />
          ) : (
            <>
              {figuresFailed && !boardFailed && <LoadFailed onRetry={retryAllFailed} />}

              {/* Hero */}
              <HomeHero
                rewinding={rewinding}
                state={shown}
                today={today}
                scope={scope}
                scrubDay={rewinding ? null : scrubDay}
                instantRoll={instantRoll || rewinding}
                summaryFailed={summaryFailed}
                budgetsFailed={budgetsFailed}
              />

              {/* Category strip */}
              {/* Journeys read exact amounts here: the strip itself shows whole shekels. */}
              <div
                className="mt-5 mb-[22px] h-[38px]"
                data-home-categories={JSON.stringify(
                  summaryFailed ? [] : shown.categories.map(({ label, value }) => [label, value]),
                )}
              >
                {stripItems.length > 0 && !summaryFailed ? (
                  <RewindStrip
                    history={rewinding && shown !== state ? shown : undefined}
                    items={stripItems}
                    onSelectOther={() => {
                      void navigate({
                        to: '/explore',
                        search: { month, owner: scope ?? undefined },
                      });
                    }}
                  />
                ) : (
                  <div className="h-full rounded-control bg-fill" />
                )}
              </div>

              {/* Main 2-column body: MonthBoard left, quiet column right */}
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: stacked ? 'minmax(0, 1fr)' : `${cardWidth}px minmax(0, 1fr)`,
                  gap: `${gap}px`,
                  alignItems: 'start',
                }}
              >
                <div>
                  {boardFailed ? (
                    <ObjectCard
                      className="grid content-center"
                      style={{ height: `${cardHeight + 46}px` }}
                    >
                      <LoadFailed onRetry={retryAllFailed} />
                    </ObjectCard>
                  ) : (
                    <MonthBoard
                      ref={boardRef}
                      clock={rewind.button}
                      rewindDay={rewind.day}
                      state={state}
                      today={today}
                      view={view}
                      onViewChange={(next) => homeBoardViewChoice.set(next)}
                      selectedDay={rewind.day ?? selectedDay}
                      onSelectDay={(day) =>
                        rewinding ? rewind.move(day) : setSelectedDayByMonth({ month, day })
                      }
                      onOpenDay={(dateIso) => {
                        void navigate({
                          to: '/transactions',
                          search: {
                            startDate: dateIso,
                            endDate: dateIso,
                            owner: scope ?? undefined,
                          },
                        });
                      }}
                      onMonthChange={changeMonth}
                      scrubDay={rewinding ? null : scrubDay}
                      onScrubDay={setScrubDay}
                      cardHeight={cardHeight}
                      cardWidth={cardWidth}
                    />
                  )}
                </div>

                <HomeColumn
                  rewinding={rewinding}
                  state={state}
                  today={today}
                  scope={scope}
                  selectedDay={rewind.day ?? selectedDay}
                  cardHeight={cardHeight}
                  categories={categoriesQuery.data ?? []}
                  attentionItems={attentionItems}
                  accountsFailed={accountsQuery.isError}
                  reviewFailed={reviewCountQuery.isError || reviewQueueQuery.isError}
                  activityFailed={boardFailed}
                  onRetryAccounts={() => void accountsQuery.refetch()}
                  onRetryReview={() => {
                    void reviewCountQuery.refetch();
                    void reviewQueueQuery.refetch();
                  }}
                  reviewCount={reviewCountQuery.data ?? 0}
                  reviewItems={reviewQueueQuery.data ?? []}
                  newSinceVisit={
                    sinceQuery.isSuccess && sinceQuery.data.transactions > 0
                      ? sinceQuery.data.transactions
                      : null
                  }
                  transactions={monthTxQuery.data ?? []}
                />
              </div>
            </>
          )}
        </div>
      </Page>
      {/* Beside the page, so it stays at the foot of the panel while the page scrolls. */}
      {state.liveDay > 0 && <RewindBar state={shown} rewind={rewind} />}
    </>
  );
}
