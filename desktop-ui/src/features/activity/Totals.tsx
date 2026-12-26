import type { LedgerTotal } from '@shared/api/transactions';
import { spendingParts } from '@shared/spending';
import { useInfiniteQuery, useSuspenseQuery } from '@tanstack/react-query';
import { categoryQueries } from '@/api/categories';
import { summaryQueries } from '@/api/summary';
import { transactionQueries, type TransactionFilters } from '@/api/transactions';
import { CategoryGlyph, CategoryMark } from '@/domain/CategoryMark';
import { useText } from '@/i18n/text';
import { monthRange, thisMonth } from '@/lib/month';
import { cn } from '@/lib/cn';
import { ownerFilters } from '@/lib/owner';
import { Amount } from '@/ui/Amount';
import { Mosaic, type MosaicItem } from '@/ui/Mosaic';
import { Section } from '@/ui/Section';
import { Skeleton } from '@/ui/Skeleton';
import { topRailCategories } from './model';
import { hasDateRange, type ActivitySearch } from './search';
import { activityTexts } from './texts';

function orderedTotals(totals: LedgerTotal[] = []) {
  return [...totals].sort(
    (a, b) =>
      Number(b.currency === 'ILS') - Number(a.currency === 'ILS') ||
      a.currency.localeCompare(b.currency),
  );
}

interface HeaderTotalsProps {
  filters: TransactionFilters;
  /** The rail shows the same totals, on windows wide enough to have a rail (`Page`). */
  inRail: boolean;
}

/** Quiet per-currency totals in the page header, always matching the active filters. */
export function HeaderTotals({ filters, inRail }: HeaderTotalsProps) {
  const text = useText(activityTexts);
  const { data, isError } = useInfiniteQuery(transactionQueries.list(filters));
  if (isError) return null;

  const totals: LedgerTotal[] = orderedTotals(data?.pages.at(-1)?.totals);
  if (totals.length === 0) return null;

  return (
    <section
      aria-label={text.totals}
      className={cn('hidden items-center gap-5', inRail ? 'sm:max-[1120px]:flex' : 'sm:flex')}
    >
      {totals.map(({ currency, income, expense }) => (
        <dl key={currency} className="flex items-center gap-4 text-small">
          <div className="flex items-baseline gap-1.5">
            <dt className="text-muted">{text.includedIncome}</dt>
            <dd data-total={`income ${currency}`}>
              <Amount
                value={income}
                currency={currency}
                size="small"
                sign="never"
                tone={income > 0 ? 'positive' : 'muted'}
              />
            </dd>
          </div>
          <div className="flex items-baseline gap-1.5">
            <dt className="text-muted">{text.includedSpending}</dt>
            <dd data-total={`spent ${currency}`}>
              <Amount value={expense} currency={currency} size="small" sign="never" />
            </dd>
          </div>
          <div className="flex items-baseline gap-1.5 max-[960px]:hidden">
            <dt className="text-muted">{text.netCashFlow}</dt>
            <dd data-total={`net ${currency}`}>
              <Amount value={income - expense} currency={currency} size="small" sign="always" />
            </dd>
          </div>
        </dl>
      ))}
    </section>
  );
}

interface MonthInShortRailProps {
  filters: TransactionFilters;
  search: ActivitySearch;
  onSelectCategory: (category: string) => void;
}

/**
 * Shown in the 344px rail when no transaction is open: Spent, Income, Net for every currency,
 * and the top five categories as a small mosaic that filters the list.
 */
export function MonthInShortRail({ filters, search, onSelectCategory }: MonthInShortRailProps) {
  const text = useText(activityTexts);
  const { data, isPending, isError } = useInfiniteQuery(transactionQueries.list(filters));
  const totals: LedgerTotal[] = orderedTotals(data?.pages.at(-1)?.totals);

  const summaryDates = hasDateRange(search)
    ? { startDate: search.startDate, endDate: search.endDate }
    : monthRange(search.month ?? thisMonth());

  if (isError) return null;

  return (
    <div data-month-rail="" className="flex flex-col gap-6 px-3 py-2">
      <div className="grid grid-cols-1 gap-4">
        {isPending ? (
          <div className="grid gap-3">
            <Skeleton rounded="small" className="h-8 w-36" />
            <div className="grid grid-cols-2 gap-3">
              <Skeleton rounded="small" className="h-6 w-24" />
              <Skeleton rounded="small" className="h-6 w-24" />
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-5">
            {totals.map(({ currency, income, expense }, index) => {
              const net = income - expense;
              return (
                <div key={currency} className={index > 0 ? 'border-t border-line pt-4' : undefined}>
                  <div data-total={`spent ${currency}`}>
                    <div className="text-small text-muted">{text.spent}</div>
                    <Amount value={expense} currency={currency} size="md" sign="never" />
                  </div>
                  <dl className="mt-3 grid grid-cols-2 gap-3">
                    <div>
                      <dt className="text-small text-muted">{text.includedIncome}</dt>
                      <dd data-total={`income ${currency}`} className="mt-0.5">
                        <Amount
                          value={income}
                          currency={currency}
                          size="sm"
                          sign="never"
                          tone={income > 0 ? 'positive' : 'muted'}
                        />
                      </dd>
                    </div>
                    <div>
                      <dt className="text-small text-muted">{text.netCashFlow}</dt>
                      <dd className="mt-0.5">
                        <Amount
                          value={net}
                          currency={currency}
                          size="sm"
                          sign="always"
                          tone={net > 0 ? 'positive' : 'default'}
                        />
                      </dd>
                    </div>
                  </dl>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {totals.length > 0 && onlyNarrowedByCategory(search) && (
        <div className="border-t border-line pt-5">
          <h3 className="mb-3 text-small font-semibold text-muted">{text.topCategories}</h3>
          <Section
            shows={`${summaryDates.startDate ?? ''}:${summaryDates.endDate ?? ''}:${search.owner ?? ''}`}
            loading={<Skeleton rounded="tile" className="h-[208px] w-full" />}
          >
            <TopCategoriesMosaic
              startDate={summaryDates.startDate}
              endDate={summaryDates.endDate}
              owner={search.owner}
              activeCategory={search.category}
              onSelectCategory={onSelectCategory}
            />
          </Section>
        </div>
      )}
    </div>
  );
}

/** The mosaic is of everything in these dates, so other filters would make it disagree with the totals. */
function onlyNarrowedByCategory(search: ActivitySearch): boolean {
  const { search: words, account, accountType, status, direction, inclusion, review } = search;
  return ![words, account, accountType, status, direction, inclusion, review].some(Boolean);
}

function TopCategoriesMosaic({
  startDate,
  endDate,
  owner,
  activeCategory,
  onSelectCategory,
}: {
  startDate?: string;
  endDate?: string;
  owner?: ActivitySearch['owner'];
  activeCategory: string;
  onSelectCategory: (category: string) => void;
}) {
  const text = useText(activityTexts);
  const { data: flow } = useSuspenseQuery(
    summaryQueries.cashflowDetail({
      startDate,
      endDate,
      ...ownerFilters(owner),
    }),
  );
  const { data: categories } = useSuspenseQuery(categoryQueries.all());

  const parts = spendingParts(flow);
  const top = topRailCategories(parts, categories, text.uncategorized, parts.categories.length);

  if (top.length === 0) {
    return <p className="text-small text-muted">{text.noSpending}</p>;
  }

  const items: MosaicItem[] = top.map((cat) => ({
    id: cat.id,
    label: cat.label,
    value: cat.value,
    color: cat.color,
    icon: <CategoryGlyph category={cat.id} label={cat.label} />,
    mark: <CategoryMark category={cat.id} label={cat.label} color={cat.color} size={26} />,
    onSelect: () => onSelectCategory(activeCategory === cat.id ? '' : cat.id),
  }));

  return (
    <Mosaic items={items} maxVisible={5} ariaLabel={text.topCategories} className="h-[208px]" />
  );
}
