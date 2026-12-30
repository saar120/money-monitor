import { expect, it } from 'vitest';
import { createTestDb } from '../__tests__/helpers/db.js';
import { insertAccount, insertTransaction } from '../__tests__/helpers/fixtures.js';
import { calculateHome, readHomeFinance } from './home-finance.js';
import type { RecurringPayment } from './recurring-payments.js';

const month = '2026-09',
  today = '2026-09-15';
let id = 0;
function row(amount: number, category: string, date = today, accountId = 1) {
  return {
    amount,
    category,
    date,
    accountId,
    id: ++id,
    description: category,
    status: 'completed',
  };
}
const history = [
  row(11000, 'income', '2026-06-19'),
  row(12000, 'income', '2026-07-20'),
  row(13000, 'income', '2026-08-21'),
];
it('reconciles salary, refunds, net transfers and pending bills to the agora', () => {
  const rows = [
    ...history,
    row(-2000, 'savings'),
    row(-4500.15, 'rent'),
    row(-500, 'food'),
    row(100.03, 'food'),
    row(-200, 'transfer'),
    row(200, 'transfer', today, 2),
    row(-100, 'transfer'),
    { ...row(-300, 'power'), status: 'pending' },
  ];
  const bill = {
    name: 'power',
    accountId: 1,
    currencyCode: 'ILS',
    charges: [{ status: 'expected', amount: 300, date: '2026-09-18' }],
  } as RecurringPayment;
  // A separate purchase at the same merchant must not cancel a bill.
  for (const other of [row(-5, 'power'), row(-300, 'power', '2026-09-01')]) {
    const pending = { ...other, status: 'pending' };
    expect(calculateHome([pending], month, today, [bill]).free).toBe(other.amount - 300);
  }
  const result = calculateHome(rows, month, today, [bill, { ...bill, name: 'insurance' }]);
  expect(result).toMatchObject({
    capacity: 12000,
    posted: { credits: 300.03, debits: 7300.15, previousDebits: 0 },
    received: 0,
    expected: 12000,
    netSpent: 5000.12,
    saved: 2000,
    pending: 300,
    recurring: 300,
    free: 4399.88,
  });
  expect(result.forecast.at(-1)?.value).toBe(result.free);
  expect(result.upcoming.at(-1)?.date).toBe('2026-09-20');
  expect(calculateHome([...rows, row(12500, 'income')], month, today, [bill])).toMatchObject({
    expected: 0,
    free: 5199.88,
  });
  expect(calculateHome(rows, month, '2026-10-01', [bill])).toMatchObject({
    expected: 0,
    pending: 0,
    recurring: 0,
    free: -7000.12,
  });
  expect(calculateHome(history, month, '2026-09-01')).toMatchObject({
    expected: 12000,
    received: 0,
    free: 12000,
  });
  expect(calculateHome(history.slice(1), month, today)).toMatchObject({
    capacity: null,
    expected: 0,
  });
});
it('pairs one to one across accounts and months only within three days', () => {
  const a = row(-100, 'savings', '2026-08-30'),
    b = row(100, 'savings', '2026-09-02', 2);
  expect(calculateHome([...history, a, b], month, today)).toMatchObject({
    saved: null,
    yearSaved: null,
    capacity: 12000,
    free: null,
    daily: [],
    pair: { ids: [a.id, b.id] },
  });
  expect(calculateHome([a, b], '2026-08', today).saved).toBeNull();
  expect(calculateHome([a, { ...b, accountId: 1 }], month, today).saved).toBe(-100);
  expect(calculateHome([a, { ...b, date: '2026-09-03' }], month, today).saved).toBe(-100);
  expect(calculateHome([a, b], '2026-10', '2026-10-03')).toMatchObject({
    saved: 0,
    yearSaved: null,
    free: 0,
  });
});
it.each([true, false])(
  'honours ignored card bills and resolves savings when debit ignored = %s',
  async (ignored) => {
    const fixture = createTestDb();
    try {
      const { db } = fixture;
      const a = insertAccount(db),
        b = insertAccount(db),
        card = insertAccount(db, { accountType: 'credit_card' });
      insertTransaction(db, card.id, { date: today, chargedAmount: -25 });
      insertTransaction(db, a.id, { date: today, chargedAmount: -25, ignored: true });
      insertTransaction(db, a.id, { date: today, chargedAmount: -900, chargedCurrency: 'USD' });
      insertTransaction(db, a.id, {
        date: '2026-08-01',
        effectiveDate: today,
        chargedAmount: -100,
        category: 'savings',
        ignored,
      });
      insertTransaction(db, b.id, {
        date: today,
        chargedAmount: 100,
        category: 'savings',
        ignored: !ignored,
      });
      expect(await readHomeFinance(db, month, today)).toMatchObject({
        saved: ignored ? -100 : 100,
        netSpent: 25,
        free: ignored ? 75 : -125,
      });
    } finally {
      fixture.close();
    }
  },
);
