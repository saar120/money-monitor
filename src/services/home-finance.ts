import { and, eq, gte, inArray, lte } from 'drizzle-orm';
import type { BetterSQLite3Database } from 'drizzle-orm/better-sqlite3';
import * as schema from '../db/schema.js';
import { SHEKEL_CURRENCIES, isShekel } from '../shared/currency.js';
import type { HomeFinance } from '../shared/api/home.js';
import type { OwnerType } from '../shared/types.js';
import { shiftMonth } from '../shared/subscription-calendar.js';
import {
  merchantName,
  readRecurringPayments,
  type RecurringPayment,
} from './recurring-payments.js';

type Row = {
  id: number;
  accountId: number;
  date: string;
  amount: number;
  category: string | null;
  description: string;
  status: string;
};
type Scope = { ownerType?: OwnerType | 'all'; ownerMemberId?: number };
const cents = (n: number) => Math.round(n * 100);
const median = (values: number[]) => values.sort((a, b) => a - b)[1];
const day = (date: string) => Number(date.slice(8, 10));
const payer = (name: string) => merchantName(name).trim().toLowerCase();
const saving = (r: Row) => r.category === 'savings';
const income = (r: Row) => r.category === 'income' || (!r.category && r.amount > 0);
const total = (rows: Row[]) => rows.reduce((sum, r) => sum + cents(r.amount), 0);

export async function readHomeFinance(
  db: BetterSQLite3Database<typeof schema>,
  month: string,
  today: string,
  scope: Scope = {},
) {
  const t = schema.transactions;
  const start = [shiftMonth(month, -3) + '-01', month.slice(0, 4) + '-01-01'].sort()[0];
  // Include the three days across either boundary for mirrored savings entries.
  const from = new Date(Date.parse(start) - 3 * 86400000).toISOString().slice(0, 10);
  const rows = db
    .select({
      id: t.id,
      accountId: t.accountId,
      date: t.reportingDate,
      amount: t.chargedAmount,
      category: t.category,
      description: t.description,
      status: t.status,
      expenseOwnerType: t.expenseOwnerType,
      expenseOwnerMemberId: t.expenseOwnerMemberId,
    })
    .from(t)
    .where(
      and(
        eq(t.ignored, false),
        inArray(t.chargedCurrency, [...SHEKEL_CURRENCIES]),
        gte(t.reportingDate, from),
        lte(t.reportingDate, [today, shiftMonth(month, 1) + '-03'].sort()[0]),
      ),
    )
    .orderBy(t.reportingDate, t.id)
    .all();
  const includes = (r: { expenseOwnerType?: OwnerType; expenseOwnerMemberId?: number | null }) =>
    !scope.ownerType ||
    scope.ownerType === 'all' ||
    (scope.ownerType === (r.expenseOwnerType ?? 'unassigned') &&
      (scope.ownerType !== 'member' || scope.ownerMemberId === r.expenseOwnerMemberId));
  const payments = today.startsWith(month)
    ? (await readRecurringPayments(db, today)).payments.filter(includes)
    : [];
  return calculateHome(rows.filter(includes), month, today, payments, rows);
}

export function calculateHome(
  rows: Row[],
  month: string,
  today: string,
  payments: RecurringPayment[] = [],
  household = rows,
): HomeFinance {
  const live = today.startsWith(month);
  const year = month.slice(0, 4);
  const completed = (r: Row) => r.status === 'completed' && r.date <= today;
  const actual = rows.filter(completed);
  const current = actual.filter((r) => r.date.startsWith(month));
  const ids = new Set(actual.map((r) => r.id));
  const previous = [-3, -2, -1].map((offset) =>
    actual.filter((r) => r.date.startsWith(shiftMonth(month, offset))),
  );
  const capacity = previous.every((history) => history.length)
    ? median(previous.map((history) => total(history.filter((r) => !saving(r))))) / 100
    : null;
  const ambiguous = new Set<number>();
  let pair: HomeFinance['pair'] = null;
  const savings = household
    .filter((r) => completed(r) && saving(r))
    .sort((a, b) => a.date.localeCompare(b.date) || a.id - b.id);
  for (const [i, a] of savings.entries()) {
    if (ambiguous.has(a.id)) continue;
    for (let j = i + 1; j < savings.length; j++) {
      const b = savings[j];
      if (Date.parse(b.date) - Date.parse(a.date) > 3 * 86400000) break;
      if (
        a.accountId === b.accountId ||
        cents(a.amount) !== -cents(b.amount) ||
        ambiguous.has(b.id)
      )
        continue;
      ambiguous.add(a.id);
      ambiguous.add(b.id);
      if (
        [a, b].some((r) => ids.has(r.id) && r.date.startsWith(year) && r.date.slice(0, 7) <= month)
      )
        pair ??= { from: a.date, to: b.date, ids: [a.id, b.id] };
      break;
    }
  }
  const unknown = current.some((r) => ambiguous.has(r.id));
  const prior = total(
    actual.filter((r) => r.date.startsWith(year) && r.date.slice(0, 7) < month && saving(r)),
  );
  const upcoming: HomeFinance['upcoming'] = [];
  const last = day(new Date(Date.parse(shiftMonth(month, 1) + '-01') - 86400000).toISOString());
  if (live) {
    const salary = (r: Row) => r.category === 'income' && r.amount > 0;
    for (const name of new Set(previous[0].filter(salary).map((r) => payer(r.description)))) {
      const matches = (r: Row) => salary(r) && payer(r.description) === name;
      const paydays = previous.map((history) => history.filter(matches));
      if (!name || current.some(matches) || paydays.some((p) => !p.length)) continue;
      const due = Math.min(last, median(paydays.map((p) => day(p[0].date))));
      upcoming.push({
        date: month + '-' + String(due).padStart(2, '0'),
        name: merchantName(paydays[2][0].description),
        amount: median(paydays.map(total)) / 100,
        category: 'income',
        kind: 'salary',
      });
    }
    const pending = rows.filter(
      (r) => r.status === 'pending' && r.amount < 0 && r.date.startsWith(month) && r.date <= today,
    );
    for (const r of pending)
      upcoming.push({
        date: r.date,
        name: merchantName(r.description),
        amount: r.amount,
        category: r.category,
        kind: 'pending',
      });
    const unused = new Set(pending);
    for (const p of payments) {
      if (!isShekel(p.currencyCode)) continue;
      for (const c of p.charges) {
        if (c.status !== 'expected' || !c.date.startsWith(month)) continue;
        const match = pending.find(
          (r) =>
            unused.has(r) &&
            r.accountId === p.accountId &&
            payer(r.description) === payer(p.name) &&
            cents(-r.amount) === cents(c.amount) &&
            Math.abs(day(r.date) - day(c.date)) <= 5,
        );
        if (match) {
          unused.delete(match);
          continue;
        }
        upcoming.push({
          date: c.date,
          name: p.name,
          amount: -c.amount,
          category: p.category ?? null,
          kind: 'bill',
        });
      }
    }
  }
  upcoming.sort((a, b) => a.date.localeCompare(b.date));
  const byKind = (kind: HomeFinance['upcoming'][number]['kind']) =>
    upcoming.reduce((n, u) => n + (u.kind === kind ? cents(u.amount) : 0), 0);
  const costs = new Map<string, number>();
  const breakdown = () =>
    Array.from(costs, ([category, amount]) => ({ category, amount: amount / 100 }))
      .filter((c) => c.amount !== 0)
      .sort((a, b) => b.amount - a.amount);
  let saved = 0,
    received = 0,
    spent = 0;
  const daily: HomeFinance['daily'] = [];
  const through = live ? day(today) : month < today.slice(0, 7) ? last : 0;
  for (let d = 0; d <= through; d++) {
    for (const r of current) {
      if (day(r.date) !== d) continue;
      const n = cents(r.amount);
      if (saving(r)) saved -= n;
      else if (income(r)) received += n;
      else {
        spent -= n;
        const key = r.category ?? 'uncategorized';
        costs.set(key, (costs.get(key) ?? 0) - n);
      }
    }
    if (!unknown)
      daily.push({
        day: d,
        value: (received - spent - saved) / 100,
        saved: saved / 100,
        yearSaved: pair ? null : (saved - prior) / 100,
        categories: breakdown(),
      });
  }
  const forecast: HomeFinance['forecast'] = [];
  let free = received - spent - saved;
  if (!unknown && upcoming.length) {
    forecast.push({ day: through, value: free / 100 });
    for (const u of upcoming) {
      free += cents(u.amount);
      forecast.push({ day: Math.max(through, day(u.date)), value: free / 100 });
    }
    forecast.push({ day: last, value: free / 100 });
  }
  return {
    saved: unknown || !through ? null : saved / 100,
    yearSaved: pair || !through ? null : (saved - prior) / 100,
    capacity,
    free: unknown || !through ? null : free / 100,
    posted: {
      credits: total(current.filter((r) => r.amount > 0)) / 100,
      debits: Math.abs(total(current.filter((r) => r.amount < 0))) / 100,
      previousDebits:
        Math.abs(
          total(previous[2].filter((r) => r.amount < 0 && (!live || day(r.date) <= through))),
        ) / 100,
    },
    received: received / 100,
    netSpent: spent / 100,
    expected: byKind('salary') / 100,
    pending: Math.abs(byKind('pending')) / 100,
    recurring: Math.abs(byKind('bill')) / 100,
    upcoming,
    daily,
    forecast,
    pair,
    categories: breakdown(),
  };
}
