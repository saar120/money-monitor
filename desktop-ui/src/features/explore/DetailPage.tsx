import type { DetailSearch } from './search';
import { brandMark } from '@shared/brand-marks';
import { todayInIsrael } from '@shared/dates';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { getRouteApi, Link, useNavigate } from '@tanstack/react-router';
import { ChevronLeft } from 'lucide-react';
import { useEffect } from 'react';
import { categoryQueries } from '@/api/categories';
import type { Transaction } from '@/api/transactions';
import { CategoryMark } from '@/domain/CategoryMark';
import { categoryColor } from '@/domain/colors';
import { compareSpending } from '@/domain/comparison';
import { MerchantMark } from '@/domain/MerchantMark';
import { MonthComparison } from '@/domain/MonthComparison';
import { ScopeSelect } from '@/domain/ScopeSelect';
import { useMonthCommands } from '@/domain/commands';
import type { Pin } from '@/domain/pins';
import { PinButton } from '@/domain/pins-button';
import { usePinEntry } from '@/domain/pins-entry';
import { useFormat, formatAmountParts } from '@/i18n/format';
import { useText } from '@/i18n/text';
import { uncategorized } from '@/lib/category';
import { merchantName } from '@/lib/merchant';
import { monthPeriods, thisMonth } from '@/lib/month';
import { round2 } from '@/lib/round';
import { contextMenu } from '@/platform/context-menu';
import { Amount } from '@/ui/Amount';
import { ColumnChart } from '@/ui/charts/ColumnChart';
import { ShareBar } from '@/ui/charts/ShareBar';
import { MonthTitle } from '@/ui/MonthTitle';
import { Name } from '@/ui/Name';
import { Page } from '@/ui/Page';
import { LoadFailed } from '@/ui/Section';
import { categoryActivity } from './activity-link';
import { Range, Loading } from './History';
import { completedShekel, monthsEnding, netSpent } from './model';
import { exploreTexts } from './overview/texts';
import { detailQuery } from './queries';
import { texts } from './texts';

const categoryRoute = getRouteApi('/explore/category/$name');
const merchantRoute = getRouteApi('/explore/merchant/$name');
export function CategoryPage() {
  return (
    <DetailPage
      name={categoryRoute.useParams().name}
      search={categoryRoute.useSearch()}
      merchant={false}
    />
  );
}
export function MerchantPage() {
  return (
    <DetailPage name={merchantRoute.useParams().name} search={merchantRoute.useSearch()} merchant />
  );
}
const rowClass =
  'row-hover focus-ring -mx-3 flex h-11 items-center gap-3 rounded-control px-3 text-body';
function DetailPage({
  name,
  search,
  merchant,
}: {
  name: string;
  search: DetailSearch;
  merchant: boolean;
}) {
  const navigate = useNavigate();
  const text = useText(texts);
  const explore = useText(exploreTexts);
  const pinEntry = usePinEntry();
  const format = useFormat();
  const category = merchant ? search.category : name;
  const month = search.month ?? thisMonth();
  const owner = search.owner;
  const count = Number(search.range ?? 6);
  const months = monthsEnding(month, count);
  const today = todayInIsrael();
  const { previous, prevMonth, samePoint } = monthPeriods(month, today);
  const categories = useQuery({ ...categoryQueries.all(), retryOnMount: false });
  const query = useInfiniteQuery({ ...detailQuery(search, category), retryOnMount: false });
  const records = query.data?.pages.flatMap((page) => page.transactions) ?? [];
  const stalled =
    (query.data !== undefined &&
      !query.hasNextPage &&
      records.length < (query.data.pages[0]?.pagination.total ?? 0)) ||
    new Set(records.map((row) => row.id)).size !== records.length ||
    (query.hasNextPage && query.data?.pages.at(-1)?.transactions.length === 0);
  const { hasNextPage, isFetching, isError, fetchNextPage } = query;
  useEffect(() => {
    if (hasNextPage && !isFetching && !isError && !stalled) void fetchNextPage();
  }, [hasNextPage, isFetching, isError, stalled, fetchNextPage]);
  const matching = records.filter(
    (row) =>
      completedShekel(row) &&
      (!merchant || merchantName(row.description) === name) &&
      (row.chargedAmount < 0 ||
        (row.category && row.category !== 'income' && row.category !== uncategorized)),
  );
  const rows = matching
    .filter((row) => row.reportingDate.slice(0, 7) === month)
    .sort((a, b) => b.reportingDate.localeCompare(a.reportingDate));
  const selectedCategory = category ?? rows[0]?.category ?? uncategorized;
  const meta = categories.data?.find((item) => item.name === selectedCategory);
  const label =
    selectedCategory === uncategorized ? explore.uncategorized : (meta?.label ?? selectedCategory);
  const title = merchant ? name : label;
  const color =
    (merchant ? brandMark(name)?.color : undefined) ?? categoryColor(selectedCategory, meta?.color);
  const amount = netSpent(rows);
  const prior = netSpent(
    matching.filter(
      (row) =>
        row.reportingDate.slice(0, 7) === prevMonth &&
        row.reportingDate.slice(0, 10) <= previous.endDate,
    ),
  );
  const comparison =
    month > thisMonth() ? null : compareSpending(amount, prior, prevMonth, samePoint);
  const grouped = new Map<string, Transaction[]>();
  for (const row of rows) {
    const key = merchantName(row.description);
    const group = grouped.get(key) ?? [];
    group.push(row);
    grouped.set(key, group);
  }
  const merchants = [...grouped]
    .map(([key, group]) => ({ key, amount: netSpent(group), count: group.length }))
    .sort((a, b) => b.amount - a.amount);
  const history = months.map((key) => {
    const value = netSpent(matching.filter((row) => row.reportingDate.startsWith(key)));
    return {
      month: key,
      value,
      label: format.monthShort(key),
      valueLabel: formatAmountParts(value, 'ILS', { compact: true }).text,
      ariaValueText: `${format.month(key)}, ${format.amount(value, 'ILS')}`,
    };
  });
  function update(changes: Partial<typeof search>) {
    void navigate({
      to: merchant ? '/explore/merchant/$name' : '/explore/category/$name',
      params: { name },
      search: { ...search, ...changes },
      replace: true,
      resetScroll: false,
    });
  }
  const activity = categoryActivity(category ?? '', month, owner);
  useMonthCommands(month, (next) => update({ month: next }));
  const pin: Pin | null = merchant
    ? { kind: 'merchant', id: name, label: name, category: selectedCategory }
    : name === uncategorized
      ? null
      : { kind: 'category', id: name, label };
  function merchantMenu(key: string) {
    const merchantPage = {
      to: '/explore/merchant/$name',
      params: { name: key },
      search: { month, owner, category },
    } as const;
    return contextMenu(() => [
      { label: explore.open, run: () => void navigate(merchantPage) },
      {
        label: explore.showTransactions,
        run: () => void navigate({ to: '/transactions', search: { ...activity, search: key } }),
      },
      pinEntry({ kind: 'merchant', id: key, label: key, category }),
    ]);
  }
  return (
    <Page
      title={merchant ? text.merchant : text.category}
      light={{ first: color }}
      heading={
        <div className="flex items-center gap-4">
          {merchant && category ? (
            <Link
              data-up=""
              className="flex items-center text-muted"
              to="/explore/category/$name"
              params={{ name: category }}
              search={{ month, owner }}
            >
              <ChevronLeft className="rtl:rotate-180" size={16} />
              <bdi>{label}</bdi>
            </Link>
          ) : (
            <Link
              data-up=""
              className="flex items-center text-muted"
              to="/explore"
              search={{ month, owner }}
            >
              <ChevronLeft className="rtl:rotate-180" size={16} />
              {explore.title}
            </Link>
          )}
          <MonthTitle month={month} onChange={(next) => update({ month: next })} />
        </div>
      }
      toolbar={
        <>
          {pin && <PinButton pin={pin} />}
          <ScopeSelect value={owner} onChange={(next) => update({ owner: next })} />
        </>
      }
    >
      {query.isError || categories.isError || stalled ? (
        <LoadFailed
          onRetry={() => {
            void query.refetch();
            void categories.refetch();
          }}
        />
      ) : query.isPending || categories.isPending || hasNextPage ? (
        <Loading detail />
      ) : (
        <div
          data-detail={merchant ? 'merchant' : 'category'}
          data-month={month}
          data-name={title}
          data-amount={-amount}
          data-change={round2(amount - prior)}
        >
          <div className="flex flex-wrap items-end justify-between gap-6">
            <div className="min-w-0">
              <div className="flex items-center gap-4">
                {merchant ? (
                  <MerchantMark
                    description={name}
                    category={selectedCategory}
                    categoryColor={color}
                    size={52}
                  />
                ) : (
                  <CategoryMark category={name} label={label} color={color} size={52} />
                )}
                <h2 className="truncate text-xl font-semibold">
                  <bdi>{title}</bdi>
                </h2>
              </div>
              <Amount value={amount} currency="ILS" size="hero" />
              <div className="min-h-5 text-body text-muted">
                {comparison && <MonthComparison {...comparison} />}
              </div>
            </div>
            {merchant && rows.length > 0 && (
              <div className="flex flex-wrap items-end gap-6 text-body">
                <Link
                  className="flex items-center gap-2 rounded-control bg-fill px-3 py-2"
                  to="/explore/category/$name"
                  params={{ name: selectedCategory }}
                  search={{ month, owner }}
                >
                  <CategoryMark category={selectedCategory} label={label} color={color} size={22} />
                  <bdi>{label}</bdi>
                </Link>
                <div>
                  {text.transactions}
                  <div className="text-xl">{rows.length}</div>
                </div>
                <div>
                  {text.average}
                  <div>
                    <Amount value={round2(amount / rows.length)} currency="ILS" />
                  </div>
                </div>
              </div>
            )}
          </div>
          <section className="mt-6">
            <div className="flex justify-between">
              <h2 className="font-semibold">{text.history}</h2>
              <Range
                count={count}
                onChange={(value) =>
                  update({ range: value === 12 ? '12' : value === 3 ? '3' : '6' })
                }
              />
            </div>
            <ColumnChart
              label={text.history}
              color={color}
              selectedIndex={count - 1}
              data={history}
              onSelect={(index) => update({ month: months[index] })}
            />
            <div className="sr-only">
              {history.map((item) => (
                <button
                  key={item.month}
                  tabIndex={-1}
                  data-history={item.month}
                  data-amount={-item.value}
                  onClick={() => update({ month: item.month })}
                >
                  {item.ariaValueText}
                </button>
              ))}
            </div>
          </section>
          {rows.length === 0 ? (
            <p className="py-6 text-muted">{text.empty}</p>
          ) : (
            <div className={merchant ? 'mt-8' : 'mt-8 grid gap-10 min-[960px]:grid-cols-2'}>
              {!merchant && (
                <section className="min-w-0">
                  <h2 className="h-7 font-semibold">{text.merchants}</h2>
                  {merchants.slice(0, 8).map((item) => (
                    <Link
                      key={item.key}
                      onContextMenu={merchantMenu(item.key)}
                      data-merchant={item.key}
                      data-amount={-item.amount}
                      className={rowClass}
                      to="/explore/merchant/$name"
                      params={{ name: item.key }}
                      search={{ month, owner, category }}
                    >
                      <MerchantMark
                        description={item.key}
                        category={category}
                        categoryColor={color}
                      />
                      <Name className="flex-1">{item.key}</Name>
                      <span className="text-small text-muted">{text.times(item.count)}</span>
                      <span className="w-1/6">
                        {item.amount > 0 && (
                          <ShareBar
                            color={color}
                            value={item.amount}
                            max={merchants[0]?.amount ?? 1}
                            height={6}
                          />
                        )}
                      </span>
                      <Amount
                        value={Math.abs(item.amount)}
                        sign={item.amount < 0 ? 'always' : 'never'}
                        tone={item.amount < 0 ? 'positive' : 'default'}
                        currency="ILS"
                      />
                    </Link>
                  ))}
                </section>
              )}
              <section className="min-w-0">
                <div className="flex h-7 justify-between">
                  <h2 className="font-semibold">{text.transactions}</h2>
                  {!merchant && (
                    <Link
                      data-all=""
                      className="text-muted hover:text-ink"
                      to="/transactions"
                      search={activity}
                    >
                      {text.all(rows.length)}
                    </Link>
                  )}
                </div>
                {(merchant ? rows : rows.slice(0, 8)).map((row) => (
                  <Link
                    key={row.id}
                    data-purchase={row.description}
                    data-amount={row.chargedAmount}
                    className={rowClass}
                    to="/transactions"
                    search={{ ...activity, transactionId: row.id }}
                  >
                    <MerchantMark
                      description={row.description}
                      category={row.category}
                      categoryColor={color}
                    />
                    <Name className="flex-1">{row.description}</Name>
                    <span className="text-small text-muted">{format.date(row.reportingDate)}</span>
                    <Amount
                      value={Math.abs(row.chargedAmount)}
                      sign={row.chargedAmount > 0 ? 'always' : 'never'}
                      tone={row.chargedAmount > 0 ? 'positive' : 'default'}
                      currency={row.chargedCurrency}
                    />
                  </Link>
                ))}
              </section>
            </div>
          )}
        </div>
      )}
    </Page>
  );
}
