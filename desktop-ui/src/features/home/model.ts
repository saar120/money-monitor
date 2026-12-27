import type { HomeFinance } from '@shared/api/home';
import type { Account } from '@/api/accounts';
import type { BudgetProgress } from '@/api/budgets';
import type { Category } from '@/api/categories';
import type { RecurringPayment } from '@/api/recurring';
import type { CashflowDetailData, DaySummaryItem } from '@/api/summary';
import type { Transaction } from '@/api/transactions';
import { monthlyBudgetsLeft, type MonthlyBudgetsLeft } from '@/domain/budget-left';
import { categoryColor } from '@/domain/colors';
import { compareSpending, type Comparison } from '@/domain/comparison';
import { daysInMonth, shiftMonth, type Month } from '@/lib/month';
import { ownerKey, type OwnerKey } from '@/lib/owner';
import { round2 } from '@/lib/round';
import { isShekel } from '@shared/currency';
import { daysElapsedSince } from '@shared/dates';
import { flowOf, spendingParts } from '@shared/spending';
import { calendarHeadline, chargesInMonth, isLate } from '@shared/subscription-calendar';

export type HeroMode = 'left' | 'spent';
export type MonthKind = 'past' | 'current' | 'future';

export interface HomeModelInput {
  readonly finance?: HomeFinance | null;
  readonly month: Month;
  readonly today: string;
  /** `null` means Everyone (whole household). */
  readonly scope: OwnerKey | null;
  readonly transactions: readonly Transaction[];
  /** Previous month's transactions (used for apples-to-apples budgeted ghost line in Left mode). */
  readonly prevTransactions?: readonly Transaction[];
  readonly budgets: readonly BudgetProgress[];
  /** `undefined` until loaded: then there is nothing to compare with. */
  readonly prevMonthDaily: readonly DaySummaryItem[] | undefined;
  readonly categories: readonly Category[];
  /** `undefined` until loaded: what is still coming is then unknown, not zero. */
  readonly recurring: readonly RecurringPayment[] | undefined;
  /** The server's figures for the live day, once they are here. */
  readonly flow?: CashflowDetailData | null;
}

export interface HomeCategorySlice {
  readonly id: string;
  readonly label: string;
  readonly value: number;
  readonly color: string;
}

export interface UpcomingChargeItem {
  readonly kind?: 'salary' | 'pending' | 'bill';
  readonly id: string;
  readonly day: number;
  readonly date: string;
  readonly name: string;
  readonly amount: number;
  readonly currency: string;
  /** Its day has passed without a charge. */
  readonly late: boolean;
  readonly accountName: string;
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
  /** Y-value on the Pace chart: budget left in `left` mode, cumulative spent in `spent` mode. */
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
  readonly finance?: HomeFinance | null;
  readonly month: Month;
  readonly monthKind: MonthKind;
  readonly daysTotal: number;
  /** Effective day being displayed (`1..daysTotal`, or `0` for a future month). */
  readonly day: number;
  /** Default live day for this month (`today` day for current, `daysTotal` for past, `0` for future). */
  readonly liveDay: number;
  readonly heroMode: HeroMode;
  readonly budgetsLeft: MonthlyBudgetsLeft;
  readonly spent: number;
  readonly income: number;
  readonly leftOver: number;
  readonly stillComing: number | null;
  readonly comparison: Comparison | null;
  readonly categories: readonly HomeCategorySlice[];
  /** The part of `spent` that came back: with it, the slices add up to `spent`. */
  readonly refunded: number;
  readonly pageLight: { readonly first: string; readonly second?: string } | undefined;
  readonly dayMarks: readonly HomeDayMark[];
  /** Daily series for the active Pace line (`day = 0..day` in Left, `0..day` in Spent). */
  readonly paceSeries: readonly PaceSeriesPoint[];
  /** Daily series for last month's ghost comparison line (empty when last month had no spending). */
  readonly prevPaceSeries: readonly PaceSeriesPoint[];
  readonly prevMonth: Month;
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

/**
 * Computes budget progress as of `day` from active monthly budgets and the month's transactions.
 * Mirrors `src/services/budgets.ts`: every completed, non-ignored negative transaction whose category belongs
 * to a budget counts toward that budget, so overlapping budgets count the charge once per budget.
 */
export function computeBudgetLeftByDay(
  budgets: readonly BudgetProgress[],
  monthTransactions: readonly Transaction[],
  daysCount: number,
): {
  readonly activeMonthly: readonly BudgetProgress[];
  readonly planned: number;
  /** Index `0` is start of month (`planned`); index `d` is left at end of day `d`. */
  readonly leftByDay: readonly number[];
  /** Per-budget spent at `daysCount`. */
  readonly progressAtDay: readonly BudgetProgress[];
} {
  const activeMonthly = budgets.filter(
    (item) => item.budget.isActive && item.budget.period === 'monthly',
  );
  if (activeMonthly.length === 0) {
    return {
      activeMonthly: [],
      planned: 0,
      leftByDay: Array.from({ length: daysCount + 1 }, () => 0),
      progressAtDay: [],
    };
  }

  // Pre-build a category -> list of budget indices map so overlapping budgets each get counted.
  const budgetsByCategory = new Map<string, number[]>();
  for (let i = 0; i < activeMonthly.length; i++) {
    const budget = activeMonthly[i]!.budget;
    for (const categoryName of budget.categoryNames) {
      let indices = budgetsByCategory.get(categoryName);
      if (!indices) {
        indices = [];
        budgetsByCategory.set(categoryName, indices);
      }
      if (!indices.includes(i)) indices.push(i);
    }
  }

  // Daily spend per budget: `dailySpend[budgetIdx][day]` (`1..daysCount`).
  const dailySpend: number[][] = activeMonthly.map(() =>
    Array.from({ length: daysCount + 1 }, () => 0),
  );

  for (const tx of monthTransactions) {
    if (
      tx.status !== 'completed' ||
      tx.ignored ||
      tx.chargedAmount >= 0 ||
      !tx.category ||
      !isShekel(tx.chargedCurrency)
    )
      continue;
    const txDay = dayOfIso(tx.reportingDate);
    if (txDay < 1 || txDay > daysCount) continue;
    const matching = budgetsByCategory.get(tx.category);
    if (!matching) continue;
    const abs = Math.abs(tx.chargedAmount);
    for (const budgetIdx of matching) {
      dailySpend[budgetIdx]![txDay] = (dailySpend[budgetIdx]![txDay] ?? 0) + abs;
    }
  }

  const planned = round2(activeMonthly.reduce((sum, item) => sum + item.budget.amount, 0));
  const runningSpent = activeMonthly.map(() => 0);
  const leftByDay: number[] = [planned];

  for (let d = 1; d <= daysCount; d++) {
    let totalLeft = 0;
    for (let i = 0; i < activeMonthly.length; i++) {
      runningSpent[i] = (runningSpent[i] ?? 0) + (dailySpend[i]![d] ?? 0);
      const bSpent = round2(runningSpent[i]!);
      totalLeft += round2(activeMonthly[i]!.budget.amount - bSpent);
    }
    leftByDay.push(round2(totalLeft));
  }

  const progressAtDay: BudgetProgress[] = activeMonthly.map((item, i) => {
    const bSpent = round2(runningSpent[i] ?? 0);
    const remaining = round2(item.budget.amount - bSpent);
    const percentage = item.budget.amount > 0 ? round2((bSpent / item.budget.amount) * 100) : 0;
    return {
      ...item,
      spent: bSpent,
      remaining,
      percentage,
      isOverBudget: bSpent > item.budget.amount,
      isAlertTriggered: item.budget.alertEnabled && percentage >= item.budget.alertThreshold,
    };
  });

  return { activeMonthly, planned, leftByDay, progressAtDay };
}

/**
 * Pure model of Home as a function of `(data, asOfDay)`.
 * Every number, strip slice, calendar mark, and pace curve is derived from this single function so
 * scrubbing and future Rewind (P15) stay consistent with live Home.
 */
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
  const prevMonth = shiftMonth(data.month, -1);

  // Budgets left (active monthly budgets only; yearly never count).
  const activeMonthlyFromApi = data.budgets.filter(
    (item) => item.budget.isActive && item.budget.period === 'monthly',
  );
  const budgetCurve = computeBudgetLeftByDay(data.budgets, monthTransactions, day);
  // On the live day, use the authoritative API progress directly; for earlier days (Rewind), use tx-derived progress.
  const budgetsForLeft =
    isLiveDay || monthKind === 'future' ? activeMonthlyFromApi : budgetCurve.progressAtDay;
  const budgetsLeft = monthlyBudgetsLeft(
    budgetsForLeft,
    data.month,
    data.today,
    isLiveDay ? undefined : day,
  );

  const heroMode: HeroMode =
    monthKind !== 'past' && data.scope === null && budgetsLeft.hasBudgets ? 'left' : 'spent';

  // Daily cumulative reported spending and income from transactions.
  const dailyExpense = Array.from({ length: day + 1 }, () => 0);
  const counted = monthTransactions.filter((tx) => {
    const txDay = dayOfIso(tx.reportingDate);
    return tx.status === 'completed' && !tx.ignored && txDay >= 1 && txDay <= day;
  });
  const expensesByDay = new Map<number, Transaction[]>();

  for (const tx of counted) {
    if (finance && !isShekel(tx.chargedCurrency)) continue;
    if (tx.chargedAmount >= 0 && !finance) continue;
    const txDay = dayOfIso(tx.reportingDate);
    if (tx.chargedAmount < 0 && isShekel(tx.chargedCurrency))
      dailyExpense[txDay] = (dailyExpense[txDay] ?? 0) + Math.abs(tx.chargedAmount);
    let list = expensesByDay.get(txDay);
    if (!list) {
      list = [];
      expensesByDay.set(txDay, list);
    }
    list.push(tx);
  }

  const parts = spendingParts(isLiveDay && data.flow ? data.flow : flowOf(counted));
  const { spent, income, refunded } = parts;
  const leftOver = round2(income - spent);

  // Cumulative spending by day (`0..day`).
  const cumSpentByDay: number[] = [0];
  let runningSpent = 0;
  for (let d = 1; d <= day; d++) {
    runningSpent += dailyExpense[d] ?? 0;
    cumSpentByDay.push(round2(runningSpent));
  }

  // Previous month daily spending for comparison and ghost pace line.
  const prevDaysTotal = daysInMonth(prevMonth);
  const prevDailyExpense = Array.from({ length: prevDaysTotal + 1 }, () => 0);
  let hasPrevSpending = false;
  for (const item of data.prevMonthDaily ?? []) {
    if (!item.day.startsWith(prevMonth)) continue;
    const d = dayOfIso(item.day);
    if (d < 1 || d > prevDaysTotal) continue;
    const abs = Math.abs(item.totalAmount);
    if (abs > 0) hasPrevSpending = true;
    prevDailyExpense[d] = (prevDailyExpense[d] ?? 0) + abs;
  }

  const prevCompareEnd =
    monthKind === 'current' || !isLiveDay ? Math.min(prevDaysTotal, day) : prevDaysTotal;
  let prevSpentCompare = 0;
  for (let d = 1; d <= prevCompareEnd; d++) {
    prevSpentCompare += prevDailyExpense[d] ?? 0;
  }
  prevSpentCompare = round2(prevSpentCompare);

  const comparison =
    monthKind === 'future' || data.prevMonthDaily === undefined
      ? null
      : compareSpending(spent, prevSpentCompare, prevMonth, monthKind === 'current' || !isLiveDay);

  // What the month still expects, late charges first. A later month has nothing else.
  const theirs = (data.recurring ?? []).filter(
    ({ expenseOwnerType: owner = 'unassigned', expenseOwnerMemberId }) =>
      data.scope === null || ownerKey(owner, expenseOwnerMemberId) === data.scope,
  );
  const upcomingCharges: UpcomingChargeItem[] =
    monthKind === 'past'
      ? []
      : chargesInMonth(theirs, data.month)
          .filter((entry) => entry.status === 'expected')
          .map(({ payment, date, amount, status }) => ({
            id: `${payment.accountId}-${payment.merchantKey}-${date}`,
            day: dayOfIso(date),
            date,
            name: payment.name,
            amount,
            currency: payment.currencyCode,
            late: isLate({ date, status }, data.today),
            accountName: payment.accountName,
            category: payment.category ?? null,
            categoryColor: categoryLookup.get(payment.category ?? '')?.color ?? null,
          }))
          .sort((a, b) => a.day - b.day || b.amount - a.amount || a.name.localeCompare(b.name));
  const stillComing =
    monthKind === 'past'
      ? 0
      : data.recurring === undefined
        ? null
        : (calendarHeadline(theirs, data.month, data.today).totals.find(
            ({ currencyCode }) => currencyCode === 'ILS',
          )?.amount ?? 0);

  const categories: HomeCategorySlice[] = (
    finance === undefined
      ? parts.categories
      : ((isLiveDay ? finance?.categories : finance?.daily[day]?.categories) ?? [])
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

  // Pace series.
  const paceSeries: PaceSeriesPoint[] = [];
  if (finance !== undefined) paceSeries.push(...(finance?.daily.slice(0, day + 1) ?? []));
  else if (heroMode === 'left') {
    for (let d = 0; d <= day; d++) {
      paceSeries.push({ day: d, value: budgetCurve.leftByDay[d] ?? budgetsLeft.planned });
    }
  } else {
    for (let d = 0; d <= day; d++) {
      paceSeries.push({ day: d, value: cumSpentByDay[d] ?? 0 });
    }
  }

  // Previous month ghost pace series (absent when last month had no spending).
  const prevPaceSeries: PaceSeriesPoint[] = [];
  if (finance === undefined && monthKind !== 'future') {
    if (heroMode === 'left' && data.prevTransactions && data.prevTransactions.length > 0) {
      const prevMonthTxs = data.prevTransactions.filter((tx) =>
        tx.reportingDate.startsWith(prevMonth),
      );
      const prevBudget = computeBudgetLeftByDay(data.budgets, prevMonthTxs, prevDaysTotal);
      const prevBudgetSpent = round2(
        prevBudget.planned - (prevBudget.leftByDay[prevDaysTotal] ?? prevBudget.planned),
      );
      if (prevBudgetSpent > 0) {
        for (let d = 0; d <= prevDaysTotal; d++) {
          prevPaceSeries.push({ day: d, value: prevBudget.leftByDay[d] ?? prevBudget.planned });
        }
      }
    } else if (hasPrevSpending && heroMode === 'spent') {
      let runningPrev = 0;
      prevPaceSeries.push({ day: 0, value: 0 });
      for (let d = 1; d <= prevDaysTotal; d++) {
        runningPrev = round2(runningPrev + (prevDailyExpense[d] ?? 0));
        prevPaceSeries.push({ day: d, value: runningPrev });
      }
    }
  }

  // Day marks: spent days (largest purchase per day) + upcoming recurring days.
  if (finance !== undefined) {
    upcomingCharges.splice(
      0,
      upcomingCharges.length,
      ...(finance?.upcoming ?? []).map((u, i) => ({
        ...u,
        id: 'up-' + String(i),
        day: dayOfIso(u.date),
        currency: 'ILS',
        amount: -u.amount,
        accountName: '',
        late: u.kind === 'bill' && u.date < data.today,
        categoryColor: categoryLookup.get(u.category ?? '')?.color ?? null,
      })),
    );
  }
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
  const endPaceValue = paceSeries[paceSeries.length - 1]?.value ?? budgetsLeft.left;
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
    heroMode: finance === undefined ? heroMode : 'spent',
    budgetsLeft,
    spent,
    income,
    leftOver,
    stillComing: stillComing === null ? null : (finance?.recurring ?? stillComing),
    comparison,
    categories,
    refunded: finance ? 0 : refunded,
    pageLight,
    dayMarks,
    paceSeries,
    prevPaceSeries,
    prevMonth,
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
