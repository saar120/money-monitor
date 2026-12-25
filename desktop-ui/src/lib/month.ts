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

export function monthRange(month: Month): { startDate: string; endDate: string } {
  const [year, number] = parts(month);
  const days = new Date(Date.UTC(year, number, 0)).getUTCDate();
  return { startDate: `${month}-01`, endDate: `${month}-${days}` };
}

function parts(month: Month): [year: number, month: number] {
  return [Number(month.slice(0, 4)), Number(month.slice(5, 7))];
}
