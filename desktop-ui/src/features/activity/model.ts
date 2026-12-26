import { canonicalCurrency, isShekel } from '@shared/currency';
import { todayInIsrael } from '@shared/dates';
import type { Category } from '@/api/categories';
import type { Transaction } from '@/api/transactions';
import { categoryColor } from '@/domain/colors';
import { uncategorized } from '@/lib/category';
import { merchantName } from '@/lib/merchant';
import { monthRange, shiftMonth, type Month } from '@/lib/month';
import { round2 } from '@/lib/round';
import type { SpendingParts } from '@shared/spending';

export interface CurrencySum {
  currency: string;
  /** Signed sum (negative for net spending, positive for net income/refunds). */
  amount: number;
}

export type DayKind = 'today' | 'yesterday' | 'date';

export interface DayGroup {
  date: string;
  kind: DayKind;
  transactions: Transaction[];
  /** Per-currency sums of counted rows (`!ignored && status === 'completed'`). */
  sums: CurrencySum[];
}

export interface MerchantMonthPoint {
  month: Month;
  /** Positive magnitude of net activity in this month for the merchant. */
  amount: number;
  count: number;
  current: boolean;
}

export interface MerchantHistorySummary {
  months: MerchantMonthPoint[];
  maxAmount: number;
  totalCount: number;
  currency: string;
}

export interface RailMosaicCategory {
  id: string;
  label: string;
  value: number;
  color: string;
}

export function merchantSearch(description: string): string {
  const name = merchantName(description);
  if (description.includes(name)) return name;
  const prefix = description.split(/\d{5,}/u)[0]?.trim();
  return prefix && prefix !== description.trim() ? merchantName(prefix) : name;
}

/** Same merchant equivalence as recurring payments: cleaned name, NFKC, lowercase. */
export function activityMerchantKey(description: string): string {
  return merchantName(description).normalize('NFKC').toLocaleLowerCase();
}

/** Whether a transaction counts in reporting sums (matches server `totals`). */
export function countsInTotals(transaction: Pick<Transaction, 'ignored' | 'status'>): boolean {
  return !transaction.ignored && transaction.status === 'completed';
}

function previousIsoDay(iso: string): string {
  const date = new Date(`${iso.slice(0, 10)}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() - 1);
  return date.toISOString().slice(0, 10);
}

function sortCurrencySums(entries: Iterable<[string, number]>): CurrencySum[] {
  return [...entries]
    .map(([currency, amount]) => ({ currency, amount: round2(amount) }))
    .sort(
      (a, b) =>
        Number(isShekel(b.currency)) - Number(isShekel(a.currency)) ||
        a.currency.localeCompare(b.currency),
    );
}

/**
 * Groups date-sorted transactions by reporting day and sums counted rows per currency.
 * Preserves the incoming row order; left-out and pending rows stay visible in the group
 * without contributing to the day's sum.
 */
export function groupTransactionsByDay(
  transactions: readonly Transaction[],
  today: string = todayInIsrael(),
): DayGroup[] {
  const todayIso = today.slice(0, 10);
  const yesterdayIso = previousIsoDay(todayIso);
  const groups: DayGroup[] = [];
  const byDate = new Map<string, { group: DayGroup; sums: Map<string, number> }>();

  for (const transaction of transactions) {
    const date = transaction.reportingDate.slice(0, 10);
    let bucket = byDate.get(date);
    if (!bucket) {
      const kind: DayKind =
        date === todayIso ? 'today' : date === yesterdayIso ? 'yesterday' : 'date';
      const group: DayGroup = { date, kind, transactions: [], sums: [] };
      bucket = { group, sums: new Map<string, number>() };
      byDate.set(date, bucket);
      groups.push(group);
    }
    bucket.group.transactions.push(transaction);
    if (countsInTotals(transaction)) {
      const currency = canonicalCurrency(transaction.chargedCurrency);
      const prev = bucket.sums.get(currency) ?? 0;
      bucket.sums.set(currency, prev + transaction.chargedAmount);
    }
  }

  for (const bucket of byDate.values()) {
    bucket.group.sums = sortCurrencySums(bucket.sums.entries());
  }
  return groups;
}

/** Per-currency sums of explicitly selected transactions, for the floating selection bar. */
export function sumSelectedByCurrency(transactions: readonly Transaction[]): CurrencySum[] {
  const totals = new Map<string, number>();
  for (const transaction of transactions) {
    if (!countsInTotals(transaction)) continue;
    const currency = canonicalCurrency(transaction.chargedCurrency);
    const prev = totals.get(currency) ?? 0;
    totals.set(currency, prev + transaction.chargedAmount);
  }
  return sortCurrencySums(totals.entries());
}

/** Six consecutive calendar months ending with the transaction's reporting month. */
export function merchantHistoryRange(reportingDate: string): {
  months: Month[];
  startDate: string;
  endDate: string;
} {
  const endMonth = reportingDate.slice(0, 7);
  const months = Array.from({ length: 6 }, (_, index) => shiftMonth(endMonth, index - 5));
  return {
    months,
    startDate: `${months[0]!}-01`,
    endDate: monthRange(endMonth).endDate,
  };
}

/**
 * Sums six months of the same merchant's transactions in the target's currency.
 * Uses the same merchant key as elsewhere, ignores excluded and pending rows.
 */
export function summarizeMerchantHistory(
  transactions: readonly Transaction[],
  target: Pick<Transaction, 'description' | 'reportingDate' | 'chargedCurrency' | 'chargedAmount'>,
): MerchantHistorySummary {
  const targetKey = activityMerchantKey(target.description);
  const { months } = merchantHistoryRange(target.reportingDate);
  const currentMonth = months.at(-1)!;
  const currency = canonicalCurrency(target.chargedCurrency);
  const monthIndex = new Map(months.map((m, i) => [m, i]));
  const sums = months.map(() => 0);
  const counts = months.map(() => 0);

  for (const tx of transactions) {
    if (!countsInTotals(tx)) continue;
    if (canonicalCurrency(tx.chargedCurrency) !== currency) continue;
    if (activityMerchantKey(tx.description) !== targetKey) continue;
    const idx = monthIndex.get(tx.reportingDate.slice(0, 7));
    if (idx === undefined) continue;
    sums[idx] = (sums[idx] ?? 0) + tx.chargedAmount;
    counts[idx]! += 1;
  }

  const direction = sums.reduce((sum, amount) => sum + amount, 0) > 0 ? 1 : -1;
  let maxAmount = 0;
  let totalCount = 0;
  const points: MerchantMonthPoint[] = months.map((month, idx) => {
    const amount = Math.max(0, round2((sums[idx] ?? 0) * direction));
    const count = counts[idx]!;
    if (amount > maxAmount) maxAmount = amount;
    totalCount += count;
    return { month, amount, count, current: month === currentMonth };
  });

  return {
    months: points,
    maxAmount,
    totalCount,
    currency,
  };
}

/** Top five spending categories for the rail's month-in-short mosaic. */
export function topRailCategories(
  parts: SpendingParts,
  categories: readonly Category[],
  uncategorizedLabel: string,
  limit = 5,
): RailMosaicCategory[] {
  const byName = new Map(categories.map((cat) => [cat.name, cat]));
  return parts.categories
    .filter((item) => item.amount > 0)
    .slice(0, limit)
    .map((item) => {
      const cat = byName.get(item.category);
      return {
        id: item.category,
        label: item.category === uncategorized ? uncategorizedLabel : (cat?.label ?? item.category),
        value: item.amount,
        color: categoryColor(item.category, cat?.color),
      };
    });
}
