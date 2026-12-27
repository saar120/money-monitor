import { isShekel } from '../../../src/shared/currency.ts';
import { flowOf, spendingParts } from './spending-parts.ts';
import {
  calendarHeadline,
  chargesInMonth,
  isLate,
  shiftMonth,
} from '../../../src/shared/subscription-calendar.ts';
import { phoneMarkSize } from './calendar-layout.ts';
import type { PaceDayMarkInput, PaceHeroMode, PaceSeriesPoint } from './pace-geometry.ts';
import { fixtureCategoryKey } from '../translations.ts';
import type { HomeData, Transaction } from '../fixtures.ts';
import type { RecurringPayment } from '../mobile-api.ts';

export type MonthKind = 'past' | 'current' | 'future';

export interface HomeCategoryItem {
  readonly id: string;
  readonly label: string;
  readonly value: number;
  readonly color: string;
  readonly categoryKey: string;
}

export interface HomeUpcomingItem {
  readonly id: string;
  readonly day: number;
  readonly date: string;
  readonly name: string;
  readonly amount: number;
  readonly currencyCode: string;
  readonly late: boolean;
  readonly category: string | null;
  readonly categoryColor: string | null;
  readonly payment?: RecurringPayment;
  readonly kind?: 'salary' | 'pending' | 'bill';
}

export interface HomeDayMark extends PaceDayMarkInput {
  readonly date: string;
  readonly description: string;
  readonly category: string | null;
  readonly categoryColor: string | null;
  readonly currencyCode: string;
  readonly baseSize: number;
  readonly count: number;
}

export interface HomeAttentionEntry {
  readonly id: string;
  readonly kind: 'review' | 'budget-over' | 'budget-watch' | 'stale-account' | 'savings';
  readonly tone: 'default' | 'warning' | 'critical';
  readonly name?: string;
  readonly count?: number;
  readonly amount?: number;
}

export interface HomeDayFeed {
  readonly day: number;
  readonly date: string;
  readonly transactions: readonly Transaction[];
  readonly upcoming: readonly HomeUpcomingItem[];
  readonly totalIls: number | null;
}

export interface HomeComparison {
  readonly kind: 'more' | 'less' | 'same';
  readonly delta: number;
  readonly prevMonth: string;
  readonly samePoint: boolean;
}

export interface HomeModel {
  readonly finance?: HomeData['homeFinance'];
  readonly monthKey: string;
  readonly monthKind: MonthKind;
  readonly today: string;
  readonly daysTotal: number;
  readonly liveDay: number;
  readonly heroMode: PaceHeroMode;
  readonly heroValue: number;
  readonly budgetsPlanned: number;
  readonly budgetsLeft: number;
  readonly isOverBudget: boolean;
  readonly perDay: number | null;
  readonly endOfMonthDate: string;
  readonly spent: number;
  readonly income: number;
  readonly leftOver: number;
  readonly stillComing: number;
  readonly comparison: HomeComparison | null;
  readonly categories: readonly HomeCategoryItem[];
  readonly refunded: number;
  readonly pageLight: { readonly first: string; readonly second?: string } | undefined;
  readonly dayMarks: readonly HomeDayMark[];
  readonly paceSeries: readonly PaceSeriesPoint[];
  readonly prevPaceSeries: readonly PaceSeriesPoint[];
  readonly upcomingCharges: readonly HomeUpcomingItem[];
  readonly attention: readonly HomeAttentionEntry[];
  readonly reviewMarks: readonly {
    readonly name: string;
    readonly category: string | null;
    readonly categoryColor: string | null;
  }[];
  readonly owners: readonly string[];
}

export interface ComputePhoneHomeInput {
  readonly overview: HomeData;
  /** The real current date from the latest overview (e.g. `2026-09-07`). */
  readonly today: string;
  /** `null` means Everyone (whole household). */
  readonly scope: string | null;
  readonly transactions: readonly Transaction[];
  readonly recurring: readonly RecurringPayment[];
}

function round2(value: number): number {
  const rounded = Math.round(value * 100) / 100;
  return Object.is(rounded, -0) ? 0 : rounded;
}

export function daysInMonth(monthKey: string): number {
  const year = Number(monthKey.slice(0, 4));
  const month = Number(monthKey.slice(5, 7));
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function dayOfDate(date: string): number {
  return Number(date.slice(8, 10));
}

function txDate(tx: Transaction): string {
  return tx.effectiveDate || tx.occurredAt.slice(0, 10);
}

export function getMonthKind(monthKey: string, today: string): MonthKind {
  const currentMonth = today.slice(0, 7);
  if (monthKey < currentMonth) return 'past';
  if (monthKey > currentMonth) return 'future';
  return 'current';
}

function buildCategoryColorMap(overview: HomeData): Map<string, string> {
  const map = new Map<string, string>();
  for (const cat of overview.categories) {
    map.set(cat.name.toLowerCase(), cat.color);
  }
  // Fallback vivid defaults for categories that may appear in transactions or subscriptions
  // even when not in the overview top-categories array.
  const defaults: Record<string, string> = {
    housing: '#4f7cff',
    groceries: '#22b573',
    dining: '#ff7a45',
    transport: '#19b5d8',
    shopping: '#f2528d',
    utilities: '#f5b301',
    health: '#14b8a6',
    subscriptions: '#6d5ef5',
    travel: '#a45cf0',
    entertainment: '#ff8fc4',
    transfer: '#8a9099',
  };
  for (const [key, color] of Object.entries(defaults)) {
    if (!map.has(key)) map.set(key, color);
  }
  return map;
}

export function categoryColorFor(
  category: string | null | undefined,
  colorMap: ReadonlyMap<string, string>,
): string | null {
  if (!category) return null;
  const direct = colorMap.get(category.toLowerCase());
  if (direct) return direct;
  const canonical = fixtureCategoryKey(category);
  return colorMap.get(canonical.toLowerCase()) ?? null;
}

export const budgetLabelKey = (over: boolean) =>
  over ? ('overBudgets' as const) : ('leftInBudgets' as const);

/** What the budgets have left: the one headline of Home and of the Budgets page. */
export function budgetHeadline(
  budgets: readonly { limit: number; remaining: number }[],
  monthKey: string,
  today: string,
) {
  const planned = round2(budgets.reduce((sum, b) => sum + b.limit, 0));
  const left = round2(budgets.reduce((sum, b) => sum + b.remaining, 0));
  const over = budgets.length > 0 && left < 0;
  const monthKind = getMonthKind(monthKey, today);
  const days = daysInMonth(monthKey);
  const daysAfterToday =
    monthKind === 'current'
      ? Math.max(0, days - dayOfDate(today))
      : monthKind === 'future'
        ? days
        : 0;
  return {
    planned,
    left,
    over,
    monthKind,
    labelKey: budgetLabelKey(over),
    perDay: left > 0 && daysAfterToday > 0 ? Math.floor(left / daysAfterToday) : null,
    endOfMonthDate: `${monthKey}-${String(days).padStart(2, '0')}`,
  };
}

/**
 * Pure model for the iPhone Home screen.
 * Mirrors the desktop Home rules (`3-screens-desktop.md`, `desktop-ui/src/features/home/model.ts`):
 * - Hero is "Left in budgets" (or "Over budgets") for current/future months when scope is Everyone
 *   and monthly budgets exist; otherwise "Spent in <month>".
 * - Shekel totals never mix non-ILS currencies (`isShekel`).
 * - Spending parts and refunds use `spendingParts` / `flowOf` from `src/shared/spending.ts`.
 * - Still coming and late charges use `calendarHeadline`, `chargesInMonth`, `isLate` from
 *   `src/shared/subscription-calendar.ts`.
 * - Pace series last point ALWAYS equals `heroValue`.
 */
export function computePhoneHomeModel(input: ComputePhoneHomeInput): HomeModel {
  const { overview, today, scope, transactions, recurring } = input;
  const monthKey = overview.monthKey;
  const daysTotal = daysInMonth(monthKey);
  const monthKind = getMonthKind(monthKey, today);
  const liveDay =
    monthKind === 'current'
      ? Math.min(daysTotal, dayOfDate(today))
      : monthKind === 'past'
        ? daysTotal
        : 0;
  const endOfMonthDate = `${monthKey}-${String(daysTotal).padStart(2, '0')}`;
  const colorMap = buildCategoryColorMap(overview);

  const monthTransactions = transactions.filter((tx) => txDate(tx).startsWith(monthKey));
  const ownersSet = new Set<string>();
  for (const tx of monthTransactions) {
    if (tx.owner) ownersSet.add(tx.owner);
  }
  const owners = [...ownersSet].sort((a, b) => a.localeCompare(b));

  const scopedTransactions = scope
    ? monthTransactions.filter((tx) => tx.owner === scope)
    : monthTransactions;

  const countedTransactions = scopedTransactions.filter((tx) => {
    const d = dayOfDate(txDate(tx));
    return tx.included && d >= 1 && d <= liveDay;
  });

  // Compute spending/income/categories via shared `spendingParts` & `flowOf`.
  const txFlow = flowOf(
    countedTransactions.map((tx) => ({
      category: tx.category || null,
      chargedAmount: tx.amount,
      chargedCurrency: tx.currencyCode ?? overview.currencyCode,
      ignored: !tx.included,
    })),
  );
  const txParts = spendingParts(txFlow);

  // When scoped to a single owner, derive totals from their transactions; for Everyone, use
  // the authoritative Mac overview totals and reconcile category refunds via `spendingParts`.
  const spent = scope ? txParts.spent : round2(overview.spent);
  const income = scope ? txParts.income : round2(overview.income);
  const leftOver = round2(income - spent);

  const overviewExpenses = overview.categories
    .filter((c) => c.spent > 0)
    .map((c) => ({ category: c.name, amount: c.spent }));
  const overviewRefunds = overview.categories
    .filter((c) => c.spent < 0)
    .map((c) => ({ category: c.name, amount: Math.abs(c.spent) }));
  const overviewParts = spendingParts({
    expenses: overviewExpenses,
    income: overviewRefunds,
    totalExpenses: overview.spent,
    totalIncome: overview.income,
  });

  const finance = scope ? undefined : overview.homeFinance;
  const activeParts = scope ? txParts : overviewParts;
  const categories: HomeCategoryItem[] = (finance?.categories ?? activeParts.categories)
    .filter((entry) => entry.amount > 0)
    .map((entry) => ({
      id: entry.category,
      label: entry.category,
      value: entry.amount,
      color: categoryColorFor(entry.category, colorMap) ?? '#68707c',
      categoryKey: entry.category,
    }));
  const { refunded } = activeParts;

  // Budgets left from the budget numbers the phone already gets.
  const hasBudgets = overview.budgets.length > 0;
  const headline = budgetHeadline(overview.budgets, monthKey, today);
  const { planned: budgetsPlanned, left: budgetsLeft, over: isOverBudget } = headline;
  const heroMode: PaceHeroMode =
    monthKind !== 'past' && scope === null && hasBudgets ? 'left' : 'spent';
  const heroValue = heroMode === 'left' ? budgetsLeft : spent;

  const perDay = heroMode === 'left' ? headline.perDay : null;

  // Comparison against previous month (only for Everyone where overview provides previousSpent).
  const prevMonth = shiftMonth(monthKey, -1);
  let comparison: HomeComparison | null = null;
  if (monthKind !== 'future' && scope === null && overview.previousSpent > 0) {
    const diff = round2(spent - overview.previousSpent);
    const samePoint = monthKind === 'current';
    if (Math.abs(diff) < 1) {
      comparison = { kind: 'same', delta: 0, prevMonth, samePoint };
    } else if (diff < 0) {
      comparison = { kind: 'less', delta: round2(Math.abs(diff)), prevMonth, samePoint };
    } else {
      comparison = { kind: 'more', delta: diff, prevMonth, samePoint };
    }
  }

  // Upcoming / still coming charges via shared `subscription-calendar.ts` (late charges first).
  const upcomingCharges: HomeUpcomingItem[] =
    monthKind === 'past'
      ? []
      : chargesInMonth(recurring, monthKey)
          .filter((entry) => entry.status === 'expected')
          .map(({ payment, date, amount, status }) => ({
            id: `${payment.accountId}-${payment.merchantKey}-${date}`,
            day: dayOfDate(date),
            date,
            name: payment.name,
            amount,
            currencyCode: payment.currencyCode,
            late: isLate({ date, status }, today),
            category: payment.category ?? null,
            categoryColor: categoryColorFor(payment.category, colorMap),
            payment,
          }))
          .sort(
            (a, b) =>
              Number(b.late) - Number(a.late) ||
              a.day - b.day ||
              b.amount - a.amount ||
              a.name.localeCompare(b.name),
          );

  const stillComing =
    monthKind === 'past'
      ? 0
      : round2(
          calendarHeadline(recurring, monthKey, today)
            .totals.filter((total) => isShekel(total.currencyCode))
            .reduce((sum, total) => sum + total.amount, 0),
        );

  // Daily expenses grouped by day for calendar stickers & daily spend shape.
  const expensesByDay = new Map<number, Transaction[]>();
  const dailyTxSpend = Array.from({ length: liveDay + 1 }, () => 0);
  for (const tx of countedTransactions) {
    if (tx.pending || (tx.amount >= 0 && !finance)) continue;
    const d = dayOfDate(txDate(tx));
    let list = expensesByDay.get(d);
    if (!list) {
      list = [];
      expensesByDay.set(d, list);
    }
    list.push(tx);
    if (tx.amount < 0 && isShekel(tx.currencyCode ?? overview.currencyCode)) {
      dailyTxSpend[d] = (dailyTxSpend[d] ?? 0) + Math.abs(tx.amount);
    }
  }

  // Build daily cumulative curve for Pace (`0..liveDay`) whose last point ALWAYS equals `heroValue`.
  const paceSeries: PaceSeriesPoint[] = [];
  const prevPaceSeries: PaceSeriesPoint[] = [];

  if (!finance && liveDay > 0 && (spent > 0 || heroMode === 'left')) {
    const rawCum: number[] = [0];
    const trendByDay = new Map<number, { current: number; previous: number }>();
    for (const pt of overview.trend) {
      if (pt.day >= 1 && pt.day <= liveDay) {
        trendByDay.set(pt.day, { current: pt.current, previous: pt.previous });
      }
    }

    const totalTxSpend = dailyTxSpend.reduce((sum, val) => sum + val, 0);
    if (totalTxSpend > 0) {
      let running = 0;
      for (let d = 1; d <= liveDay; d++) {
        running += dailyTxSpend[d] ?? 0;
        rawCum.push(running);
      }
    } else if (trendByDay.size > 0) {
      let lastKnown = 0;
      for (let d = 1; d <= liveDay; d++) {
        const pt = trendByDay.get(d);
        if (pt) lastKnown = pt.current;
        rawCum.push(lastKnown);
      }
    } else {
      for (let d = 1; d <= liveDay; d++) rawCum.push(0);
    }

    const rawEnd = rawCum[liveDay] ?? 0;
    const targetDrop = heroMode === 'left' ? round2(budgetsPlanned - budgetsLeft) : spent;

    for (let d = 0; d <= liveDay; d++) {
      const ratio =
        d === 0 ? 0 : d === liveDay ? 1 : rawEnd > 0 ? (rawCum[d] ?? 0) / rawEnd : d / liveDay;
      const value =
        heroMode === 'left'
          ? d === liveDay
            ? budgetsLeft
            : round2(budgetsPlanned - targetDrop * ratio)
          : d === liveDay
            ? spent
            : round2(spent * ratio);
      paceSeries.push({ day: d, value });
    }

    // Previous month ghost line in Spent mode when overview provides previous trend.
    if (heroMode === 'spent' && overview.previousSpent > 0 && overview.trend.length >= 2) {
      prevPaceSeries.push({ day: 0, value: 0 });
      for (const pt of overview.trend) {
        if (pt.day >= 1 && pt.day <= daysTotal) {
          prevPaceSeries.push({ day: pt.day, value: round2(pt.previous) });
        }
      }
    }
  }

  // Day marks: largest purchase per spent day + future expected charges (late charges excluded).
  if (finance) {
    paceSeries.splice(0, paceSeries.length, ...finance.daily);
    prevPaceSeries.length = 0;
    upcomingCharges.splice(
      0,
      upcomingCharges.length,
      ...finance.upcoming.map((u, i) => ({
        ...u,
        id: 'up-' + i,
        day: dayOfDate(u.date),
        currencyCode: 'ILS',
        amount: -u.amount,
        late: u.kind === 'bill' && u.date < today,
        categoryColor: categoryColorFor(u.category, colorMap),
      })),
    );
  }
  const dayMarks: HomeDayMark[] = [];
  for (let d = 1; d <= liveDay; d++) {
    const list = expensesByDay.get(d);
    if (!list || list.length === 0) continue;
    list.sort((a, b) => Math.abs(b.amount) - Math.abs(a.amount) || a.id.localeCompare(b.id));
    const salary = list.find(
      (tx) => tx.amount > 0 && fixtureCategoryKey(tx.category ?? '').toLowerCase() === 'income',
    );
    const largest = salary ?? list[0]!;
    const amount = round2(Math.abs(largest.amount));
    dayMarks.push({
      day: d,
      date: `${monthKey}-${String(d).padStart(2, '0')}`,
      kind: 'spent',
      salary: !!salary,
      description: largest.merchant,
      category: largest.category || null,
      categoryColor: categoryColorFor(largest.category, colorMap),
      amount,
      currencyCode: largest.currencyCode ?? overview.currencyCode,
      baseSize: phoneMarkSize(amount),
      count: list.length,
      paceValue: paceSeries[d]?.value ?? heroValue,
    });
  }

  const upcomingByDay = new Map<number, HomeUpcomingItem[]>();
  for (const item of upcomingCharges) {
    // Late charges have no day on the calendar; a spent mark on today also wins the cell.
    if (item.late || item.day < liveDay || (item.day === liveDay && expensesByDay.has(liveDay))) {
      continue;
    }
    let list = upcomingByDay.get(item.day);
    if (!list) {
      list = [];
      upcomingByDay.set(item.day, list);
    }
    list.push(item);
  }
  const endPaceValue = paceSeries[paceSeries.length - 1]?.value ?? heroValue;
  for (const [d, list] of [...upcomingByDay.entries()].sort((a, b) => a[0] - b[0])) {
    const salary = list.find((item) => item.kind === 'salary');
    const largest = salary ?? list[0]!;
    dayMarks.push({
      day: d,
      date: largest.date,
      kind: 'upcoming',
      salary: !!salary,
      description: largest.name,
      category: largest.category,
      categoryColor: largest.categoryColor,
      amount: largest.amount,
      currencyCode: largest.currencyCode,
      baseSize: phoneMarkSize(Math.abs(largest.amount)),
      count: list.length,
      paceValue: finance?.forecast.findLast((pt) => pt.day === d)?.value ?? endPaceValue,
    });
  }

  const pageLight =
    categories.length > 0
      ? { first: categories[0]!.color, second: categories[1]?.color }
      : undefined;

  // Attention items for the header glass pill + sheet.
  const attention: HomeAttentionEntry[] = [];
  if (finance?.pair) attention.push({ id: 'savings', kind: 'savings', tone: 'warning' });
  if (overview.reviewCount > 0) {
    attention.push({
      id: 'review',
      kind: 'review',
      tone: 'default',
      count: overview.reviewCount,
    });
  }
  for (const budget of overview.budgets) {
    if (budget.status === 'over_budget') {
      attention.push({
        id: `budget-over-${budget.name}`,
        kind: 'budget-over',
        tone: 'critical',
        name: budget.name,
        amount: round2(Math.abs(budget.remaining)),
      });
    } else if (budget.status === 'watch') {
      attention.push({
        id: `budget-watch-${budget.name}`,
        kind: 'budget-watch',
        tone: 'warning',
        name: budget.name,
      });
    }
  }
  const staleAccounts = overview.freshness.filter((item) => item.state === 'stale');
  if (staleAccounts.length > 0) {
    attention.push({
      id: 'stale-accounts',
      kind: 'stale-account',
      tone: 'critical',
      name: staleAccounts[0]!.account,
      count: staleAccounts.length,
    });
  }

  const reviewMarks = monthTransactions
    .filter((tx) => tx.needsReview)
    .slice(0, 2)
    .map((tx) => ({
      name: tx.merchant,
      category: tx.category || null,
      categoryColor: categoryColorFor(tx.category, colorMap),
    }));

  return {
    monthKey,
    monthKind,
    today,
    daysTotal,
    liveDay,
    finance,
    heroMode: finance ? 'spent' : heroMode,
    heroValue: finance?.free ?? heroValue,
    budgetsPlanned,
    budgetsLeft,
    isOverBudget,
    perDay,
    endOfMonthDate,
    spent,
    income,
    leftOver,
    stillComing: finance?.recurring ?? stillComing,
    comparison,
    categories,
    refunded: finance ? 0 : refunded,
    pageLight,
    dayMarks,
    paceSeries,
    prevPaceSeries,
    upcomingCharges,
    attention,
    reviewMarks,
    owners,
  };
}

/**
 * Selects the day activity shown underneath the calendar card.
 * Before a day is picked: today when it has transactions, else the latest day with transactions.
 * Then that day's transactions or upcoming charges.
 */
export function buildPhoneDayFeed(
  monthKey: string,
  transactions: readonly Transaction[],
  upcomingCharges: readonly HomeUpcomingItem[],
  pickedDay: number | null,
  liveDay: number,
  scope: string | null,
): HomeDayFeed | null {
  const monthTxs = transactions.filter(
    (tx) => txDate(tx).startsWith(monthKey) && (!scope || tx.owner === scope),
  );

  const sumIls = (txs: readonly Transaction[]): number | null => {
    const ils = txs.filter((tx) => tx.included && isShekel(tx.currencyCode ?? 'ILS'));
    if (ils.length === 0) return null;
    return round2(ils.reduce((sum, tx) => sum + tx.amount, 0));
  };

  const forDay = (d: number) =>
    monthTxs
      .filter((tx) => dayOfDate(txDate(tx)) === d)
      .sort((a, b) => a.amount - b.amount || a.id.localeCompare(b.id));

  const selectedDay = pickedDay ?? liveDay;
  if (selectedDay > 0) {
    const dayTxs = forDay(selectedDay);
    if (dayTxs.length > 0) {
      return {
        day: selectedDay,
        date: `${monthKey}-${String(selectedDay).padStart(2, '0')}`,
        transactions: dayTxs,
        upcoming: [],
        totalIls: sumIls(dayTxs),
      };
    }

    const dayUpcoming = upcomingCharges.filter((item) => item.day === selectedDay && !item.late);
    if (dayUpcoming.length > 0) {
      const ils = dayUpcoming.filter((item) => isShekel(item.currencyCode));
      return {
        day: selectedDay,
        date: `${monthKey}-${String(selectedDay).padStart(2, '0')}`,
        transactions: [],
        upcoming: dayUpcoming,
        totalIls: ils.length > 0 ? round2(-ils.reduce((sum, item) => sum + item.amount, 0)) : null,
      };
    }

    // Before a day is picked, if today has nothing: the latest day with transactions.
    if (pickedDay === null) {
      const latestDay = monthTxs
        .map((tx) => dayOfDate(txDate(tx)))
        .filter((d) => liveDay === 0 || d <= liveDay)
        .sort((a, b) => b - a)[0];
      if (latestDay) {
        const latestTxs = forDay(latestDay);
        return {
          day: latestDay,
          date: `${monthKey}-${String(latestDay).padStart(2, '0')}`,
          transactions: latestTxs,
          upcoming: [],
          totalIls: sumIls(latestTxs),
        };
      }
    }

    return {
      day: selectedDay,
      date: `${monthKey}-${String(selectedDay).padStart(2, '0')}`,
      transactions: [],
      upcoming: [],
      totalIls: null,
    };
  }

  return null;
}
