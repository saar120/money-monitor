import { describe, expect, it } from 'vitest';
import type { BudgetProgress } from '@/api/budgets';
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

function makeBudget(
  id: number,
  name: string,
  amount: number,
  categoryNames: string[],
  transactions: readonly Transaction[],
  period: 'monthly' | 'yearly' = 'monthly',
): BudgetProgress {
  // Replicate `src/services/budgets.ts`: sum ABS(chargedAmount) of non-ignored expenses in categories.
  const spent =
    Math.round(
      transactions
        .filter(
          (tx) =>
            !tx.ignored &&
            tx.chargedCurrency === 'ILS' &&
            tx.chargedAmount < 0 &&
            tx.category !== null &&
            categoryNames.includes(tx.category),
        )
        .reduce((sum, tx) => sum + Math.abs(tx.chargedAmount), 0) * 100,
    ) / 100;
  const remaining = Math.round((amount - spent) * 100) / 100;
  return {
    budget: {
      id,
      name,
      amount,
      period,
      categoryNames,
      alertThreshold: 80,
      alertEnabled: true,
      color: '#22b573',
      isActive: true,
      createdAt: '2026-01-01T00:00:00Z',
    },
    spent,
    remaining,
    percentage: amount > 0 ? Math.round((spent / amount) * 10000) / 100 : 0,
    isOverBudget: spent > amount,
    isAlertTriggered: spent / amount >= 0.8,
    period: { startDate: '2026-12-01', endDate: '2026-12-17' },
  };
}

function baseInput(overrides: Partial<HomeModelInput> = {}): HomeModelInput {
  return {
    month: '2026-12',
    today: '2026-12-17',
    scope: null,
    transactions: [],
    budgets: [],
    prevMonthDaily: [],
    categories: [
      {
        id: 1,
        name: 'groceries',
        label: 'Groceries',
        color: '#22b573',
        rules: null,
        ignoredFromStats: false,
        defaultOwnerType: 'shared',
        defaultOwnerMemberId: null,
        createdAt: '2026-01-01T00:00:00Z',
      },
      {
        id: 2,
        name: 'dining',
        label: 'Dining',
        color: '#ff7a45',
        rules: null,
        ignoredFromStats: false,
        defaultOwnerType: 'shared',
        defaultOwnerMemberId: null,
        createdAt: '2026-01-01T00:00:00Z',
      },
    ],
    recurring: [],
    ...overrides,
  };
}

describe('Home PaceLine equals Hero to the agora', () => {
  it('matches hero with overlapping budgets, an over-limit budget, a foreign charge, and an ignored charge', () => {
    const transactions: Transaction[] = [
      // Overlapping: dining is in both Food and Dining Out budgets (counts twice)
      makeTx({
        reportingDate: '2026-12-02',
        chargedAmount: -148.55,
        category: 'dining',
        description: 'Wolt',
      }),
      // Over-limit: Dining Out has limit 200, push it well past 200
      makeTx({
        reportingDate: '2026-12-05',
        chargedAmount: -180.33,
        category: 'dining',
        description: 'Cafe',
      }),
      // Dollars are never added to a shekel budget
      makeTx({
        reportingDate: '2026-12-08',
        chargedAmount: -42.19,
        chargedCurrency: 'USD',
        category: 'groceries',
        description: 'Whole Foods',
      }),
      // Ignored charge: must NOT count in budgets or spending
      makeTx({
        reportingDate: '2026-12-10',
        chargedAmount: -999.99,
        category: 'groceries',
        ignored: true,
        description: 'Ignored transfer',
      }),
      // Refund in groceries: budgets count only negative charges (`chargedAmount < 0`)
      makeTx({
        reportingDate: '2026-12-11',
        chargedAmount: 50,
        category: 'groceries',
        description: 'Refund',
      }),
      // Unbudgeted category charge: does not move budget left
      makeTx({
        reportingDate: '2026-12-14',
        chargedAmount: -250,
        category: 'shopping',
        description: 'IKEA',
      }),
      // Regular grocery charge on today
      makeTx({
        reportingDate: '2026-12-17',
        chargedAmount: -412.6,
        category: 'groceries',
        description: 'Shufersal',
      }),
    ];

    const budgets: BudgetProgress[] = [
      makeBudget(1, 'Food', 2000, ['groceries', 'dining'], transactions, 'monthly'),
      makeBudget(2, 'Dining Out', 200, ['dining'], transactions, 'monthly'),
      // Yearly budget must be completely excluded
      makeBudget(3, 'Annual', 12000, ['shopping'], transactions, 'yearly'),
    ];

    const state = computeHomeState(baseInput({ transactions, budgets }));

    expect(state.heroMode).toBe('left');
    // Food spent = 148.55 + 180.33 + 412.60 = 741.48 -> left 1258.52
    // Dining Out spent = 148.55 + 180.33 = 328.88 -> left -128.88 (over limit!)
    // Total left = 1258.52 + (-128.88) = 1129.64
    expect(state.budgetsLeft.left).toBe(1129.64);
    const lastPacePoint = state.paceSeries[state.paceSeries.length - 1]!;
    expect(lastPacePoint.day).toBe(17);
    expect(lastPacePoint.value).toBe(state.budgetsLeft.left);
  });

  it('keeps pending charges out of both the budget figure and the line', () => {
    const completed = makeTx({ reportingDate: '2026-12-03', chargedAmount: -100 });
    const pending = makeTx({ reportingDate: '2026-12-04', chargedAmount: -400, status: 'pending' });
    const budgets = [makeBudget(1, 'Groceries', 1000, ['groceries'], [completed])];
    const state = computeHomeState(baseInput({ transactions: [completed, pending], budgets }));
    expect(state.budgetsLeft.left).toBe(900);
    expect(state.paceSeries.at(-1)?.value).toBe(900);
    expect(
      buildDayFeed(
        '2026-12',
        [completed, { ...pending, reportingDate: completed.reportingDate }],
        [],
        3,
        17,
      )[0]?.totalIls,
    ).toBe(-100);
  });
  it('drops below zero base line when total monthly budgets are exceeded', () => {
    const transactions: Transaction[] = [
      makeTx({ reportingDate: '2026-12-03', chargedAmount: -600, category: 'dining' }),
      makeTx({ reportingDate: '2026-12-12', chargedAmount: -700.5, category: 'dining' }),
    ];
    const budgets = [makeBudget(1, 'Dining', 1000, ['dining'], transactions)];

    const state = computeHomeState(baseInput({ transactions, budgets }));
    expect(state.heroMode).toBe('left');
    expect(state.budgetsLeft.isOver).toBe(true);
    expect(state.budgetsLeft.left).toBe(-300.5);
    expect(state.budgetsLeft.perDay).toBeNull();

    const lastPacePoint = state.paceSeries[state.paceSeries.length - 1]!;
    expect(lastPacePoint.value).toBe(-300.5);

    const geom = buildPaceGeometry({
      width: 600,
      height: 440,
      daysTotal: state.daysTotal,
      heroMode: state.heroMode,
      planned: state.budgetsLeft.planned,
      series: state.paceSeries,
      prevSeries: state.prevPaceSeries,
      marks: state.dayMarks,
    });
    // End point sits below the zero baseline (larger Y coordinate in SVG)
    expect(geom.endPoint!.y).toBeGreaterThan(geom.zeroY);
  });
});

const payment = (
  merchantKey: string,
  amount: number,
  memberId: number | null,
  date = '2026-12-21',
) => ({
  accountId: 1,
  merchantKey,
  name: merchantKey,
  accountName: 'Card',
  expenseOwnerType: memberId ? ('member' as const) : ('shared' as const),
  expenseOwnerMemberId: memberId,
  currencyCode: 'ILS',
  usualAmount: amount,
  monthlyCost: amount,
  annualCost: amount * 12,
  frequency: 'monthly' as const,
  occurrences: 6,
  lastChargeDate: '2026-11-21',
  nextExpectedDate: '2026-12-21',
  confidence: 'likely' as const,
  kind: 'subscription' as const,
  source: 'automatic' as const,
  charges: [{ date, amount, status: 'expected' as const }],
});

describe('Hero mode switching and comparisons', () => {
  it('switches to Spent mode for past months, one-person scope, or no monthly budgets', () => {
    const tx = makeTx({ reportingDate: '2026-11-10', chargedAmount: -500, category: 'groceries' });
    const monthlyBudget = makeBudget(1, 'Groceries', 1000, ['groceries'], [tx]);

    const past = computeHomeState(
      baseInput({
        month: '2026-11',
        today: '2026-12-17',
        transactions: [tx],
        budgets: [monthlyBudget],
      }),
    );
    expect(past.heroMode).toBe('spent');
    expect(past.spent).toBe(500);

    const onePerson = computeHomeState(
      baseInput({ scope: 'member:1', transactions: [], budgets: [monthlyBudget] }),
    );
    expect(onePerson.heroMode).toBe('spent');

    const noBudgets = computeHomeState(baseInput({ budgets: [] }));
    expect(noBudgets.heroMode).toBe('spent');
  });

  it('treats differences under ₪1 as same as previous month and excludes foreign currencies from Still coming', () => {
    const transactions = [
      makeTx({ reportingDate: '2026-12-05', chargedAmount: -500.4, category: 'groceries' }),
    ];
    const state = computeHomeState(
      baseInput({
        transactions,
        prevMonthDaily: [{ day: '2026-11-05', totalAmount: -500, transactionCount: 1 }],
        recurring: [
          {
            accountId: 1,
            merchantKey: 'a',
            name: 'Electric',
            accountName: 'Bank',
            currencyCode: 'ILS',
            usualAmount: 310,
            monthlyCost: 310,
            annualCost: 3720,
            frequency: 'monthly',
            occurrences: 6,
            lastChargeDate: '2026-11-21',
            nextExpectedDate: '2026-12-21',
            confidence: 'likely',
            kind: 'serviceBill',
            source: 'automatic',
            charges: [{ date: '2026-12-21', amount: 310, status: 'expected' }],
          },
          {
            accountId: 1,
            merchantKey: 'b',
            name: 'Claude',
            accountName: 'Card',
            currencyCode: 'USD',
            usualAmount: 20,
            monthlyCost: 20,
            annualCost: 240,
            frequency: 'monthly',
            occurrences: 6,
            lastChargeDate: '2026-11-24',
            nextExpectedDate: '2026-12-24',
            confidence: 'likely',
            kind: 'subscription',
            source: 'automatic',
            charges: [{ date: '2026-12-24', amount: 20, status: 'expected' }],
          },
        ],
      }),
    );

    expect(state.comparison?.kind).toBe('same');
    expect(state.stillComing).toBe(310);
    expect(state.upcomingCharges).toHaveLength(2);
  });

  it('adds up to what was spent, with refunds beside the categories', () => {
    const transactions = [
      makeTx({ reportingDate: '2026-12-02', chargedAmount: -200, category: 'dining' }),
      makeTx({ reportingDate: '2026-12-03', chargedAmount: 80, category: 'dining' }),
      makeTx({ reportingDate: '2026-12-04', chargedAmount: -45.5, category: 'groceries' }),
      makeTx({ reportingDate: '2026-12-05', chargedAmount: -12.25, category: null }),
      makeTx({ reportingDate: '2026-12-06', chargedAmount: 9000, category: 'income' }),
    ];
    const state = computeHomeState(baseInput({ transactions }));
    expect(state).toMatchObject({ spent: 257.75, income: 9080, refunded: 80 });
    expect(state.categories.map(({ id, value }) => [id, value])).toEqual([
      ['dining', 120],
      ['groceries', 45.5],
      ['uncategorized', 12.25],
    ]);
    const strip = state.categories.reduce((sum, { value }) => sum + value, state.refunded);
    expect(strip).toBe(state.spent);
  });

  it("counts only the chosen person's coming charges", () => {
    const recurring = [payment('a', 30, 1), payment('b', 50, 2), payment('c', 7, null)];
    const coming = (scope: string | null) =>
      computeHomeState(baseInput({ recurring, scope })).stillComing;
    expect([coming(null), coming('member:2'), coming('shared')]).toEqual([87, 50, 7]);
  });

  it('keeps a late charge in what is still coming, listed first and off the calendar', () => {
    const state = computeHomeState(
      baseInput({
        recurring: [
          payment('today', 5, null, '2026-12-17'),
          payment('late', 50, null, '2026-12-12'),
          payment('next', 30, null),
        ],
      }),
    );
    expect(state.stillComing).toBe(85);
    expect(state.upcomingCharges.map(({ name, late }) => [name, late])).toEqual([
      ['late', true],
      ['today', false],
      ['next', false],
    ]);
    expect(state.dayMarks.map(({ day, kind }) => [day, kind])).toEqual([
      [17, 'upcoming'],
      [21, 'upcoming'],
    ]);
  });

  it('compares with nothing when the month before has no data', () => {
    expect(computeHomeState(baseInput({ prevMonthDaily: [] })).comparison).toBeNull();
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
      heroMode: state.heroMode,
      planned: 0,
      series: state.paceSeries,
      prevSeries: [],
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

it.each(['left', 'spent'])('rewinds the %s hero and strip through the reporting day', (mode) => {
  const transactions = [
    makeTx({ reportingDate: '2026-12-02', chargedAmount: -55 }),
    makeTx({ reportingDate: '2026-12-05', chargedAmount: 12 }),
    makeTx({ reportingDate: '2026-12-05', chargedAmount: 150, category: 'income' }),
    makeTx({ reportingDate: '2026-12-07', chargedAmount: -80 }),
  ];
  const budgets = mode === 'left' ? [makeBudget(1, 'Food', 200, ['groceries'], transactions)] : [];
  const input = baseInput({ transactions, budgets });
  for (const [day, spent, income, refund] of [
    [1, 0, 0, 0],
    [2, 55, 0, 0],
    [5, 55, 162, 12],
    [17, 135, 162, 12],
  ] as const) {
    const state = computeHomeState(input, day);
    expect(state).toMatchObject({ heroMode: mode, spent, income, refunded: refund });
    expect(state.categories.map((item) => item.value)).toEqual(spent ? [spent - refund] : []);
    if (mode === 'left') expect(state.budgetsLeft.left).toBe(200 - spent);
    expect(state.paceSeries.at(-1)).toEqual({ day, value: mode === 'left' ? 200 - spent : spent });
  }
  expect(computeHomeState(input, 17)).toEqual(computeHomeState(input));
});
