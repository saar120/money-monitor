import { describe, expect, it } from 'vitest';
import { monthPeriods, monthRange, shiftMonth } from './month';

it('moves across years', () => {
  expect(shiftMonth('2026-01', -1)).toBe('2025-12');
  expect(shiftMonth('2025-12', 2)).toBe('2026-02');
});

it('ends on the last day, also in a leap year', () => {
  expect(monthRange('2028-02')).toEqual({ startDate: '2028-02-01', endDate: '2028-02-29' });
  expect(monthRange('2026-09').endDate).toBe('2026-09-30');
});

describe('monthPeriods', () => {
  it('compares current month to the same day of previous month', () => {
    const ranges = monthPeriods('2026-09', '2026-09-15');
    expect(ranges.current).toEqual({ startDate: '2026-09-01', endDate: '2026-09-15' });
    expect(ranges.previous).toEqual({ startDate: '2026-08-01', endDate: '2026-08-15' });
    expect(ranges.samePoint).toBe(true);
  });

  it('compares a short past month against the full previous month (never clipping day 31)', () => {
    const ranges = monthPeriods('2026-06', '2026-09-15');
    expect(ranges.current).toEqual({ startDate: '2026-06-01', endDate: '2026-06-30' });
    expect(ranges.previous).toEqual({ startDate: '2026-05-01', endDate: '2026-05-31' });
    expect(ranges.samePoint).toBe(false);
  });
});
