import type { HomeComparison } from '../design/home-model.ts';

export type Range = '3' | '6' | '12';

const cents = (value: number) => Math.round(value * 100) / 100 + 0;
const sum = (values: readonly number[]) => cents(values.reduce((total, value) => total + value, 0));

/** The months the chart shows: up to `range` of them, ending at `end`. Oldest first. */
export function monthsEndingAt<T extends { month: string }>(
  months: readonly T[],
  end: string,
  range: Range,
): T[] {
  const found = months.findIndex((item) => item.month === end);
  const last = found < 0 ? months.length - 1 : found;
  return months.slice(Math.max(0, last - Number(range) + 1), last + 1);
}

export function endOfMonth(month: string) {
  const [year, number] = month.split('-').map(Number);
  return `${month}-${String(new Date(Date.UTC(year!, number!, 0)).getUTCDate()).padStart(2, '0')}`;
}

/** Home's comparison for any figure and the month before it; `null` when there is nothing to say. */
export function compareMonths(
  current: number,
  previous: number | null | undefined,
  month: string,
  samePoint: boolean,
): HomeComparison | null {
  if (previous === null || previous === undefined || (previous === 0 && current === 0)) return null;
  const [year, number] = month.split('-').map(Number);
  const prevMonth = new Date(Date.UTC(year!, number! - 2, 1)).toISOString().slice(0, 7);
  const delta = cents(current - previous);
  if (Math.abs(delta) < 1) return { kind: 'same', delta: 0, prevMonth, samePoint };
  return { kind: delta < 0 ? 'less' : 'more', delta: Math.abs(delta), prevMonth, samePoint };
}

export function monthStats(values: readonly { month: string; value: number }[]) {
  if (!values.length) return null;
  return {
    average: cents(sum(values.map((item) => item.value)) / values.length),
    highest: values.reduce((best, item) => (item.value > best.value ? item : best)),
    lowest: values.reduce((best, item) => (item.value < best.value ? item : best)),
  };
}

type Merchant = {
  name: string;
  category: string;
  current: number;
  previous: number;
  count: number;
};

/**
 * A category's merchants by change, and what the list leaves out, so that amounts add up to the
 * category's figure and changes to its change.
 */
export function merchantBreakdown(
  merchants: readonly Merchant[],
  category: { name: string; spent: number; previous: number },
) {
  const rows = merchants
    .filter((merchant) => merchant.category === category.name)
    .sort((a, b) => b.current - b.previous - (a.current - a.previous));
  const value = cents(category.spent - sum(rows.map((row) => row.current)));
  const delta = cents(
    category.spent - category.previous - sum(rows.map((row) => row.current - row.previous)),
  );
  return { rows, other: Math.abs(value) >= 1 || Math.abs(delta) >= 1 ? { value, delta } : null };
}

type Category = { name: string; spent: number; color: string };

/**
 * One month's column: the `limit` largest categories of the whole range, the largest at the foot,
 * and the rest together as "other". Categories that got back more than they spent are left out.
 */
export function stackedParts(
  categories: readonly Category[],
  order: readonly string[],
  otherColor: string,
  limit = 6,
) {
  const spent = new Map(categories.filter((c) => c.spent > 0).map((c) => [c.name, c]));
  const named = order.slice(0, limit);
  const parts = named.flatMap((name) => {
    const category = spent.get(name);
    return category ? [{ key: name, value: category.spent, color: category.color }] : [];
  });
  const rest = sum([...spent.values()].filter((c) => !named.includes(c.name)).map((c) => c.spent));
  return rest > 0 ? [...parts, { key: 'other', value: rest, color: otherColor }] : parts;
}

/** What the month's expenses hold beyond the categories that spent: money that came back. */
export function refundedAmount(spending: number, categories: readonly { spent: number }[]) {
  return Math.max(0, cents(spending - sum(categories.map((c) => Math.max(0, c.spent)))));
}
