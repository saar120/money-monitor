import type { Category } from '@/api/categories';
import type { CashflowDetailData, MonthSummaryItem } from '@/api/summary';
import { categoryColor } from '@/domain/colors';
import type { Comparison } from '@/domain/MonthComparison';
import { uncategorized } from '@/lib/category';
import { monthPeriods, type Month } from '@/lib/month';
import { spendingParts } from '@shared/spending';

export interface ExploreCategoryRow {
  readonly id: string;
  readonly label: string;
  readonly color: string;
  /** Charges less refunds. Below zero when more came back than was spent. */
  readonly amount: number;
  /** Share of the month's spending (`0..100`), `0` when more came back than was spent. */
  readonly share: number;
  /** Change against the previous period (`positive` = spent more, `negative` = spent less). */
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
  readonly spent: number;
  readonly comparison: Comparison | null;
  readonly categories: readonly ExploreCategoryRow[];
  /** The part of `spent` that came back: with it, the categories add up to `spent`. */
  readonly refunded: number;
  readonly refundedShare: number;
  readonly largestChange: ExploreLargestChange | null;
  /** Six latest months with spending, chronological (oldest -> newest) for L->R columns. */
  readonly recentMonths: readonly ExploreMonthBar[];
  readonly pageLight: { readonly first: string; readonly second?: string } | undefined;
}

function round2(value: number): number {
  const rounded = Math.round(value * 100) / 100;
  return Object.is(rounded, -0) ? 0 : rounded;
}

const emptyFlow: CashflowDetailData = {
  income: [],
  expenses: [],
  totalIncome: 0,
  totalExpenses: 0,
  surplus: 0,
};

export interface ExploreModelInput {
  readonly month: Month;
  readonly today: string;
  /** Undefined until it is here. */
  readonly flow: CashflowDetailData | undefined;
  readonly prevFlow: CashflowDetailData | undefined;
  readonly monthlyHistory: readonly MonthSummaryItem[];
  readonly categories: readonly Category[];
  readonly uncategorizedLabel: string;
}

export function computeExploreOverview(input: ExploreModelInput): ExploreOverviewModel {
  const { prevMonth, samePoint } = monthPeriods(input.month, input.today);
  const isFuture = input.month > input.today.slice(0, 7);
  const categoryLookup = new Map(input.categories.map((cat) => [cat.name, cat]));

  const { spent, categories: parts, refunded } = spendingParts(input.flow ?? emptyFlow);
  const previous = spendingParts(input.prevFlow ?? emptyFlow);
  // A month without any data is not a month without spending.
  const canCompare = !isFuture && (previous.spent > 0 || previous.income > 0);

  let comparison: Comparison | null = null;
  if (canCompare) {
    const diff = round2(spent - previous.spent);
    const kind = Math.abs(diff) < 1 ? 'same' : diff < 0 ? 'less' : 'more';
    comparison = { kind, delta: kind === 'same' ? 0 : Math.abs(diff), prevMonth, samePoint };
  }

  const labelFor = (id: string) =>
    id === uncategorized ? input.uncategorizedLabel : (categoryLookup.get(id)?.label ?? id);
  const colorFor = (id: string) => categoryColor(id, categoryLookup.get(id)?.color);
  const shareOf = (amount: number) =>
    spent > 0 ? Math.round((Math.max(0, amount) / spent) * 100) : 0;

  const spentByCategory = (source: typeof parts) =>
    new Map(source.map(({ category, amount }) => [category, Math.max(0, amount)]));
  const now = spentByCategory(parts);
  const then = spentByCategory(previous.categories);
  const changeOf = (id: string) => round2((now.get(id) ?? 0) - (then.get(id) ?? 0));

  const categories: ExploreCategoryRow[] = parts
    .map(({ category, amount }) => ({
      id: category,
      label: labelFor(category),
      color: colorFor(category),
      amount,
      share: shareOf(amount),
      change: canCompare ? changeOf(category) : null,
    }))
    .sort((a, b) => Math.abs(b.amount) - Math.abs(a.amount));

  // The biggest change of any category, also of one without spending this month.
  let largestChange: ExploreLargestChange | null = null;
  if (canCompare)
    for (const id of new Set([...now.keys(), ...then.keys()])) {
      const change = changeOf(id);
      if (Math.abs(change) < 1) continue;
      if (!largestChange || Math.abs(change) > Math.abs(largestChange.change))
        largestChange = { id, label: labelFor(id), color: colorFor(id), change };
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

  const [first, second] = parts.filter(({ amount }) => amount > 0);
  const pageLight = first && {
    first: colorFor(first.category),
    second: second && colorFor(second.category),
  };

  return {
    month: input.month,
    prevMonth,
    spent,
    comparison,
    categories,
    refunded,
    refundedShare: shareOf(refunded),
    largestChange,
    recentMonths,
    pageLight,
  };
}
