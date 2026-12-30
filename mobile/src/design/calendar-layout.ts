export interface CalendarLayoutPadding {
  top?: number;
  bottom?: number;
  inline?: number;
}

export interface CalendarLayoutInput {
  /** Calendar month as `YYYY-MM`. */
  month: string;
  /** Container width in points. */
  width: number;
  /** Container height in points. */
  height: number;
  direction?: 'ltr' | 'rtl';
  padding?: CalendarLayoutPadding;
}

export interface CalendarCell {
  /** ISO calendar date `YYYY-MM-DD`. */
  date: string;
  /** Day of month (1..31). */
  day: number;
  /** True when the cell belongs to the requested month. */
  inMonth: boolean;
  /** `-1` for leading overflow, `0` for current month, `1` for trailing overflow. */
  monthOffset: -1 | 0 | 1;
  /** 0-based week row (`0..weeks - 1`). */
  row: number;
  /** 0-based day of week (`0 = Sunday .. 6 = Saturday`). */
  weekday: number;
  /** 0-based visual column from the left edge (mirrored in RTL). */
  column: number;
  /** Cell centre X from the left edge in points. */
  x: number;
  /** Cell centre Y from the top edge in points. */
  y: number;
}

export interface CalendarWeekdaySlot {
  weekday: number;
  column: number;
  x: number;
}

export interface CalendarLayout {
  month: string;
  weeks: 4 | 5 | 6;
  daysInMonth: number;
  cellWidth: number;
  cellHeight: number;
  weekdays: readonly CalendarWeekdaySlot[];
  cells: readonly CalendarCell[];
  /** Lookup of in-month cells by day number (`1..daysInMonth`). */
  days: ReadonlyMap<number, CalendarCell>;
}

function pad2(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

function formatUtcDate(date: Date): string {
  return `${date.getUTCFullYear()}-${pad2(date.getUTCMonth() + 1)}-${pad2(date.getUTCDate())}`;
}

/**
 * Mark diameter on the iPhone Home calendar: `14 + 8.2 * log10(amount)`, clamped to `29..44`.
 * Matches `6-iphone.md` and `phone2.html`.
 */
export function phoneMarkSize(amount: number): number {
  const positive = Math.max(1, Math.abs(amount));
  return Math.round(Math.max(29, Math.min(44, 14 + Math.log10(positive) * 8.2)));
}

/**
 * Computes day centres and grid dimensions for the exact weeks a month needs (4, 5, or 6) inside a
 * fixed-height card so the card never changes height when turning months.
 */
export function calendarLayout({
  month,
  width,
  height,
  direction = 'ltr',
  padding,
}: CalendarLayoutInput): CalendarLayout {
  const year = Number(month.slice(0, 4));
  const monthIndex = Number(month.slice(5, 7)) - 1;
  const firstWeekday = new Date(Date.UTC(year, monthIndex, 1)).getUTCDay();
  const daysInMonth = new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
  const weeks = Math.ceil((firstWeekday + daysInMonth) / 7) as 4 | 5 | 6;

  const padInline = padding?.inline ?? 10;
  const padTop = padding?.top ?? 88;
  const padBottom = padding?.bottom ?? 14;

  const gridWidth = Math.max(0, width - padInline * 2);
  const gridHeight = Math.max(0, height - padTop - padBottom);
  const cellWidth = gridWidth / 7;
  const cellHeight = gridHeight / weeks;

  const toColumn = (weekday: number) => (direction === 'rtl' ? 6 - weekday : weekday);

  const weekdays: CalendarWeekdaySlot[] = Array.from({ length: 7 }, (_, weekday) => {
    const column = toColumn(weekday);
    return { weekday, column, x: padInline + cellWidth * (column + 0.5) };
  });

  const cells: CalendarCell[] = [];
  const days = new Map<number, CalendarCell>();
  const totalCells = weeks * 7;

  for (let index = 0; index < totalCells; index++) {
    const dayNumber = index - firstWeekday + 1;
    const utcDate = new Date(Date.UTC(year, monthIndex, dayNumber));
    const row = Math.floor(index / 7);
    const weekday = index % 7;
    const column = toColumn(weekday);
    const monthOffset: -1 | 0 | 1 = dayNumber < 1 ? -1 : dayNumber > daysInMonth ? 1 : 0;
    const cell: CalendarCell = {
      date: formatUtcDate(utcDate),
      day: utcDate.getUTCDate(),
      inMonth: monthOffset === 0,
      monthOffset,
      row,
      weekday,
      column,
      x: padInline + cellWidth * (column + 0.5),
      y: padTop + cellHeight * (row + 0.5),
    };
    cells.push(cell);
    if (cell.inMonth) days.set(cell.day, cell);
  }

  return {
    month,
    weeks,
    daysInMonth,
    cellWidth,
    cellHeight,
    weekdays,
    cells,
    days,
  };
}
