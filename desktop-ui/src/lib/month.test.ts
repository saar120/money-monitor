import { expect, it } from 'vitest';
import { monthRange, shiftMonth } from './month';

it('moves across years', () => {
  expect(shiftMonth('2026-01', -1)).toBe('2025-12');
  expect(shiftMonth('2025-12', 2)).toBe('2026-02');
});

it('ends on the last day, also in a leap year', () => {
  expect(monthRange('2028-02')).toEqual({ startDate: '2028-02-01', endDate: '2028-02-29' });
  expect(monthRange('2026-09').endDate).toBe('2026-09-30');
});
