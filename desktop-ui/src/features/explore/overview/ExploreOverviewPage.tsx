import { ExplorePage } from '../ExplorePage';
import { CategoryList } from './CategoryList';
import { todayInIsrael } from '@shared/dates';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { getRouteApi, Link, useRouterState } from '@tanstack/react-router';
import { Undo2 } from 'lucide-react';
import { useState } from 'react';
import { categoryQueries } from '@/api/categories';
import { summaryQueries } from '@/api/summary';
import { CategoryGlyph, CategoryMark } from '@/domain/CategoryMark';
import { neutralColor } from '@/domain/colors';
import { MonthComparison } from '@/domain/MonthComparison';
import { formatAmountParts, useFormat } from '@/i18n/format';
import { useText } from '@/i18n/text';
import { cn } from '@/lib/cn';
import { monthPeriods, shiftMonth, thisMonth, type Month } from '@/lib/month';
import { prefersReducedMotion } from '@/lib/motion';
import { ownerFilters } from '@/lib/owner';
import type { MonthAndOwner } from '@/lib/search-params';
import { contextMenu } from '@/platform/context-menu';
import { ColumnChart, type ColumnItem } from '@/ui/charts/ColumnChart';
import { Mosaic, type MosaicItem } from '@/ui/Mosaic';
import { Page } from '@/ui/Page';
import { RollingAmount } from '@/ui/RollingAmount';
import { LoadFailed } from '@/ui/Section';
import { Skeleton, SkeletonRow } from '@/ui/Skeleton';
import { useMonthSwipe } from '@/ui/use-month-swipe';
import { computeExploreOverview } from './model';
import { exploreTexts } from './texts';
import { useCategoryMenu } from './use-category-menu';

const route = getRouteApi('/explore/');

function ExploreSkeleton() {
  return (
    <div aria-busy="true">
      <div className="flex flex-wrap items-end justify-between gap-6">
        <div className="grid gap-2">
          <Skeleton rounded="small" className="h-4 w-32" />
          <Skeleton rounded="control" className="h-[72px] w-72" />
          <Skeleton rounded="small" className="h-4 w-48" />
        </div>
        <Skeleton rounded="control" className="h-10 w-52" />
      </div>
      <Skeleton rounded="tile" className="mt-6 h-[300px] w-full" />
      <div className="mt-9 grid grid-cols-1 gap-9 min-[960px]:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <div className="grid gap-1">
          <Skeleton rounded="small" className="mb-2 h-5 w-32" />
          <SkeletonRow />
          <SkeletonRow />
          <SkeletonRow />
          <SkeletonRow />
          <SkeletonRow />
        </div>
        <div className="grid content-start gap-3">
          <Skeleton rounded="small" className="h-5 w-36" />
          <Skeleton rounded="tile" className="h-[220px] w-full" />
        </div>
      </div>
    </div>
  );
}

/** While the first data is still on its way. */
export function ExplorePending() {
  return (
    <Page title={useText(exploreTexts).title}>
      <ExploreSkeleton />
    </Page>
  );
}

export function ExploreOverviewPage() {
  const text = useText(exploreTexts);
  const format = useFormat();
  const queryClient = useQueryClient();
  const search = route.useSearch();
  const navigate = route.useNavigate();

  const today = todayInIsrael();
  const month: Month = search.month ?? thisMonth();
  const { owner } = search;
  const [instantRoll, setInstantRoll] = useState(false);
  // The month last asked for. It runs ahead of `month` while that one's figures load, so a
  // second press moves on from it.
  const asked = useRouterState({
    select: ({ location }) =>
      location.pathname === '/explore'
        ? ((location.search as MonthAndOwner).month ?? thisMonth())
        : month,
  });

  const { current, previous } = monthPeriods(month, today);
  const whose = ownerFilters(owner);

  const categoriesQuery = useQuery({ ...categoryQueries.all(), retryOnMount: false });
  const flowQuery = useQuery({
    ...summaryQueries.cashflowDetail({
      startDate: current.startDate,
      endDate: current.endDate,
      ...whose,
    }),
    retryOnMount: false,
  });
  const prevFlowQuery = useQuery({
    ...summaryQueries.cashflowDetail({
      startDate: previous.startDate,
      endDate: previous.endDate,
      ...whose,
    }),
    retryOnMount: false,
  });
  const historyQuery = useQuery({
    ...summaryQueries.byGroup('month', {
      endDate: today,
      expensesOnly: true,
      ...whose,
    }),
    retryOnMount: false,
  });

  function updateSearch(changes: Partial<MonthAndOwner>) {
    void navigate({
      search: (existing) => ({ ...existing, ...changes }),
      replace: true,
      resetScroll: false,
    });
  }

  function changeMonth(next: Month, instant: boolean) {
    if (next === asked) return;
    setInstantRoll(instant);
    updateSearch({ month: next === thisMonth() ? undefined : next });
  }

  const categoryMenu = useCategoryMenu(month, owner);

  const swipe = useMonthSwipe((delta) => changeMonth(shiftMonth(asked, delta), false));

  const isLoading =
    flowQuery.isPending ||
    historyQuery.isPending ||
    prevFlowQuery.isPending ||
    categoriesQuery.isPending;
  const isFailed =
    flowQuery.isError || historyQuery.isError || prevFlowQuery.isError || categoriesQuery.isError;

  const model = computeExploreOverview({
    month,
    today,
    flow: flowQuery.data,
    prevFlow: prevFlowQuery.data,
    monthlyHistory: historyQuery.data ?? [],
    categories: categoriesQuery.data ?? [],
    uncategorizedLabel: text.uncategorized,
  });

  const monthName = format.monthParts(month).month;

  const spending = model.categories.filter(({ amount }) => amount > 0);
  function showList() {
    document
      .getElementById('explore-categories-list')
      ?.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'start' });
  }

  const mosaicItems: MosaicItem[] = spending.map((cat) => ({
    id: cat.id,
    label: cat.label,
    value: cat.amount,
    color: cat.color,
    icon: <CategoryGlyph category={cat.id} label={cat.label} />,
    mark: <CategoryMark category={cat.id} label={cat.label} color={cat.color} size={30} />,
    onSelect: (event) => {
      event.preventDefault();
      void navigate({
        to: '/explore/category/$name',
        params: { name: cat.id },
        search: { month, owner },
      });
    },
  }));
  if (model.refunded > 0) {
    mosaicItems.push({
      id: '__refunded__',
      label: text.refunded,
      value: model.refunded,
      color: neutralColor,
      icon: <Undo2 />,
      onSelect: showList,
    });
  }

  const columnData: ColumnItem[] = model.recentMonths.map((item) => {
    const shortLabel = format.monthShort(item.month);
    return {
      label: shortLabel,
      value: item.spent,
      valueLabel: formatAmountParts(item.spent, 'ILS', { compact: true }).text,
      ariaValueText: `${format.month(item.month)}, ${format.amount(item.spent, 'ILS')}`,
    };
  });

  const selectedColumnIndex = model.recentMonths.findIndex((item) => item.month === month);

  const largestChipAmount = model.largestChange
    ? formatAmountParts(Math.abs(model.largestChange.change), 'ILS', {
        sign: 'never',
        decimals: 0,
      }).text
    : '';

  return (
    <ExplorePage
      tab="categories"
      month={asked}
      owner={owner}
      changeMonth={changeMonth}
      changeOwner={(next) => {
        setInstantRoll(false);
        updateSearch({ owner: next });
      }}
      light={isLoading || isFailed ? undefined : model.pageLight}
    >
      <div {...swipe} className="min-h-full">
        {isLoading ? (
          <ExploreSkeleton />
        ) : isFailed ? (
          <div>
            <LoadFailed onRetry={() => void queryClient.invalidateQueries()} />
          </div>
        ) : (
          <div data-overview={month} data-spent={model.spent}>
            <div id="chart-spending-by-category">
              {/* Hero + Largest change chip */}
              <div className="flex flex-wrap items-end justify-between gap-6">
                <div className="min-w-0">
                  <div className="text-body font-medium text-muted">{text.spentIn(monthName)}</div>
                  <div className="-ms-[3px]">
                    <RollingAmount
                      value={model.spent}
                      currency="ILS"
                      size="hero"
                      sign="never"
                      instant={instantRoll}
                    />
                  </div>
                  <div className="mt-1 min-h-5 text-body text-muted">
                    {model.comparison && <MonthComparison {...model.comparison} />}
                  </div>
                </div>

                {model.largestChange && (
                  <Link
                    to="/explore/category/$name"
                    params={{ name: model.largestChange.id }}
                    search={{ month, owner }}
                    data-explore-largest-change={model.largestChange.label}
                    data-change={model.largestChange.change}
                    className="press-scale focus-ring mb-1 inline-flex items-center gap-2.5 rounded-card bg-fill px-3 py-2 shadow-[inset_0_0_0_var(--hair)_var(--line)] hover:bg-press"
                  >
                    <CategoryMark
                      category={model.largestChange.id}
                      label={model.largestChange.label}
                      color={model.largestChange.color}
                      size={26}
                    />
                    <span className="text-body font-[550] text-ink">
                      <bdi>{model.largestChange.label}</bdi>
                    </span>
                    <span
                      className={cn(
                        'text-small font-[550] tabular-nums',
                        model.largestChange.change < 0 ? 'text-positive' : 'text-muted',
                      )}
                    >
                      {model.largestChange.change < 0
                        ? text.chipLess(largestChipAmount)
                        : text.chipMore(largestChipAmount)}
                    </span>
                  </Link>
                )}
              </div>

              {/* Full-width 300px Mosaic (up to 8 tiles, 9th+ folded into Other) */}
              {mosaicItems.length > 0 && (
                <div
                  className="mt-6"
                  onContextMenu={contextMenu((target) => {
                    const id = target.closest<HTMLElement>('[data-tile-id]')?.dataset.tileId;
                    const tile = spending.find((item) => item.id === id);
                    return tile ? categoryMenu(tile.id, tile.label) : [];
                  })}
                >
                  <Mosaic
                    items={mosaicItems}
                    maxVisible={8}
                    className="h-[300px]"
                    onSelectOther={showList}
                  />
                </div>
              )}
            </div>
            {/* Two columns 2:1 below Mosaic */}
            <div className="mt-9 grid grid-cols-1 items-start gap-9 min-[960px]:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
              {/* Left column: Every category of the month */}
              <CategoryList model={model} owner={owner} />
              {/* Right column: Last six months */}
              <section aria-label={text.lastSixMonths}>
                {model.recentMonths.map((item) => (
                  <span
                    key={item.month}
                    className="sr-only"
                    data-recent={item.month}
                    data-amount={-item.spent}
                  >
                    {format.month(item.month)} {format.amount(item.spent, 'ILS')}
                  </span>
                ))}
                <div className="mb-2 flex h-7 items-center justify-between gap-2">
                  <h2 className="text-body font-semibold text-ink">{text.lastSixMonths}</h2>
                  <Link
                    to="/explore/monthly-comparison"
                    search={{ month, owner }}
                    className="focus-ring rounded-small text-small font-medium text-muted hover:text-ink"
                  >
                    {text.compare}
                  </Link>
                </div>

                {columnData.length === 0 ? (
                  <p className="py-6 text-body text-muted">{text.noHistoryYet}</p>
                ) : (
                  <ColumnChart
                    data={columnData}
                    label={text.lastSixMonths}
                    selectedIndex={selectedColumnIndex >= 0 ? selectedColumnIndex : null}
                    height={232}
                    barMaxWidth={44}
                    radius={10}
                    chartKey="explore-six-months"
                    onSelect={(index) => {
                      const picked = model.recentMonths[index];
                      if (!picked) return;
                      void navigate({
                        to: '/explore/monthly-comparison',
                        search: { month: picked.month, owner },
                      });
                    }}
                  />
                )}
              </section>
            </div>
          </div>
        )}
      </div>
    </ExplorePage>
  );
}
