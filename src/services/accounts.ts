import { and, asc, desc, eq, gt, gte, inArray, lt, lte, sql } from 'drizzle-orm';
import { db } from '../db/connection.js';
import { accountBalanceHistory, accounts, transactions } from '../db/schema.js';
import type { AccountBalanceHistoryResponse, AccountNextCharge } from '../shared/api/accounts.js';
import { SHEKEL_CURRENCIES } from '../shared/currency.js';
import { todayInIsrael } from '../shared/dates.js';

function round2(n: number): number {
  const rounded = Math.round(n * 100) / 100;
  return Object.is(rounded, -0) ? 0 : rounded;
}

/**
 * Nearest upcoming card charge per credit card account after `today` (Israel time),
 * computed in a single query across all requested accounts.
 */
export function getNextChargesByAccount(
  today = todayInIsrael(),
  accountId?: number,
): Map<number, AccountNextCharge> {
  const conditions = [
    eq(accounts.accountType, 'credit_card'),
    eq(transactions.ignored, false),
    inArray(transactions.chargedCurrency, [...SHEKEL_CURRENCIES]),
    gt(transactions.processedDate, today),
  ];
  if (accountId !== undefined) {
    conditions.push(eq(transactions.accountId, accountId));
  }

  const rows = db
    .select({
      accountId: transactions.accountId,
      date: transactions.processedDate,
      amount: sql<number>`SUM(-${transactions.chargedAmount})`,
    })
    .from(transactions)
    .innerJoin(accounts, eq(transactions.accountId, accounts.id))
    .where(and(...conditions))
    .groupBy(transactions.accountId, transactions.processedDate)
    .orderBy(asc(transactions.accountId), asc(transactions.processedDate))
    .all();

  const result = new Map<number, AccountNextCharge>();
  for (const row of rows) {
    if (result.has(row.accountId)) continue;
    result.set(row.accountId, {
      date: row.date,
      amount: round2(row.amount),
    });
  }
  return result;
}

type AccountBalanceHistoryResult =
  | { ok: true; data: AccountBalanceHistoryResponse }
  | { ok: false; error: string; status: 400 | 404 };

export function getAccountBalanceHistory(
  accountId: number,
  opts: { from?: string; to?: string },
): AccountBalanceHistoryResult {
  if (opts.from && opts.to && opts.from > opts.to) {
    return { ok: false, error: 'from must be on or before to', status: 400 };
  }

  const account = db
    .select({ id: accounts.id })
    .from(accounts)
    .where(eq(accounts.id, accountId))
    .get();
  if (!account) {
    return { ok: false, error: 'Account not found', status: 404 };
  }

  const conditions = [eq(accountBalanceHistory.accountId, accountId)];
  if (opts.from) conditions.push(gte(accountBalanceHistory.date, opts.from));
  if (opts.to) conditions.push(lte(accountBalanceHistory.date, opts.to));

  const pointRows = db
    .select({
      date: accountBalanceHistory.date,
      balance: accountBalanceHistory.balance,
    })
    .from(accountBalanceHistory)
    .where(and(...conditions))
    .orderBy(asc(accountBalanceHistory.date))
    .all();

  const beforeRow = opts.from
    ? db
        .select({
          date: accountBalanceHistory.date,
          balance: accountBalanceHistory.balance,
        })
        .from(accountBalanceHistory)
        .where(
          and(
            eq(accountBalanceHistory.accountId, accountId),
            lt(accountBalanceHistory.date, opts.from),
          ),
        )
        .orderBy(desc(accountBalanceHistory.date))
        .limit(1)
        .get()
    : undefined;

  return {
    ok: true,
    data: {
      before: beforeRow ? { date: beforeRow.date, balance: round2(beforeRow.balance) } : null,
      points: pointRows.map((row) => ({ date: row.date, balance: round2(row.balance) })),
    },
  };
}
