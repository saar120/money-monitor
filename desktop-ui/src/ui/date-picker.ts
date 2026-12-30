/** Pure calendar grid and typed-date parsing helpers for `DateField` and `MonthMenu`. */

export interface CalendarCell {
  iso: string;
  day: number;
  inMonth: boolean;
}

const isoDatePattern = /^(\d{4})-(\d{2})-(\d{2})$/;
const dmyPattern = /^(\d{1,2})[/. -](\d{1,2})[/. -](\d{4})$/;
const isoMonthPattern = /^(\d{4})-(\d{1,2})$/;

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function isValidIsoDate(value: string): boolean {
  const match = isoDatePattern.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
  );
}

/** Parses `YYYY-MM-DD`, `DD/MM/YYYY`, or `DD.MM.YYYY` into a canonical `YYYY-MM-DD` string. */
export function parseTypedDate(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  if (isoDatePattern.test(trimmed)) {
    return isValidIsoDate(trimmed) ? trimmed : null;
  }

  const dmy = dmyPattern.exec(trimmed);
  if (dmy) {
    const day = Number(dmy[1]);
    const month = Number(dmy[2]);
    const year = Number(dmy[3]);
    const candidate = `${year}-${pad2(month)}-${pad2(day)}`;
    return isValidIsoDate(candidate) ? candidate : null;
  }

  return null;
}

/** `2026-12-16` as people here write it: `16/12/2026`. */
export function showDate(iso: string): string {
  return iso ? iso.split('-').reverse().join('/') : '';
}

/** Parses `YYYY-MM` or `MM/YYYY` into a canonical `YYYY-MM` string. */
export function parseTypedMonth(input: string): string | null {
  const trimmed = input.trim();
  const ym = isoMonthPattern.exec(trimmed);
  if (ym) {
    const year = Number(ym[1]);
    const month = Number(ym[2]);
    if (year >= 1900 && year <= 2200 && month >= 1 && month <= 12) {
      return `${year}-${pad2(month)}`;
    }
  }
  const my = /^(\d{1,2})[/. -](\d{4})$/.exec(trimmed);
  if (my) {
    const month = Number(my[1]);
    const year = Number(my[2]);
    if (year >= 1900 && year <= 2200 && month >= 1 && month <= 12) {
      return `${year}-${pad2(month)}`;
    }
  }
  return null;
}

/** Builds a Sunday-first 6-week (42-cell) calendar grid for a `YYYY-MM` month. */
export function buildMonthGrid(month: string): CalendarCell[] {
  const year = Number(month.slice(0, 4));
  const monthIndex = Number(month.slice(5, 7)) - 1;
  const firstDay = new Date(Date.UTC(year, monthIndex, 1));
  // Week starts on Sunday (getUTCDay() === 0).
  const leading = firstDay.getUTCDay();
  const start = new Date(Date.UTC(year, monthIndex, 1 - leading));

  const cells: CalendarCell[] = [];
  for (let i = 0; i < 42; i++) {
    const current = new Date(start.getTime() + i * 86_400_000);
    const y = current.getUTCFullYear();
    const m = current.getUTCMonth();
    const d = current.getUTCDate();
    cells.push({
      iso: `${y}-${pad2(m + 1)}-${pad2(d)}`,
      day: d,
      inMonth: y === year && m === monthIndex,
    });
  }
  return cells;
}

export function addDaysIso(iso: string, days: number): string {
  const year = Number(iso.slice(0, 4));
  const month = Number(iso.slice(5, 7)) - 1;
  const day = Number(iso.slice(8, 10));
  const next = new Date(Date.UTC(year, month, day + days));
  return `${next.getUTCFullYear()}-${pad2(next.getUTCMonth() + 1)}-${pad2(next.getUTCDate())}`;
}

export function isDateDisabled(iso: string, min?: string, max?: string): boolean {
  if (min && iso < min) return true;
  if (max && iso > max) return true;
  return false;
}
