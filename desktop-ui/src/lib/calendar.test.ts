import { describe, expect, it } from 'vitest';
import { calendarLayout } from './calendar';

describe('calendarLayout', () => {
  it('uses only the weeks each month needs (4, 5, and 6)', () => {
    // Feb 2026 starts on Sunday and has 28 days -> exactly 4 weeks.
    const feb = calendarLayout({ month: '2026-02', width: 652, height: 470 });
    expect(feb.weeks).toBe(4);
    expect(feb.cells).toHaveLength(28);
    expect(feb.cells.every((cell) => cell.inMonth)).toBe(true);

    // Dec 2026 starts on Tuesday and has 31 days -> 5 weeks (2 leading, 2 trailing).
    const dec = calendarLayout({ month: '2026-12', width: 652, height: 470 });
    expect(dec.weeks).toBe(5);
    expect(dec.cells).toHaveLength(35);
    expect(dec.cells[0]).toMatchObject({
      date: '2026-11-29',
      day: 29,
      inMonth: false,
      monthOffset: -1,
    });
    expect(dec.cells[34]).toMatchObject({
      date: '2027-01-02',
      day: 2,
      inMonth: false,
      monthOffset: 1,
    });

    // Aug 2026 starts on Saturday and has 31 days -> 6 weeks.
    const aug = calendarLayout({ month: '2026-08', width: 652, height: 470 });
    expect(aug.weeks).toBe(6);
    expect(aug.cells).toHaveLength(42);
    expect(aug.days.get(1)?.weekday).toBe(6);
    expect(aug.days.get(31)?.row).toBe(5);
  });

  it('handles leap years and year-crossing overflow dates', () => {
    const leap = calendarLayout({ month: '2028-02', width: 600, height: 440 });
    expect(leap.daysInMonth).toBe(29);
    expect(leap.days.get(29)?.date).toBe('2028-02-29');

    const jan = calendarLayout({ month: '2026-01', width: 600, height: 440 });
    // Jan 1 2026 is Thursday (weekday 4), so Sunday is Dec 28 2025.
    expect(jan.cells[0]).toMatchObject({ date: '2025-12-28', day: 28, monthOffset: -1 });
  });

  it('mirrors column indices and x coordinates in RTL', () => {
    const ltr = calendarLayout({ month: '2026-12', width: 736, height: 470, direction: 'ltr' });
    const rtl = calendarLayout({ month: '2026-12', width: 736, height: 470, direction: 'rtl' });

    for (let day = 1; day <= 31; day++) {
      const a = ltr.days.get(day)!;
      const b = rtl.days.get(day)!;
      expect(a.weekday).toBe(b.weekday);
      expect(a.column + b.column).toBe(6);
      expect(a.x + b.x).toBeCloseTo(736, 5);
      expect(a.y).toBeCloseTo(b.y, 5);
    }
  });

  it('clamps markScale between 0.74 and 1.3 per specification', () => {
    const tiny = calendarLayout({ month: '2026-08', width: 320, height: 280 });
    expect(tiny.markScale).toBe(0.74);

    const mid = calendarLayout({ month: '2026-12', width: 652, height: 470 });
    expect(mid.markScale).toBeGreaterThan(0.74);
    expect(mid.markScale).toBeLessThan(1.3);
    expect(mid.markScale).toBeCloseTo(Math.min(mid.cellWidth / 88, mid.cellHeight / 78), 6);

    const huge = calendarLayout({ month: '2026-02', width: 1200, height: 900 });
    expect(huge.markScale).toBe(1.3);
  });
});
