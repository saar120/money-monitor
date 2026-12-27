import { describe, expect, it } from 'vitest';
import type { Transaction } from '@/api/transactions';
import { buildDayFeed, computeHomeState, fitFeed, type HomeModelInput } from './model';
import { buildPaceGeometry } from './pace';

let nextTxId = 1;

function makeTx(
  overrides: Partial<Transaction> & { reportingDate: string; chargedAmount: number },
): Transaction {
  const id = overrides.id ?? nextTxId++;
  return {
    id,
    accountId: 1,
    identifier: id,
    date: overrides.reportingDate,
    processedDate: overrides.reportingDate,
    effectiveDate: null,
    originalAmount: overrides.chargedAmount,
    originalCurrency: overrides.chargedCurrency ?? 'ILS',
    chargedCurrency: overrides.chargedCurrency ?? 'ILS',
    description: overrides.description ?? 'Store',
    memo: null,
    type: 'normal',
    status: 'completed',
    installmentNumber: null,
    installmentTotal: null,
    category: 'groceries',
    categorySource: 'manual',
    categorySuggestions: null,
    confidence: 1,
    needsReview: false,
    reviewReason: null,
    expenseOwnerType: 'shared',
    expenseOwnerMemberId: null,
    ownerSource: 'rule',
    ownerConfidence: 1,
    ownerReviewReason: null,
    ignored: false,
    inclusionSource: 'category',
    meta: null,
    hash: `hash-${id}`,
    note: null,
    scrapeSessionId: null,
    createdAt: '2026-12-01T10:00:00Z',
    resourceVersion: 1,
    ...overrides,
  };
}

function baseInput(overrides: Partial<HomeModelInput> = {}): HomeModelInput {
  return {
    month: '2026-12',
    today: '2026-12-17',
    transactions: [],
    categories: [],
    finance: null,
    ...overrides,
  };
}

describe('Home', () => {
  it('keeps every forecast entry in Coming up, even on shared dates', () => {
    const upcoming = (['salary', 'pending', 'bill', 'bill'] as const).map((kind, i) => ({
      kind,
      date: '2026-12-18',
      amount: i === 0 ? 1000 : -10,
      name: String(i),
      category: null,
    }));
    const state = computeHomeState(
      baseInput({
        finance: {
          saved: 0,
          yearSaved: 0,
          capacity: null,
          free: 970,
          received: 0,
          netSpent: 0,
          expected: 1000,
          pending: 10,
          recurring: 20,
          pair: null,
          categories: [],
          daily: [],
          forecast: [],
          upcoming,
        },
      }),
    );
    expect(state.upcomingCharges.map((item) => item.amount)).toEqual([-1000, 10, 10, 10]);
  });
  it('keeps at most 5 big stickers on Pace spaced by 34px and hides dots underneath', () => {
    const transactions: Transaction[] = Array.from({ length: 15 }, (_, index) =>
      makeTx({
        reportingDate: `2026-12-${String(index + 1).padStart(2, '0')}`,
        chargedAmount: -(100 + index * 50),
        category: 'groceries',
        description: `Shop ${index + 1}`,
      }),
    );
    const state = computeHomeState(baseInput({ transactions }));
    const geom = buildPaceGeometry({
      width: 640,
      height: 460,
      daysTotal: 31,
      series: state.paceSeries,
      marks: state.dayMarks,
    });

    const placed = [...geom.marks.values()];
    const stickers = placed.filter((m) => m.role === 'sticker');
    expect(stickers.length).toBeLessThanOrEqual(5);
    expect(stickers.length).toBeGreaterThan(0);

    for (let i = 0; i < stickers.length; i++) {
      for (let j = i + 1; j < stickers.length; j++) {
        const dist = Math.hypot(stickers[i]!.x - stickers[j]!.x, stickers[i]!.y - stickers[j]!.y);
        expect(dist).toBeGreaterThanOrEqual(34);
      }
    }
  });
});

describe('day feed', () => {
  const transactions = [
    makeTx({ reportingDate: '2026-12-17', chargedAmount: -10 }),
    makeTx({ reportingDate: '2026-12-16', chargedAmount: -20 }),
    makeTx({ reportingDate: '2026-12-16', chargedAmount: -30 }),
    makeTx({ reportingDate: '2026-12-14', chargedAmount: -40 }),
  ];
  const shape = (selectedDay: number, rows: number) =>
    fitFeed(buildDayFeed('2026-12', transactions, [], selectedDay, 17), rows).map((group) => [
      group.day,
      group.transactions.length,
      group.hidden,
    ]);

  it('fills the room with earlier days at rest, and counts the rows that do not fit', () => {
    expect(shape(17, 3)).toEqual([
      [17, 1, 0],
      [16, 1, 1],
    ]);
    expect(shape(17, 6)).toEqual([
      [17, 1, 0],
      [16, 2, 0],
      [14, 1, 0],
    ]);
  });

  it('shows only the picked day, also when it is empty', () => {
    expect(shape(16, 6)).toEqual([[16, 2, 0]]);
    expect(shape(15, 6)).toEqual([[15, 0, 0]]);
  });
});

it('rewinds the strip and line to the same reporting day', () => {
  const daily = [0, -55, 107].map((value, day) => ({
    day,
    value,
    saved: 0,
    yearSaved: 0,
    categories: [{ category: 'groceries', amount: day === 1 ? 55 : 43 }],
  }));
  const input = baseInput({
    finance: {
      daily,
      forecast: [],
      upcoming: [],
      free: 107,
      saved: 0,
      yearSaved: 0,
      received: 150,
      netSpent: 43,
      pending: 0,
      recurring: 0,
      expected: 0,
      capacity: null,
      pair: null,
      categories: daily[2]!.categories,
    },
  });
  const state = computeHomeState(input, 1);
  expect(state.categories[0]?.value).toBe(55);
  expect(state.paceSeries.at(-1)?.value).toBe(-55);
  expect(computeHomeState(input).categories[0]?.value).toBe(43);
});
