import { describe, expect, it } from 'vitest';
import {
  calendarHeadline,
  calendarRange,
  chargesInMonth,
  isLate,
  monthGrid,
  pageCurl,
  shiftMonth,
  type RecurringCharge,
} from './subscription-calendar.js';

const today = '2026-12-17';
const payment = (currencyCode: string, ...charges: Array<[string, number, string]>) => ({
  currencyCode,
  charges: charges.map(([date, amount, status]) => ({ date, amount, status }) as RecurringCharge),
});
const payments = [
  payment('ILS', ['2026-12-02', 12, 'charged'], ['2027-01-02', 12.5, 'expected']),
  payment('ILS', ['2026-11-18', 20, 'charged'], ['2026-12-18', 21, 'expected']),
  payment('USD', ['2027-01-24', 19, 'expected']),
];

describe('subscription calendar', () => {
  it('describes what is left, due, and already charged per currency', () => {
    expect(calendarHeadline(payments, '2026-12', today)).toEqual({
      kind: 'remaining',
      totals: [{ currencyCode: 'ILS', amount: 21 }],
    });
    expect(calendarHeadline(payments, '2027-01', today)).toEqual({
      kind: 'due',
      totals: [
        { currencyCode: 'ILS', amount: 12.5 },
        { currencyCode: 'USD', amount: 19 },
      ],
    });
    expect(calendarHeadline(payments, '2026-11', today)).toEqual({
      kind: 'charged',
      totals: [{ currencyCode: 'ILS', amount: 20 }],
    });
    expect(calendarHeadline(payments, '2027-02', today).totals).toEqual([
      { currencyCode: 'ILS', amount: 0 },
    ]);
  });

  it('keeps a late charge in what is left, and knows it is late', () => {
    const late = payment('ILS', ['2026-12-12', 50, 'expected']);
    const dueToday = payment('ILS', ['2026-12-17', 7, 'expected']);
    expect(calendarHeadline([...payments, late, dueToday], '2026-12', today).totals).toEqual([
      { currencyCode: 'ILS', amount: 78 },
    ]);
    const charges = [late, dueToday, ...payments].flatMap((entry) => entry.charges);
    expect(charges.filter((charge) => isLate(charge, today))).toEqual(late.charges);
  });

  it('lists upcoming charges first and bounds navigation to months with charges', () => {
    expect(chargesInMonth(payments, '2026-12').map((entry) => entry.date)).toEqual([
      '2026-12-18',
      '2026-12-02',
    ]);
    expect(calendarRange(payments, today)).toEqual({ first: '2026-11', last: '2027-01' });
    expect(calendarRange([], today)).toEqual({ first: '2026-12', last: '2026-12' });
    expect(shiftMonth('2026-12', 1)).toBe('2027-01');
  });

  it('starts every page on a Sunday and keeps six weeks', () => {
    const grid = monthGrid('2027-01');
    expect(grid).toHaveLength(42);
    expect([grid[0], grid[5], grid[41]]).toEqual(['2026-12-27', '2027-01-01', '2027-02-06']);
  });

  it('turns a page from flat on the pad to hanging behind the rings', () => {
    expect(pageCurl(0, 10, 100).every((strip) => strip.angle === 0)).toBe(true);
    expect(pageCurl(1, 10, 100).every((strip) => strip.angle === Math.PI * 1.5)).toBe(true);
    // Mid-turn the bottom edge is folded over while the top is still flat.
    const middle = pageCurl(0.4, 10, 100);
    expect(middle[0].angle).toBe(0);
    expect(middle[9].angle).toBeGreaterThan(Math.PI * 0.9);
  });
});
