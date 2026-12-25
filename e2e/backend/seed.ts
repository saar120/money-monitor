import { randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { db, sqlite } from '../../dist/db/connection.js';
import { seedDemoData } from '../../dist/db/demo-seed.js';
import { transactions } from '../../dist/db/schema.js';
import { known, THIS_MONTH, type SeededTransaction } from './world.ts';

/** The demo household, plus the named records in world.ts and accounts the fake bank can sync. */
export async function seedWorld(app: FastifyInstance): Promise<void> {
  seedDemoData(db, sqlite);

  const { accounts } = await get<{ accounts: { id: number; accountType: string }[] }>('/accounts');
  const accountIds = {
    bank: accounts.find((account) => account.accountType === 'bank')!.id,
    card: accounts.find((account) => account.accountType === 'credit_card')!.id,
  };
  const { members } = await get<{ members: { id: number }[] }>('/members');
  const memberId = members[0]!.id;

  const { coffee, market, lastMonthMarket, books, refund, bulk, review } = known;
  for (const row of [
    coffee,
    market,
    lastMonthMarket,
    books,
    refund,
    ...bulk,
    ...review,
    ...monthly(known.subscription),
    ...monthly(known.suggestedSubscription),
  ])
    db.insert(transactions)
      .values({
        accountId: accountIds[row.account],
        date: row.date,
        processedDate: row.date,
        originalAmount: row.amount,
        originalCurrency: 'ILS',
        chargedAmount: row.amount,
        description: row.description,
        memo: row.memo,
        type: 'normal',
        status: 'completed',
        category: row.category,
        needsReview: row.needsReview ?? false,
        reviewReason: row.needsReview ? 'Low confidence categorization' : null,
        categorySuggestions: row.suggestions,
        confidence: row.needsReview ? 0.5 : 0.95,
        expenseOwnerType: 'member',
        expenseOwnerMemberId: memberId,
        ownerSource: 'account',
        ownerConfidence: 1,
        hash: randomUUID(),
      })
      .run();
  sqlite.exec(`INSERT OR IGNORE INTO transactions_fts(rowid, description, memo, note)
    SELECT id, description, COALESCE(memo, ''), COALESCE(note, '') FROM transactions`);

  const recurring = await get<{ suggestions: RecurringSuggestion[] }>('/recurring-payments');
  const { accountId, currencyCode, merchantKey, resourceVersion } = recurring.suggestions.find(
    (payment) => payment.name === known.subscription.name,
  )!;
  await call('PUT', '/recurring-payments/decision', {
    commandId: randomUUID(),
    expectedVersion: resourceVersion ?? 0,
    accountId,
    currencyCode,
    merchantKey,
    decision: 'include',
  });

  const pension = await post<{ id: number }>('/assets', {
    name: 'Meadow Pension',
    type: 'pension',
    currency: 'ILS',
    liquidity: 'locked',
  });
  await call('PUT', `/assets/${pension.id}/value`, { currentValue: 125_500, contribution: 500 });
  const crypto = await post<{ id: number }>('/assets', {
    name: 'Digital Coins',
    type: 'crypto',
    currency: 'ILS',
    liquidity: 'liquid',
  });
  await post(`/assets/${crypto.id}/holdings`, {
    name: 'Bitcoin',
    type: 'crypto',
    currency: 'BTC',
    quantity: 0.15,
    costBasis: 18_000,
    lastPrice: 220_000,
  });

  function get<T>(path: string) {
    return call<T>('GET', path);
  }
  function post<T>(path: string, body: object) {
    return call<T>('POST', path, body);
  }
  async function call<T>(method: 'GET' | 'POST' | 'PUT', path: string, payload?: object) {
    const response = await app.inject({ method, url: `/api${path}`, payload });
    if (response.statusCode >= 300)
      throw new Error(`Seeding ${method} ${path} failed: ${response.body}`);
    return response.json<T>();
  }
}

interface RecurringSuggestion {
  name: string;
  accountId: number;
  currencyCode: string;
  merchantKey: string;
  resourceVersion?: number;
}

/** Four past charges of a monthly payment, the latest one before today. */
function monthly(payment: {
  name: string;
  amount: number;
  day: number;
  category: string;
}): SeededTransaction[] {
  const day = String(payment.day).padStart(2, '0');
  const today = new Date().getDate();
  const months = ['2026-05', '2026-06', '2026-07', '2026-08', THIS_MONTH];
  return (payment.day > today ? months.slice(0, -1) : months.slice(1)).map((month) => ({
    description: payment.name,
    amount: -payment.amount,
    date: `${month}-${day}`,
    category: payment.category,
    account: 'card',
  }));
}
