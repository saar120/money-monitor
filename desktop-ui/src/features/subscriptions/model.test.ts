import type { RecurringPayment } from '@shared/api/recurring';
import { describe, expect, it } from 'vitest';
import {
  buildMonthSummary,
  earliestChargeDate,
  effectiveCalendarBounds,
  filterChargesByDay,
  heroSideTotals,
  paymentKey,
  sortPaymentsByYearlyCost,
  subscriptionsPageLight,
} from './model';

function makePayment(overrides: Partial<RecurringPayment> = {}): RecurringPayment {
  return {
    resourceVersion: 1,
    accountId: 1,
    merchantKey: 'a'.repeat(64),
    name: 'Spotify',
    accountName: 'Demo card',
    currencyCode: 'ILS',
    usualAmount: 23.9,
    monthlyCost: 23.9,
    annualCost: 286.8,
    frequency: 'monthly',
    occurrences: 4,
    lastChargeDate: '2026-12-17',
    nextExpectedDate: '2027-01-17',
    confidence: 'likely',
    kind: 'subscription',
    source: 'automatic',
    charges: [],
    ...overrides,
  };
}

describe('buildMonthSummary', () => {
  const payments = [
    makePayment({
      name: 'Notion',
      merchantKey: '1'.repeat(64),
      usualAmount: 46,
      monthlyCost: 46,
      annualCost: 552,
      charges: [
        { date: '2026-11-02', amount: 46, status: 'charged' },
        { date: '2026-12-02', amount: 46, status: 'charged' },
        { date: '2027-01-02', amount: 46, status: 'expected' },
      ],
    }),
    makePayment({
      name: 'Figma',
      merchantKey: '2'.repeat(64),
      usualAmount: 58,
      monthlyCost: 58,
      annualCost: 696,
      charges: [
        { date: '2026-12-21', amount: 58, status: 'expected' },
        { date: '2027-01-21', amount: 58, status: 'expected' },
      ],
    }),
    makePayment({
      name: 'Electric Co',
      merchantKey: '3'.repeat(64),
      usualAmount: 310,
      monthlyCost: 155,
      annualCost: 1860,
      frequency: 'everyTwoMonths',
      charges: [
        { date: '2026-12-21', amount: 310, status: 'expected' },
        { date: '2027-02-21', amount: 310, status: 'expected' },
      ],
    }),
    makePayment({
      name: 'Mixed Day Paid',
      merchantKey: '4'.repeat(64),
      usualAmount: 30,
      monthlyCost: 30,
      annualCost: 360,
      charges: [{ date: '2026-12-21', amount: 30, status: 'charged' }],
    }),
  ];

  it('orders expected before charged and computes remaining total for current month', () => {
    const summary = buildMonthSummary(payments, '2026-12', '2026-12-17');
    expect(summary.headline).toEqual({
      kind: 'remaining',
      totals: [{ currencyCode: 'ILS', amount: 368 }],
    });
    expect(summary.expected.map((c) => c.payment.name)).toEqual(['Figma', 'Electric Co']);
    expect(summary.charged.map((c) => c.payment.name)).toEqual(['Notion', 'Mixed Day Paid']);
    expect(summary.charges.map((c) => c.status)).toEqual([
      'expected',
      'expected',
      'charged',
      'charged',
    ]);
  });

  it('marks day allCharged only when every charge on that day is charged', () => {
    const summary = buildMonthSummary(payments, '2026-12', '2026-12-17');
    const day2 = summary.byDay.get(2);
    expect(day2?.allCharged).toBe(true);
    expect(day2?.hasExpected).toBe(false);

    const day21 = summary.byDay.get(21);
    expect(day21?.charges).toHaveLength(3);
    expect(day21?.allCharged).toBe(false);
    expect(day21?.hasExpected).toBe(true);
  });

  it('uses charged totals for past months and due totals for future months', () => {
    const past = buildMonthSummary(payments, '2026-11', '2026-12-17');
    expect(past.headline).toEqual({
      kind: 'charged',
      totals: [{ currencyCode: 'ILS', amount: 46 }],
    });

    const future = buildMonthSummary(payments, '2027-01', '2026-12-17');
    expect(future.headline).toEqual({
      kind: 'due',
      totals: [{ currencyCode: 'ILS', amount: 104 }],
    });
  });

  it('returns zero in primary currency when nothing remains this month', () => {
    const allPaid = [
      makePayment({
        charges: [{ date: '2026-12-02', amount: 46, status: 'charged' }],
      }),
    ];
    const summary = buildMonthSummary(allPaid, '2026-12', '2026-12-17');
    expect(summary.headline).toEqual({
      kind: 'remaining',
      totals: [{ currencyCode: 'ILS', amount: 0 }],
    });
  });
});

describe('filterChargesByDay', () => {
  it('filters to the chosen day and restores all when cleared', () => {
    const summary = buildMonthSummary(
      [
        makePayment({
          name: 'A',
          charges: [{ date: '2026-12-05', amount: 10, status: 'charged' }],
        }),
        makePayment({
          name: 'B',
          charges: [{ date: '2026-12-21', amount: 20, status: 'expected' }],
        }),
      ],
      '2026-12',
      '2026-12-17',
    );
    expect(filterChargesByDay(summary.charges, 21).map((c) => c.payment.name)).toEqual(['B']);
    expect(filterChargesByDay(summary.charges, null)).toHaveLength(2);
  });
});

describe('effectiveCalendarBounds', () => {
  const payments = [
    makePayment({
      charges: [
        { date: '2026-10-05', amount: 50, status: 'charged' },
        { date: '2027-02-05', amount: 50, status: 'expected' },
      ],
    }),
  ];

  it('matches charge range when viewed month is inside it', () => {
    const bounds = effectiveCalendarBounds(payments, '2026-12', '2026-12-17');
    expect(bounds.minMonth).toBe('2026-10');
    expect(bounds.maxMonth).toBe('2027-02');
  });

  it('allows stepping back in when viewed month sits past a shrunk range', () => {
    const pastLast = effectiveCalendarBounds(payments, '2027-05', '2026-12-17');
    expect(pastLast.maxMonth).toBe('2027-05');
    expect(pastLast.minMonth).toBe('2026-10');

    const beforeFirst = effectiveCalendarBounds(payments, '2026-07', '2026-12-17');
    expect(beforeFirst.minMonth).toBe('2026-07');
    expect(beforeFirst.maxMonth).toBe('2027-02');
  });
});

describe('sorting, totals, and metadata helpers', () => {
  it('sorts payments by annual cost descending then name ascending', () => {
    const sorted = sortPaymentsByYearlyCost([
      makePayment({ name: 'Zeta', annualCost: 500, monthlyCost: 41.67 }),
      makePayment({ name: 'Alpha', annualCost: 500, monthlyCost: 41.67 }),
      makePayment({ name: 'Big', annualCost: 1200, monthlyCost: 100 }),
    ]);
    expect(sorted.map((p) => p.name)).toEqual(['Big', 'Alpha', 'Zeta']);
  });

  it('picks ILS as primary side total and lists other currencies separately', () => {
    const side = heroSideTotals([
      { currencyCode: 'USD', monthlyCost: 20, annualCost: 240 },
      { currencyCode: 'ILS', monthlyCost: 764.7, annualCost: 9176.4 },
      { currencyCode: 'EUR', monthlyCost: 12, annualCost: 144 },
    ]);
    expect(side.primary?.currencyCode).toBe('ILS');
    expect(side.others.map((t) => t.currencyCode)).toEqual(['USD', 'EUR']);
  });

  it('finds earliest charge date and omits page light when empty', () => {
    expect(
      earliestChargeDate(
        makePayment({
          charges: [
            { date: '2026-12-01', amount: 10, status: 'charged' },
            { date: '2026-09-01', amount: 10, status: 'charged' },
          ],
        }),
      ),
    ).toBe('2026-09-01');
    expect(subscriptionsPageLight([], [])).toBeUndefined();
    const light = subscriptionsPageLight(
      [
        makePayment({ name: 'Netflix', annualCost: 600 }),
        makePayment({ name: 'Spotify', annualCost: 300 }),
      ],
      [],
    );
    expect(light).toEqual({ first: '#E50914', second: '#1ED760' });
    expect(paymentKey(makePayment({ accountId: 3, currencyCode: 'USD', merchantKey: 'abc' }))).toBe(
      '3:USD:abc',
    );
  });
});
