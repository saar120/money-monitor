import { describe, expect, it } from 'vitest';
import {
  addDaysIso,
  buildMonthGrid,
  isDateDisabled,
  parseTypedDate,
  parseTypedMonth,
  showDate,
} from './date-picker';

describe('date-picker helpers', () => {
  it('parses ISO and day-first typed dates and rejects impossible calendar dates', () => {
    expect(parseTypedDate('2026-12-16')).toBe('2026-12-16');
    expect(parseTypedDate('16/12/2026')).toBe('2026-12-16');
    expect(parseTypedDate('5.2.2026')).toBe('2026-02-05');
    expect(parseTypedDate('2026-02-29')).toBeNull();
    expect(parseTypedDate('2024-02-29')).toBe('2024-02-29');
    expect(parseTypedDate('not a date')).toBeNull();
    expect(showDate('2026-12-16')).toBe('16/12/2026');
    expect(showDate('')).toBe('');
  });

  it('parses YYYY-MM and MM/YYYY typed months', () => {
    expect(parseTypedMonth('2026-8')).toBe('2026-08');
    expect(parseTypedMonth('12/2026')).toBe('2026-12');
    expect(parseTypedMonth('2026-13')).toBeNull();
  });

  it('builds a 42-cell grid starting on Sunday', () => {
    // 2026-12-01 is a Tuesday, so Sunday Nov 29 is cell 0 and Tue Dec 1 is cell 2.
    const cells = buildMonthGrid('2026-12');
    expect(cells).toHaveLength(42);
    expect(cells[0]).toEqual({ iso: '2026-11-29', day: 29, inMonth: false });
    expect(cells[2]).toEqual({ iso: '2026-12-01', day: 1, inMonth: true });
    expect(cells[32]).toEqual({ iso: '2026-12-31', day: 31, inMonth: true });
  });

  it('steps across month/year boundaries and checks bounds', () => {
    expect(addDaysIso('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDaysIso('2026-03-01', -1)).toBe('2026-02-28');
    expect(isDateDisabled('2026-01-10', '2026-01-15')).toBe(true);
    expect(isDateDisabled('2026-01-15', '2026-01-15', '2026-01-20')).toBe(false);
    expect(isDateDisabled('2026-01-21', '2026-01-15', '2026-01-20')).toBe(true);
  });
});
