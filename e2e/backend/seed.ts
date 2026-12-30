import { randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { db, sqlite } from '../../dist/db/connection.js';
import { seedDemoData } from '../../dist/db/demo-seed.js';
import { transactions } from '../../dist/db/schema.js';
import { known, THIS_MONTH, type SeededTransaction } from './world.ts';

/** The demo household, plus the named records in world.ts and accounts the fake bank can sync. */
export async function seedWorld(
  app: FastifyInstance,
  options: { large?: boolean } = {},
): Promise<void> {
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

  if (options.large) {
    seedLargeHistory(
      accounts.map((account) => account.id),
      members.map((member) => member.id),
    );
    sqlite.exec(`INSERT OR IGNORE INTO transactions_fts(rowid, description, memo, note)
      SELECT id, description, COALESCE(memo, ''), COALESCE(note, '') FROM transactions`);
  }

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

interface HistoryTemplate {
  description: string;
  category: string | null;
  min: number;
  max: number;
  accountSlot: number;
}

const HISTORY_TEMPLATES: readonly HistoryTemplate[] = [
  { description: 'שופרסל אונליין', category: 'groceries', min: -90, max: -480, accountSlot: 2 },
  { description: 'רמי לוי באינטרנט', category: 'groceries', min: -140, max: -420, accountSlot: 2 },
  { description: 'ויקטורי שכונתי', category: 'groceries', min: -45, max: -220, accountSlot: 3 },
  { description: 'טיב טעם אקספרס', category: 'groceries', min: -30, max: -190, accountSlot: 3 },
  { description: 'Wolt Delivery', category: 'restaurants', min: -45, max: -165, accountSlot: 2 },
  { description: '10bis Lunch', category: 'restaurants', min: -35, max: -85, accountSlot: 3 },
  { description: 'קפה נואר', category: 'restaurants', min: -70, max: -260, accountSlot: 2 },
  { description: 'ארומה סניף מרכז', category: 'cafe-bar', min: -18, max: -52, accountSlot: 2 },
  { description: 'קפה גרג', category: 'cafe-bar', min: -24, max: -68, accountSlot: 3 },
  { description: 'פז ילו', category: 'fuel', min: -140, max: -340, accountSlot: 2 },
  { description: 'דלק מנטה', category: 'fuel', min: -120, max: -310, accountSlot: 3 },
  {
    description: 'רב קו אונליין',
    category: 'public-transport',
    min: -40,
    max: -160,
    accountSlot: 2,
  },
  { description: 'Gett Taxi', category: 'public-transport', min: -28, max: -95, accountSlot: 3 },
  { description: 'פנגו מובייל', category: 'parking', min: -10, max: -42, accountSlot: 2 },
  { description: 'חברת החשמל חשבון', category: 'utilities', min: -220, max: -680, accountSlot: 0 },
  { description: 'מי אביבים', category: 'utilities', min: -90, max: -230, accountSlot: 0 },
  { description: 'Partner Fiber', category: 'utilities', min: -110, max: -160, accountSlot: 2 },
  { description: 'סופר פארם סניף צפון', category: 'health', min: -35, max: -190, accountSlot: 2 },
  { description: 'כללית שירותי בריאות', category: 'health', min: -45, max: -180, accountSlot: 0 },
  { description: 'Space Gym', category: 'fitness', min: -220, max: -320, accountSlot: 2 },
  { description: 'Zara Tel Aviv', category: 'clothing', min: -90, max: -380, accountSlot: 3 },
  { description: 'Terminal X', category: 'clothing', min: -70, max: -310, accountSlot: 2 },
  { description: 'KSP Online', category: 'shopping', min: -80, max: -750, accountSlot: 3 },
  { description: 'IKEA Rishon', category: 'house-expenses', min: -150, max: -1100, accountSlot: 3 },
  { description: 'Apple Services', category: 'subscriptions', min: -15, max: -65, accountSlot: 2 },
  { description: 'Google One', category: 'subscriptions', min: -12, max: -40, accountSlot: 2 },
  { description: 'Yes Planet', category: 'entertainment', min: -45, max: -150, accountSlot: 3 },
  { description: 'הפניקס ביטוח', category: 'insurance', min: -180, max: -460, accountSlot: 0 },
  { description: 'Coursera Plus', category: 'education', min: -60, max: -180, accountSlot: 2 },
  { description: 'ZER4U Flowers', category: 'gifts', min: -120, max: -320, accountSlot: 3 },
  { description: 'העברה בנקאית', category: 'transfer', min: -500, max: -2500, accountSlot: 1 },
  { description: 'הפקדה לחסכון', category: 'savings', min: -600, max: -1800, accountSlot: 1 },
  { description: 'משכורת חודשית', category: 'income', min: 14500, max: 19500, accountSlot: 0 },
  { description: 'שכר דירה חודשי', category: 'rent', min: -4200, max: -5400, accountSlot: 0 },
  { description: 'חיוב כרטיס חריג', category: null, min: -25, max: -240, accountSlot: 2 },
];

/**
 * Inserts ~10,000 synthetic transactions spanning three years up to TODAY in one SQLite
 * transaction so perf runs stay fast and deterministic.
 */
function seedLargeHistory(accountIds: number[], memberIds: number[]): void {
  const insert = sqlite.prepare(`
    INSERT INTO transactions (
      account_id, date, processed_date, original_amount, original_currency,
      charged_amount, charged_currency, description, memo, note,
      type, status, category, category_source,
      expense_owner_type, expense_owner_member_id, owner_source, owner_confidence,
      needs_review, review_reason, confidence, hash
    ) VALUES (
      ?, ?, ?, ?, 'ILS',
      ?, 'ILS', ?, ?, ?,
      'normal', 'completed', ?, 'local',
      'member', ?, 'account', 1,
      ?, ?, ?, ?
    )
  `);

  const anchor = new Date();
  let state = 0x1a2b3c4d;
  const next = () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  let seq = 0;
  sqlite.transaction(() => {
    // 35 full past months (280 each) + 210 in the current half-month = 10,010 rows total,
    // guaranteeing > 4 pages (240+ rows) on the default THIS_MONTH Activity view.
    for (let monthBack = 0; monthBack < 36; monthBack++) {
      const monthDate = new Date(anchor.getFullYear(), anchor.getMonth() - monthBack, 1);
      const year = monthDate.getFullYear();
      const monthNum = monthDate.getMonth() + 1;
      const monthPrefix = `${year}-${String(monthNum).padStart(2, '0')}`;
      const maxDay = monthBack === 0 ? anchor.getDate() : new Date(year, monthNum, 0).getDate();
      const count = monthBack === 0 ? 210 : 280;

      for (let i = 0; i < count; i++) {
        const template = HISTORY_TEMPLATES[Math.floor(next() * HISTORY_TEMPLATES.length)]!;
        const day = 1 + Math.floor(next() * maxDay);
        const date = `${monthPrefix}-${String(day).padStart(2, '0')}`;
        const rawAmount = template.min + next() * (template.max - template.min);
        const amount = Math.round(rawAmount * 100) / 100;
        const accountId = accountIds[template.accountSlot % accountIds.length]!;
        const memberId = memberIds[template.accountSlot >= 3 ? 1 % memberIds.length : 0]!;
        const needsReview = next() < 0.02 ? 1 : 0;
        const memo = next() < 0.15 ? `Ref ${1000 + (seq % 9000)}` : null;
        const note = next() < 0.08 ? 'Checked receipt' : null;
        seq += 1;

        insert.run(
          accountId,
          date,
          date,
          amount,
          amount,
          template.description,
          memo,
          note,
          template.category,
          memberId,
          needsReview,
          needsReview ? 'Low confidence categorization' : null,
          needsReview ? 0.55 : 0.94,
          `perf-tx-${seq}`,
        );
      }
    }
  })();
}
