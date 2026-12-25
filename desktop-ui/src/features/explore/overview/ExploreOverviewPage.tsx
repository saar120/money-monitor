import { todayInIsrael } from '@shared/dates';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { getRouteApi, Link } from '@tanstack/react-router';
import { Undo2 } from 'lucide-react';
import { useState } from 'react';
import { categoryQueries } from '@/api/categories';
import { summaryQueries } from '@/api/summary';
import { CategoryGlyph, CategoryMark } from '@/domain/CategoryMark';
import { neutralColor } from '@/domain/colors';
import { MonthComparison } from '@/domain/MonthComparison';
import { ScopeSelect } from '@/domain/ScopeSelect';
import { formatAmountParts, useFormat } from '@/i18n/format';
import { useLanguage } from '@/i18n/language';
import { useText } from '@/i18n/text';
import { cn } from '@/lib/cn';
import { monthPeriods, shiftMonth, thisMonth, type Month } from '@/lib/month';
import { ownerFilters } from '@/lib/owner';
import type { MonthAndOwner } from '@/lib/search-params';
import { Amount } from '@/ui/Amount';
import { ColumnChart, type ColumnItem } from '@/ui/charts/ColumnChart';
import { ShareBar } from '@/ui/charts/ShareBar';
import { Mark } from '@/ui/Mark';
import { MonthTitle } from '@/ui/MonthTitle';
import { Mosaic, type MosaicItem } from '@/ui/Mosaic';
import { Name } from '@/ui/Name';
import { Page } from '@/ui/Page';
import { RollingAmount } from '@/ui/RollingAmount';
import { LoadFailed } from '@/ui/Section';
import { SegmentedControl } from '@/ui/SegmentedControl';
import { Skeleton, SkeletonRow } from '@/ui/Skeleton';
import { useMonthSwipe } from '@/ui/use-month-swipe';
import { computeExploreOverview } from './model';
import { exploreTexts } from './texts';

const route = getRouteApi('/explore/');

const rowClass =
  'row-hover focus-ring -mx-3 grid h-11 grid-cols-[30px_minmax(96px,1.2fr)_minmax(64px,1fr)_44px_84px_104px] items-center gap-3 rounded-control px-3 max-[640px]:grid-cols-[30px_1fr_auto]';

function Share({ value }: { value: number }) {
  return <bdi dir="ltr">{value > 0 ? `${value}%` : '<1%'}</bdi>;
}

type ExploreTab = 'categories' | 'monthly' | 'cash-flow';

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
  const language = useLanguage();
  const queryClient = useQueryClient();
  const search = route.useSearch();
  const navigate = route.useNavigate();

  const today = todayInIsrael();
  const month: Month = search.month ?? thisMonth();
  const { owner } = search;
  const [instantRoll, setInstantRoll] = useState(false);

  const { current, previous } = monthPeriods(month, today);
  const whose = ownerFilters(owner);

  const categoriesQuery = useQuery(categoryQueries.all());
  const flowQuery = useQuery(
    summaryQueries.cashflowDetail({
      startDate: current.startDate,
      endDate: current.endDate,
      ...whose,
    }),
  );
  const prevFlowQuery = useQuery(
    summaryQueries.cashflowDetail({
      startDate: previous.startDate,
      endDate: previous.endDate,
      ...whose,
    }),
  );
  const historyQuery = useQuery(
    summaryQueries.byGroup('month', {
      expensesOnly: true,
      ...whose,
    }),
  );

  function updateSearch(changes: Partial<MonthAndOwner>) {
    void navigate({
      search: (existing) => ({ ...existing, ...changes }),
      replace: true,
      resetScroll: false,
    });
  }

  function changeMonth(next: Month, instant: boolean) {
    if (next === month) return;
    setInstantRoll(instant);
    updateSearch({ month: next === thisMonth() ? undefined : next });
  }

  function handleViewChange(tab: ExploreTab) {
    if (tab === 'monthly') {
      void navigate({
        to: '/explore/monthly-comparison',
        search: { month, owner },
      });
    } else if (tab === 'cash-flow') {
      void navigate({
        to: '/cash-flow',
        search: { month, owner },
      });
    }
  }

  const swipe = useMonthSwipe((delta) => changeMonth(shiftMonth(month, delta), false));

  const isLoading = flowQuery.isPending;
  const isFailed = flowQuery.isError || historyQuery.isError;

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
  const maxCategorySpent = spending[0]?.amount ?? 1;

  function showList() {
    document
      .getElementById('explore-categories-list')
      ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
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

  const shortMonthFormatter = new Intl.DateTimeFormat(language === 'he' ? 'he-IL' : 'en-US', {
    month: 'short',
    timeZone: 'UTC',
  });

  const columnData: ColumnItem[] = model.recentMonths.map((item) => {
    const shortLabel = shortMonthFormatter.format(new Date(`${item.month}-01T00:00:00Z`));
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
    <Page
      title={text.title}
      heading={<MonthTitle month={month} onChange={changeMonth} />}
      tabs={
        <SegmentedControl<ExploreTab>
          label={text.viewsLabel}
          size="md"
          value="categories"
          onChange={handleViewChange}
          options={[
            { value: 'categories', label: text.categoriesView },
            { value: 'monthly', label: text.monthlyView },
            { value: 'cash-flow', label: text.cashFlowView },
          ]}
        />
      }
      toolbar={
        <ScopeSelect
          value={owner}
          onChange={(next) => {
            setInstantRoll(false);
            updateSearch({ owner: next });
          }}
        />
      }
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
          <div>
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
                  data-explore-largest-change=""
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
              <div className="mt-6">
                <Mosaic
                  items={mosaicItems}
                  maxVisible={8}
                  className="h-[300px]"
                  onSelectOther={showList}
                />
              </div>
            )}

            {/* Two columns 2:1 below Mosaic */}
            <div className="mt-9 grid grid-cols-1 items-start gap-9 min-[960px]:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
              {/* Left column: Every category of the month */}
              <section id="explore-categories-list" aria-label={text.categoriesHeading}>
                <div className="mb-1 flex h-7 items-center justify-between gap-2">
                  <h2 className="text-body font-semibold text-ink">{text.categoriesHeading}</h2>
                  <Link
                    to="/categories"
                    className="focus-ring rounded-small text-small font-medium text-muted hover:text-ink"
                  >
                    {text.editCategories}
                  </Link>
                </div>

                {model.categories.length === 0 ? (
                  <p className="py-6 text-body text-muted">{text.noSpendingMonth}</p>
                ) : (
                  <div role="list" className="grid grid-cols-1">
                    {model.categories.map((row) => {
                      const received = row.amount < 0;
                      const changeAbs =
                        row.change !== null && Math.abs(row.change) >= 1
                          ? formatAmountParts(Math.abs(row.change), 'ILS', {
                              sign: 'never',
                              decimals: 0,
                            }).text
                          : null;

                      return (
                        <Link
                          key={row.id}
                          role="listitem"
                          to="/explore/category/$name"
                          params={{ name: row.id }}
                          search={{ month, owner }}
                          className={rowClass}
                        >
                          <CategoryMark
                            category={row.id}
                            label={row.label}
                            color={row.color}
                            size={30}
                          />

                          <Name className="text-body font-medium text-ink">{row.label}</Name>

                          <span className="max-[640px]:hidden">
                            {received ? (
                              <span className="text-small text-positive">{text.netReceived}</span>
                            ) : (
                              <ShareBar
                                value={row.amount}
                                max={maxCategorySpent}
                                color={row.color}
                                height={6}
                              />
                            )}
                          </span>

                          <span className="text-end text-small tabular-nums text-muted max-[640px]:hidden">
                            {received ? '' : <Share value={row.share} />}
                          </span>

                          <span
                            dir="ltr"
                            className={cn(
                              'text-end text-small font-medium whitespace-nowrap tabular-nums max-[640px]:hidden',
                              row.change !== null && row.change < 0
                                ? 'text-positive'
                                : 'text-muted',
                            )}
                          >
                            {changeAbs && row.change !== null
                              ? `${row.change > 0 ? '+' : '−'}${changeAbs}`
                              : ''}
                          </span>

                          <span className="text-end">
                            <Amount
                              value={Math.abs(row.amount)}
                              currency="ILS"
                              size="body"
                              sign={received ? 'always' : 'never'}
                              tone={received ? 'positive' : 'default'}
                            />
                          </span>
                        </Link>
                      );
                    })}

                    {model.refunded > 0 && (
                      <Link
                        role="listitem"
                        to="/transactions"
                        search={{ ...current, direction: 'income', owner }}
                        data-explore-refunded=""
                        className={rowClass}
                      >
                        <Mark color={neutralColor} icon={Undo2} size={30} />
                        <Name className="text-body font-medium text-ink">{text.refunded}</Name>
                        <span className="max-[640px]:hidden">
                          <ShareBar
                            value={model.refunded}
                            max={maxCategorySpent}
                            color={neutralColor}
                            height={6}
                          />
                        </span>
                        <span className="text-end text-small tabular-nums text-muted max-[640px]:hidden">
                          <Share value={model.refundedShare} />
                        </span>
                        <span className="max-[640px]:hidden" />
                        <span className="text-end">
                          <Amount value={model.refunded} currency="ILS" size="body" sign="never" />
                        </span>
                      </Link>
                    )}
                  </div>
                )}
              </section>

              {/* Right column: Last six months */}
              <section aria-label={text.lastSixMonths}>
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
    </Page>
  );
}
