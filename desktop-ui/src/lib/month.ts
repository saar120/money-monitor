import { todayInIsrael } from '@shared/dates';

/** A calendar month as `YYYY-MM`. */
export type Month = string;

export function thisMonth(): Month {
  return todayInIsrael().slice(0, 7);
}

export function shiftMonth(month: Month, by: number): Month {
  const [year, number] = parts(month);
  return new Date(Date.UTC(year, number - 1 + by)).toISOString().slice(0, 7);
}

export function daysInMonth(month: Month): number {
  const [year, number] = parts(month);
  return new Date(Date.UTC(year, number, 0)).getUTCDate();
}

export interface DateRange {
  startDate: string;
  endDate: string;
}

export function monthRange(month: Month): DateRange {
  return { startDate: `${month}-01`, endDate: `${month}-${daysInMonth(month)}` };
}

/**
 * The dates to show for a month and the dates to compare them with. This month runs until today
 * and is compared with the same days of the month before; other months are whole on both sides.
 */
export function monthPeriods(
  month: Month,
  today: string,
): { current: DateRange; previous: DateRange; prevMonth: Month; samePoint: boolean } {
  const prevMonth = shiftMonth(month, -1);
  const samePoint = month === today.slice(0, 7);
  const current = monthRange(month);
  const previous = monthRange(prevMonth);
  if (samePoint) {
    current.endDate = today;
    const day = Math.min(daysInMonth(prevMonth), Number(today.slice(8, 10)));
    previous.endDate = `${prevMonth}-${String(day).padStart(2, '0')}`;
  }
  return { current, previous, prevMonth, samePoint };
}

function parts(month: Month): [year: number, month: number] {
  return [Number(month.slice(0, 4)), Number(month.slice(5, 7))];
}
