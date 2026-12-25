import type { Category } from '@/api/categories';
import type { CashflowItem, CategorySummaryItem, MonthSummaryItem } from '@/api/summary';
import { uncategorized } from '@/lib/category';
import { categoryColor } from '@/domain/colors';
import { monthPeriods, type Month } from '@/lib/month';

export interface ExploreCategoryRow {
  readonly id: string;
  readonly label: string;
  readonly color: string;
  /** Signed net amount from summary: negative = net spending, positive = net received. */
  readonly netAmount: number;
  /** Positive spending magnitude (`0` when net received). */
  readonly spent: number;
  readonly isNetReceived: boolean;
  /** Share of total net category spending (`0..100`), `0` for net received. */
  readonly share: number;
  /** Change in net spending vs previous period (`positive` = spent more, `negative` = spent less). */
  readonly change: number | null;
}

export interface ExploreLargestChange {
  readonly id: string;
  readonly label: string;
  readonly color: string;
  /** Positive = spent more, negative = spent less. */
  readonly change: number;
}

export interface ExploreMonthBar {
  readonly month: Month;
  /** Positive total spent (before refunds). */
  readonly spent: number;
}

export interface ExploreOverviewModel {
  readonly month: Month;
  readonly prevMonth: Month;
  readonly isFuture: boolean;
  readonly samePoint: boolean;
  readonly spent: number;
  readonly comparison: {
    readonly kind: 'more' | 'less' | 'same';
    readonly delta: number;
  } | null;
  readonly categories: readonly ExploreCategoryRow[];
  readonly spendingCategories: readonly ExploreCategoryRow[];
  readonly largestChange: ExploreLargestChange | null;
  /** Six latest months with spending, chronological (oldest -> newest) for L->R columns. */
  readonly recentMonths: readonly ExploreMonthBar[];
  readonly pageLight: { readonly first: string; readonly second?: string } | undefined;
}

function round2(value: number): number {
  const rounded = Math.round(value * 100) / 100;
  return Object.is(rounded, -0) ? 0 : rounded;
}

export interface ExploreModelInput {
  readonly month: Month;
  readonly today: string;
  readonly cashflow: readonly CashflowItem[];
  readonly prevCashflow: readonly CashflowItem[];
  readonly currentCategories: readonly CategorySummaryItem[];
  readonly prevCategories: readonly CategorySummaryItem[];
  readonly monthlyHistory: readonly MonthSummaryItem[];
  readonly categories: readonly Category[];
  readonly uncategorizedLabel: string;
}

export function computeExploreOverview(input: ExploreModelInput): ExploreOverviewModel {
  const { prevMonth, samePoint } = monthPeriods(input.month, input.today);
  const isFuture = input.month > input.today.slice(0, 7);
  const categoryLookup = new Map(input.categories.map((cat) => [cat.name, cat]));

  const currentFlow = input.cashflow.find((row) => row.month === input.month);
  const prevFlow = input.prevCashflow.find((row) => row.month === prevMonth);
  const spent = round2(currentFlow?.expense ?? 0);
  const prevSpent = round2(prevFlow?.expense ?? 0);

  let comparison: ExploreOverviewModel['comparison'] = null;
  // A month without any data is not a month without spending.
  if (!isFuture && prevFlow) {
    const diff = round2(spent - prevSpent);
    if (Math.abs(diff) < 1) {
      comparison = { kind: 'same', delta: 0 };
    } else if (diff < 0) {
      comparison = { kind: 'less', delta: round2(Math.abs(diff)) };
    } else {
      comparison = { kind: 'more', delta: diff };
    }
  }

  // Map previous net spending per category (net refund counts as 0 spending).
  const prevSpentByCat = new Map<string, number>();
  for (const item of input.prevCategories) {
    if (item.category === 'income') continue;
    prevSpentByCat.set(item.category, item.totalAmount < 0 ? round2(-item.totalAmount) : 0);
  }

  // Current categories (exclude income and zero net).
  const nonZeroCurrent = input.currentCategories.filter(
    (item) => item.category !== 'income' && Math.abs(item.totalAmount) >= 0.005,
  );

  // Sum of positive category net spending so shares add cleanly to 100%.
  const totalCategorySpending = round2(
    nonZeroCurrent
      .filter((item) => item.totalAmount < 0)
      .reduce((sum, item) => sum + Math.abs(item.totalAmount), 0),
  );

  const labelFor = (id: string) =>
    id === uncategorized ? input.uncategorizedLabel : (categoryLookup.get(id)?.label ?? id);
  const colorFor = (id: string) => categoryColor(id, categoryLookup.get(id)?.color);

  const categories: ExploreCategoryRow[] = nonZeroCurrent
    .map((item) => {
      const netAmount = round2(item.totalAmount);
      const isNetReceived = netAmount > 0;
      const catSpent = isNetReceived ? 0 : round2(-netAmount);
      const share =
        !isNetReceived && totalCategorySpending > 0
          ? Math.round((catSpent / totalCategorySpending) * 100)
          : 0;
      const prevCatSpent = prevSpentByCat.get(item.category) ?? 0;
      const hasPrevData = input.prevCategories.length > 0;
      const rawChange = round2(catSpent - prevCatSpent);
      const change = !isFuture && hasPrevData ? rawChange : null;

      return {
        id: item.category,
        label: labelFor(item.category),
        color: colorFor(item.category),
        netAmount,
        spent: catSpent,
        isNetReceived,
        share,
        change,
      };
    })
    .sort((a, b) => Math.abs(b.netAmount) - Math.abs(a.netAmount));

  const spendingCategories = categories
    .filter((row) => row.spent > 0)
    .sort((a, b) => b.spent - a.spent);

  // Largest category change (only when either month has categories and delta >= 1).
  let largestChange: ExploreLargestChange | null = null;
  if (!isFuture && (input.currentCategories.length > 0 || input.prevCategories.length > 0)) {
    const curSpentByCat = new Map<string, number>();
    for (const item of input.currentCategories) {
      if (item.category === 'income') continue;
      curSpentByCat.set(item.category, item.totalAmount < 0 ? round2(-item.totalAmount) : 0);
    }

    const allIds = new Set([...curSpentByCat.keys(), ...prevSpentByCat.keys()]);
    let best: ExploreLargestChange | null = null;
    for (const id of allIds) {
      const diff = round2((curSpentByCat.get(id) ?? 0) - (prevSpentByCat.get(id) ?? 0));
      if (Math.abs(diff) < 1) continue;
      if (!best || Math.abs(diff) > Math.abs(best.change)) {
        best = {
          id,
          label: labelFor(id),
          color: colorFor(id),
          change: diff,
        };
      }
    }
    largestChange = best;
  }

  // Last six months with spending, oldest to newest left-to-right.
  const recentMonths: ExploreMonthBar[] = input.monthlyHistory
    .filter((item) => Math.abs(item.totalAmount) > 0)
    .sort((a, b) => b.month.localeCompare(a.month))
    .slice(0, 6)
    .reverse()
    .map((item) => ({
      month: item.month,
      spent: round2(Math.abs(item.totalAmount)),
    }));

  const pageLight =
    spendingCategories.length > 0
      ? { first: spendingCategories[0]!.color, second: spendingCategories[1]?.color }
      : undefined;

  return {
    month: input.month,
    prevMonth,
    isFuture,
    samePoint,
    spent,
    comparison,
    categories,
    spendingCategories,
    largestChange,
    recentMonths,
    pageLight,
  };
}
