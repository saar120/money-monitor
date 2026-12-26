import type { HistorySearch } from './search';
import { todayInIsrael } from '@shared/dates';
import { useQueries, useQuery, type UseQueryResult } from '@tanstack/react-query';
import { getRouteApi, Link, useNavigate } from '@tanstack/react-router';
import { useState } from 'react';
import { categoryQueries } from '@/api/categories';
import { summaryQueries } from '@/api/summary';
import { MonthComparison } from '@/domain/MonthComparison';
import { useFormat } from '@/i18n/format';
import { useText } from '@/i18n/text';
import { monthPeriods, thisMonth } from '@/lib/month';
import { ownerFilters } from '@/lib/owner';
import { round2 } from '@/lib/round';
import { Amount } from '@/ui/Amount';
import { FlowColumns } from '@/ui/charts/FlowColumns';
import { StackedColumns } from '@/ui/charts/StackedColumns';
import { LoadFailed } from '@/ui/Section';
import { Diagram } from './Diagram';
import { ExplorePage } from './ExplorePage';
import { Loading, Range } from './History';
import { monthsEnding, stacks, totals } from './model';
import { CategoryList } from './overview/CategoryList';
import { computeExploreOverview } from './overview/model';
import { exploreTexts } from './overview/texts';
import { texts } from './texts';

const monthlyRoute = getRouteApi('/explore/monthly-comparison');
const flowRoute = getRouteApi('/cash-flow');
export function MonthlyPage() {
  return <PeriodPage search={monthlyRoute.useSearch()} cash={false} />;
}
export function CashPage() {
  return <PeriodPage search={flowRoute.useSearch()} cash />;
}
function PeriodPage({ search, cash }: { search: HistorySearch; cash: boolean }) {
  const text = useText(texts);
  const explore = useText(exploreTexts);
  const format = useFormat();
  const navigate = useNavigate();
  const [highlight, setHighlight] = useState<string | null>(null);
  const [preview, setPreview] = useState<number | null>(null);
  const today = todayInIsrael();
  const month = search.month ?? thisMonth();
  const owner = search.owner;
  const count = Number(search.range ?? 6);
  const end =
    search.end && month <= search.end && monthsEnding(search.end, count).includes(month)
      ? search.end
      : month;
  const months = monthsEnding(end, count);
  const selected = months.indexOf(month);
  const active = preview ?? selected;
  const shown = months[active] ?? month;
  const whose = ownerFilters(owner);
  const { prevMonth, samePoint, current } = monthPeriods(shown, today);
  const categories = useQuery({ ...categoryQueries.all(), enabled: !cash, retryOnMount: false });
  const history = useQueries({
    queries: months.map((key) => ({
      ...summaryQueries.cashflowDetail({ ...monthPeriods(key, today).current, ...whose }),
      retryOnMount: false,
    })),
  });
  const prior = useQuery({
    ...summaryQueries.cashflowDetail({ ...monthPeriods(month, today).previous, ...whose }),
    retryOnMount: false,
  });
  const queries: UseQueryResult[] = [prior];
  if (!cash) queries.push(categories);
  for (const query of history) queries.push(query);
  function update(changes: Partial<typeof search>) {
    setPreview(null);
    void navigate({
      to: cash ? '/cash-flow' : '/explore/monthly-comparison',
      search: { ...search, ...changes },
      replace: true,
      resetScroll: false,
    });
  }
  function select(index: number) {
    const next = months[index];
    if (next) update({ month: next, end: next === end ? undefined : end, diagram: undefined });
  }
  const models = months.map((key, index) =>
    computeExploreOverview({
      month: key,
      today,
      flow: history[index]?.data,
      prevFlow: index === selected ? prior.data : history[index - 1]?.data,
      monthlyHistory: [],
      categories: categories.data ?? [],
      uncategorizedLabel: explore.uncategorized,
    }),
  );
  const model = models[active] ?? models[selected];
  const data = models.map((item, index) => ({
    month: item.month,
    label: format.monthShort(item.month),
    spent: item.spent,
    income: history[index]?.data?.totalIncome ?? 0,
  }));
  const item = data[active] ?? data[selected];
  const period = totals(data);
  const left = item ? round2(item.income - item.spent) : 0;
  const change =
    preview === null &&
    prior.data &&
    (prior.data.totalExpenses || prior.data.totalIncome) &&
    shown <= thisMonth()
      ? round2(left - prior.data.totalIncome + prior.data.totalExpenses)
      : null;
  const title = format.monthParts(shown).month;
  const activity = {
    month: shown,
    owner,
    inclusion: 'included' as const,
    ...(samePoint ? current : {}),
  };
  return (
    <ExplorePage
      tab={cash ? 'cash-flow' : 'monthly'}
      month={month}
      owner={owner}
      changeMonth={(next) => update({ month: next, end: undefined, diagram: undefined })}
      changeOwner={(next) => update({ owner: next })}
      light={cash ? { first: 'var(--positive)', second: 'var(--accent)' } : model?.pageLight}
    >
      {queries.some((query) => query.isError) ? (
        <LoadFailed
          onRetry={() => {
            for (const query of queries) if (query.isError) void query.refetch();
          }}
        />
      ) : queries.some((query) => query.isPending) || !model || !item ? (
        <Loading />
      ) : (
        <div
          data-period={cash ? 'cash' : 'monthly'}
          data-month={shown}
          data-spent={item.spent}
          data-income={item.income}
          data-left={left}
          data-change={change}
        >
          <div id="chart-monthly-trend">
            <div className="flex flex-wrap items-end justify-between gap-6">
              <div>
                <h2 className="text-body font-medium text-muted">
                  {cash ? text.left(title) : explore.spentIn(title)}
                </h2>
                <Link
                  to="/transactions"
                  search={{ ...activity, direction: cash ? undefined : 'expense' }}
                >
                  <Amount
                    value={cash ? left : item.spent}
                    currency="ILS"
                    size="hero"
                    sign={cash ? 'always' : 'never'}
                  />
                </Link>
                <div className="min-h-5 text-body text-muted">
                  {cash
                    ? change !== null &&
                      (change === 0 ? (
                        text.same
                      ) : (
                        <>
                          <strong className={change > 0 ? 'text-positive' : 'text-ink'}>
                            {format.amount(Math.abs(change), 'ILS')}{' '}
                            {change > 0 ? text.better : text.worse}
                          </strong>{' '}
                          {samePoint ? text.point : text.than} {format.monthParts(prevMonth).month}
                        </>
                      ))
                    : model.comparison && <MonthComparison {...model.comparison} />}
                </div>
              </div>
              {cash && (
                <div className="flex gap-8">
                  {(['income', 'expense'] as const).map((direction) => (
                    <Link
                      key={direction}
                      to="/transactions"
                      search={{ ...activity, direction }}
                      className="grid text-body text-muted"
                    >
                      {direction === 'income' ? text.income : text.spent}
                      <Amount
                        size="sm"
                        value={direction === 'income' ? item.income : item.spent}
                        currency="ILS"
                      />
                    </Link>
                  ))}
                </div>
              )}
            </div>
            <div className="mt-6 flex flex-wrap items-center justify-between gap-4">
              <Range
                count={count}
                onChange={(size) => {
                  const next = monthsEnding(end, size).includes(month) ? month : end;
                  update({
                    range: size === 12 ? '12' : size === 3 ? '3' : '6',
                    month: next,
                    end: next === end ? undefined : end,
                    diagram: next === month ? search.diagram : undefined,
                  });
                }}
              />
              {cash && (
                <div
                  className="flex flex-wrap gap-5 text-small text-muted"
                  data-total={period.left}
                  data-average={period.averageLeft}
                  data-income={period.income}
                  data-spent={period.spent}
                >
                  {(
                    [
                      ['left', text.net],
                      ['averageLeft', text.average],
                      ['income', text.income],
                      ['spent', text.spent],
                    ] as const
                  ).map(([key, label]) => (
                    <div key={key}>
                      {label} <Amount currency="ILS" value={period[key]} />
                    </div>
                  ))}
                </div>
              )}
            </div>
            {cash ? (
              <FlowColumns
                height={280}
                label={explore.cashFlowView}
                data={data.map((row) => ({
                  ...row,
                  spending: row.spent,
                  ariaValueText: `${format.month(row.month)}, ${text.income} ${format.amount(row.income, 'ILS')}, ${text.spent} ${format.amount(row.spent, 'ILS')}`,
                }))}
                selectedIndex={selected}
                onSelect={select}
                onScrub={setPreview}
              />
            ) : (
              <StackedColumns
                height={320}
                labels={data.map((row) => row.label)}
                series={stacks(models, explore.refunded)}
                label={explore.monthlyView}
                selectedIndex={selected}
                onSelect={select}
                onScrub={setPreview}
                highlightedSeriesId={highlight}
                formatColumnValueText={(_index, total, label) =>
                  `${label} ${format.amount(total, 'ILS')}`
                }
              />
            )}
          </div>
          <div className="sr-only">
            {data.map((row, index) => (
              <button
                key={row.month}
                tabIndex={-1}
                data-column={row.month}
                data-income={row.income}
                data-spent={row.spent}
                onClick={() => select(index)}
              >
                {format.month(row.month)} {cash && format.amount(row.income, 'ILS')}{' '}
                {format.amount(row.spent, 'ILS')}
              </button>
            ))}
          </div>
          <div className="mt-7">
            {cash ? (
              <Diagram
                month={month}
                owner={owner}
                period={search.diagram}
                change={(diagram) => update({ diagram })}
              />
            ) : (
              <CategoryList model={model} owner={owner} highlight={setHighlight} />
            )}
          </div>
        </div>
      )}
    </ExplorePage>
  );
}
