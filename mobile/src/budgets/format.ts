import { formatFigureParts } from '@/design/tokens';
import { currentLocale } from '@/locale-state';

export const wholeAmount = (value: number, currencyCode: string) =>
  formatFigureParts(value, currencyCode, { decimals: 0, sign: 'never' });

/** Keeps an amount left to right inside a Hebrew sentence. */
export const isolate = (text: string) => `\u2066${text}\u2069`;

export function formatDayMonth(date: string) {
  return new Intl.DateTimeFormat(currentLocale(), {
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  }).format(new Date(`${date}T12:00:00Z`));
}
