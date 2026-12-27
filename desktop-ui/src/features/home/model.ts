import type { HomeFinance } from '@shared/api/home';
import type { Account } from '@/api/accounts';
import type { BudgetProgress } from '@/api/budgets';
import type { Category } from '@/api/categories';
import type { Transaction } from '@/api/transactions';
import { categoryColor } from '@/domain/colors';
import { daysInMonth, type Month } from '@/lib/month';
import { round2 } from '@/lib/round';
import { isShekel } from '@shared/currency';
import { daysElapsedSince } from '@shared/dates';

export type MonthKind = 'past' | 'current' | 'future';

export interface HomeModelInput {
  readonly finance: HomeFinance | null;
  readonly month: Month;
  readonly today: string;
  readonly transactions: readonly Transaction[];
  readonly categories: readonly Category[];
}

export interface HomeCategorySlice {
  readonly id: string;
  readonly label: string;
  readonly value: number;
  readonly color: string;
}

export interface UpcomingChargeItem {
  readonly kind: 'salary' | 'pending' | 'bill';
  readonly id: string;
  readonly day: number;
  readonly date: string;
  readonly name: string;
  readonly amount: number;
  readonly currency: string;
  /** Its day has passed without a charge. */
  readonly late: boolean;
  readonly category: string | null;
  readonly categoryColor: string | null;
}

export interface HomeDayMark {
  readonly day: number;
  readonly date: string;
  readonly kind: 'spent' | 'upcoming';
  readonly description: string;
  readonly category: string | null;
  readonly categoryColor: string | null;
  /** Positive amount of the largest charge on this day. */
  readonly amount: number;
  readonly currency: string;
  /** Unscaled base diameter (26..46) from `10 + 10 log10(amount)`. */
  readonly baseSize: number;
  /** Number of expense/upcoming items on this day. */
  readonly count: number;
  /** Y-value on the Pace chart: cumulative posted cash flow. */
  readonly paceValue: number;
}

export interface PaceSeriesPoint {
  readonly day: number;
  readonly value: number;
}

export interface HomeDayFeedGroup {
  readonly day: number;
  readonly date: string;
  readonly transactions: readonly Transaction[];
  readonly upcoming: readonly UpcomingChargeItem[];
  /** Net signed sum in ILS of the whole day (`null` when there are no ILS items). */
  readonly totalIls: number | null;
  /** Rows of the day left out for lack of room. */
  readonly hidden: number;
}

export interface HomeModelState {
  readonly finance: HomeFinance | null;
  readonly month: Month;
  readonly monthKind: MonthKind;
  readonly daysTotal: number;
  /** Effective day being displayed (`1..daysTotal`, or `0` for a future month). */
  readonly day: number;
  /** Default live day for this month (`today` day for current, `daysTotal` for past, `0` for future). */
  readonly liveDay: number;
  readonly categories: readonly HomeCategorySlice[];
  readonly pageLight: { readonly first: string; readonly second?: string } | undefined;
  readonly dayMarks: readonly HomeDayMark[];
  /** Daily series for the active Pace line (`day = 0..day`). */
  readonly paceSeries: readonly PaceSeriesPoint[];
  readonly upcomingCharges: readonly UpcomingChargeItem[];
}

export interface AttentionItem {
  readonly id: string;
  readonly kind: 'budget-over' | 'budget-alert' | 'stale-account' | 'never-synced';
  readonly name: string;
  readonly amount?: number;
  readonly percent?: number;
  readonly days?: number;
  readonly tone: 'warning' | 'critical';
  readonly target: 'budgets' | 'accounts';
}

export function markBaseSize(amount: number): number {
  const positive = Math.max(1, Math.abs(amount));
  return Math.round(Math.max(26, Math.min(46, 10 + Math.log10(positive) * 10)));
}

export function getMonthKind(month: Month, today: string): MonthKind {
  const current = today.slice(0, 7);
  if (month < current) return 'past';
  if (month > current) return 'future';
  return 'current';
}

function dayOfIso(date: string): number {
  return Number(date.slice(8, 10));
}

function buildCategoryLookup(categories: readonly Category[]): Map<string, Category> {
  return new Map(categories.map((cat) => [cat.name, cat]));
}

export function computeHomeState(data: HomeModelInput, asOfDay?: number): HomeModelState {
  const daysTotal = daysInMonth(data.month);
  const monthKind = getMonthKind(data.month, data.today);
  const liveDay =
    monthKind === 'current'
      ? Math.min(daysTotal, Number(data.today.slice(8, 10)))
      : monthKind === 'past'
        ? daysTotal
        : 0;
  const day = asOfDay !== undefined ? Math.max(0, Math.min(daysTotal, asOfDay)) : liveDay;
  const isLiveDay = day === liveDay;

  const { finance } = data;
  const monthTransactions = data.transactions.filter((tx) =>
    tx.reportingDate.startsWith(data.month),
  );
  const categoryLookup = buildCategoryLookup(data.categories);
  const counted = monthTransactions.filter((tx) => {
    const txDay = dayOfIso(tx.reportingDate);
    return tx.status === 'completed' && !tx.ignored && txDay >= 1 && txDay <= day;
  });
  const expensesByDay = new Map<number, Transaction[]>();

  for (const tx of counted) {
    if (!isShekel(tx.chargedCurrency)) continue;
    const txDay = dayOfIso(tx.reportingDate);
    let list = expensesByDay.get(txDay);
    if (!list) {
      list = [];
      expensesByDay.set(txDay, list);
    }
    list.push(tx);
  }

  const categories: HomeCategorySlice[] = (
    (isLiveDay ? finance?.categories : finance?.daily[day]?.categories) ?? []
  )
    .filter(({ amount }) => amount > 0)
    .map(({ category, amount }) => {
      const cat = categoryLookup.get(category);
      return {
        id: category,
        label: cat?.label ?? category,
        value: amount,
        color: categoryColor(category, cat?.color),
      };
    });

  const pageLight =
    categories.length > 0
      ? { first: categories[0]!.color, second: categories[1]?.color }
      : undefined;

  const paceSeries = finance?.daily.slice(0, day + 1) ?? [];
  const upcomingCharges: UpcomingChargeItem[] = (finance?.upcoming ?? []).map((u, i) => ({
    ...u,
    id: 'up-' + String(i),
    day: dayOfIso(u.date),
    currency: 'ILS',
    amount: -u.amount,
    late: u.kind === 'bill' && u.date < data.today,
    categoryColor: categoryLookup.get(u.category ?? '')?.color ?? null,
  }));
  const dayMarks: HomeDayMark[] = [];
  for (let d = 1; d <= day; d++) {
    const list = expensesByDay.get(d);
    if (!list || list.length === 0) continue;
    list.sort((a, b) => Math.abs(b.chargedAmount) - Math.abs(a.chargedAmount) || a.id - b.id);
    const largest = list[0]!;
    const amount = round2(Math.abs(largest.chargedAmount));
    const cat = largest.category ? categoryLookup.get(largest.category) : undefined;
    dayMarks.push({
      day: d,
      date: `${data.month}-${String(d).padStart(2, '0')}`,
      kind: 'spent',
      description: largest.description,
      category: largest.category,
      categoryColor: cat?.color ?? null,
      amount,
      currency: largest.chargedCurrency,
      baseSize: markBaseSize(amount),
      count: list.length,
      paceValue: paceSeries[d]?.value ?? 0,
    });
  }

  // Coming charges by day. A day carries one mark, and what was spent wins it; a late charge has
  // no day any more, so it is only listed.
  const upcomingByDay = new Map<number, UpcomingChargeItem[]>();
  for (const item of upcomingCharges) {
    if (item.day < day || (item.day === day && expensesByDay.has(day))) continue;
    let list = upcomingByDay.get(item.day);
    if (!list) {
      list = [];
      upcomingByDay.set(item.day, list);
    }
    list.push(item);
  }
  const endPaceValue = paceSeries[paceSeries.length - 1]?.value ?? 0;
  for (const [d, list] of [...upcomingByDay.entries()].sort((a, b) => a[0] - b[0])) {
    const largest = list[0]!;
    dayMarks.push({
      day: d,
      date: largest.date,
      kind: 'upcoming',
      description: largest.name,
      category: largest.category,
      categoryColor: largest.categoryColor,
      amount: largest.amount,
      currency: largest.currency,
      baseSize: markBaseSize(Math.abs(largest.amount)),
      count: list.length,
      paceValue: finance?.forecast.findLast((pt) => pt.day === d)?.value ?? endPaceValue,
    });
  }

  return {
    month: data.month,
    monthKind,
    daysTotal,
    day,
    liveDay,
    finance,
    categories,
    pageLight,
    dayMarks,
    paceSeries,
    upcomingCharges,
  };
}

/**
 * Builds the right-column day activity feed.
 * - At rest (the live day): the latest days that have transactions, today first when it has any.
 * - A picked day: its transactions, or its expected charges when it is still to come.
 * - A picked day without either: one empty group.
 */
export function buildDayFeed(
  month: Month,
  transactions: readonly Transaction[],
  upcomingCharges: readonly UpcomingChargeItem[],
  selectedDay: number,
  liveDay: number,
): readonly HomeDayFeedGroup[] {
  const monthTxs = transactions.filter((tx) => tx.reportingDate.startsWith(month));

  const forDay = (d: number): Transaction[] =>
    monthTxs
      .filter((tx) => dayOfIso(tx.reportingDate) === d)
      .sort((a, b) => Math.abs(b.chargedAmount) - Math.abs(a.chargedAmount) || b.id - a.id);

  const sumIls = (txs: readonly Transaction[]): number | null => {
    // Pending rows are listed, but count in no figure until they are charged.
    const ils = txs.filter(
      (tx) => tx.status === 'completed' && isShekel(tx.chargedCurrency) && !tx.ignored,
    );
    if (ils.length === 0) return null;
    return round2(ils.reduce((sum, tx) => sum + tx.chargedAmount, 0));
  };

  // At rest: the latest days with transactions, today first when it has any.
  if (selectedDay === liveDay || selectedDay === 0) {
    const byDay = new Map<number, Transaction[]>();
    for (const tx of monthTxs) {
      const d = dayOfIso(tx.reportingDate);
      if (liveDay > 0 && d > liveDay) continue;
      let list = byDay.get(d);
      if (!list) {
        list = [];
        byDay.set(d, list);
      }
      list.push(tx);
    }

    const days = [...byDay.keys()].sort((a, b) => b - a);
    if (days.length > 0) {
      return days.slice(0, 4).map((d) => {
        const txs = byDay
          .get(d)!
          .sort((a, b) => Math.abs(b.chargedAmount) - Math.abs(a.chargedAmount) || b.id - a.id);
        return {
          day: d,
          date: `${month}-${String(d).padStart(2, '0')}`,
          transactions: txs,
          upcoming: [],
          totalIls: sumIls(txs),
          hidden: 0,
        };
      });
    }
  }

  if (selectedDay > 0) {
    const txs = forDay(selectedDay);
    if (txs.length > 0) {
      return [
        {
          day: selectedDay,
          date: `${month}-${String(selectedDay).padStart(2, '0')}`,
          transactions: txs,
          upcoming: [],
          totalIls: sumIls(txs),
          hidden: 0,
        },
      ];
    }

    const upcoming = upcomingCharges.filter((item) => item.day === selectedDay);
    if (upcoming.length > 0) {
      const ils = upcoming.filter((item) => item.currency === 'ILS');
      const totalIls =
        ils.length > 0 ? round2(-ils.reduce((sum, item) => sum + item.amount, 0)) : null;
      return [
        {
          day: selectedDay,
          date: `${month}-${String(selectedDay).padStart(2, '0')}`,
          transactions: [],
          upcoming,
          totalIls,
          hidden: 0,
        },
      ];
    }
  }

  if (selectedDay > 0) {
    return [
      {
        day: selectedDay,
        date: `${month}-${String(selectedDay).padStart(2, '0')}`,
        transactions: [],
        upcoming: [],
        totalIls: null,
        hidden: 0,
      },
    ];
  }

  return [];
}

/** As many days and rows as fit in the height of `rows` rows; every day but the first adds a heading. */
export function fitFeed(
  groups: readonly HomeDayFeedGroup[],
  rows: number,
): readonly HomeDayFeedGroup[] {
  const headingRows = 0.85;
  const shown: HomeDayFeedGroup[] = [];
  let room = rows;
  for (const group of groups) {
    if (shown.length > 0) room -= headingRows;
    const count = Math.floor(room);
    if (shown.length > 0 && count < 1) break;
    const transactions = group.transactions.slice(0, count);
    const upcoming = group.upcoming.slice(0, count);
    const visible = transactions.length + upcoming.length;
    const hidden = group.transactions.length + group.upcoming.length - visible;
    shown.push({ ...group, transactions, upcoming, hidden });
    room -= visible;
    if (hidden > 0) break;
  }
  return shown;
}

/**
 * Attention rows for the right column: over/alerted monthly budgets and stale accounts.
 */
export function buildAttentionItems(
  budgets: readonly BudgetProgress[],
  accounts: readonly Account[],
): readonly AttentionItem[] {
  const items: AttentionItem[] = [];

  for (const item of budgets) {
    if (!item.budget.isActive || item.budget.period !== 'monthly') continue;
    if (item.isOverBudget) {
      items.push({
        id: `budget-over-${item.budget.id}`,
        kind: 'budget-over',
        name: item.budget.name,
        amount: round2(item.spent - item.budget.amount),
        tone: 'critical',
        target: 'budgets',
      });
    } else if (item.isAlertTriggered) {
      items.push({
        id: `budget-alert-${item.budget.id}`,
        kind: 'budget-alert',
        name: item.budget.name,
        percent: Math.round(item.percentage),
        tone: 'warning',
        target: 'budgets',
      });
    }
  }

  for (const account of accounts) {
    if (!account.isActive || account.stalenessDays == null) continue;
    if (!account.lastScrapedAt) {
      items.push({
        id: `account-never-${account.id}`,
        kind: 'never-synced',
        name: account.displayName,
        tone: 'warning',
        target: 'accounts',
      });
    } else {
      const days = daysElapsedSince(account.lastScrapedAt);
      if (days >= account.stalenessDays) {
        items.push({
          id: `account-stale-${account.id}`,
          kind: 'stale-account',
          name: account.displayName,
          days,
          tone: 'warning',
          target: 'accounts',
        });
      }
    }
  }

  return items;
}
