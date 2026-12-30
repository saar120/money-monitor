import { useLanguage, type Language } from './language';

export const currencySymbols: Partial<Record<string, string>> = {
  ILS: '₪',
  USD: '$',
  EUR: '€',
  GBP: '£',
};
const locales: Record<Language, string> = { en: 'en-US', he: 'he-IL' };
const numberFormatters = new Map<number, Intl.NumberFormat>();

function numberFormat(decimals: number): Intl.NumberFormat {
  let formatter = numberFormatters.get(decimals);
  if (!formatter) {
    formatter = new Intl.NumberFormat('en-US', {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    });
    numberFormatters.set(decimals, formatter);
  }
  return formatter;
}

export type AmountSign = 'auto' | 'always' | 'never';

export interface AmountParts {
  sign: '' | '−' | '+';
  symbol: string;
  integer: string;
  decimals: string;
  suffix: string;
  /** Full formatted amount, e.g. `−₪3,548.96`. */
  text: string;
}

/** `950`, `1.2k`, `14k`, `1.5M`, for places too small for the whole amount. */
function compactNumber(value: number): string {
  if (value >= 999_500) return `${(value / 1_000_000).toFixed(1)}M`;
  if (value >= 9_950) return `${Math.round(value / 1000)}k`;
  if (value >= 999.5) return `${(value / 1000).toFixed(1)}k`;
  return String(Math.round(value));
}

/** Splits an amount so currency symbol, integer and decimals can be styled apart. */
export function formatAmountParts(
  value: number,
  currency: string,
  options?: { sign?: AmountSign; decimals?: number; compact?: boolean },
): AmountParts {
  const signMode = options?.sign ?? 'auto';
  const decimalsCount = options?.decimals ?? 2;
  const normalized = Object.is(value, -0) ? 0 : value;
  const sign: '' | '−' | '+' =
    signMode === 'never'
      ? ''
      : normalized < 0
        ? '−'
        : signMode === 'always' && normalized > 0
          ? '+'
          : '';
  const formatted = options?.compact
    ? compactNumber(Math.abs(normalized))
    : numberFormat(decimalsCount).format(Math.abs(normalized));
  const dotIndex = formatted.indexOf('.');
  const whole = dotIndex === -1 || Boolean(options?.compact);
  const integer = whole ? formatted : formatted.slice(0, dotIndex);
  const decimals = whole ? '' : formatted.slice(dotIndex);
  const knownSymbol = currencySymbols[currency];
  const symbol = knownSymbol ?? '';
  const suffix = knownSymbol ? '' : ` ${currency}`;
  return {
    sign,
    symbol,
    integer,
    decimals,
    suffix,
    text: `${sign}${symbol}${integer}${decimals}${suffix}`,
  };
}

export interface Format {
  /** Without a sign: `₪1,234.50`. The words around it say whether it was spent or earned. */
  amount(value: number, currency: string): string;
  /** With a sign, for a ledger: `−₪42.50`, `+₪30.00`. */
  signedAmount(value: number, currency: string): string;
  /** A calendar date: `Sep 12` or `Sep 12, 2026`. */
  date(value: string, options?: { year?: boolean }): string;
  /** `September 30`. */
  longDate(value: string): string;
  /** `Saturday, Sep 5`. */
  weekdayDate(value: string): string;
  /** `Friday 11`, where the month is already on screen. `short` gives `Fri 11`. */
  weekdayDay(value: string, options?: { short?: boolean }): string;
  /** `September 2026`. */
  month(value: string): string;
  /** `Sep`, for the axis of a chart. */
  monthShort(value: string): string;
  /** Month name and year separately, for calendar headers. */
  monthParts(value: string): { month: string; year: string };
  /** Seven weekday headers starting on Sunday (`Sun..Sat` / `א׳..ש׳`). */
  weekdaysShort(): readonly string[];
}

function createFormat(language: Language): Format {
  const formatter = (options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(locales[language], { timeZone: 'UTC', ...options });
  const day = formatter({ month: 'short', day: 'numeric' });
  const dayAndYear = formatter({ month: 'short', day: 'numeric', year: 'numeric' });
  const longDay = formatter({ month: 'long', day: 'numeric' });
  const weekdayDate = formatter({ weekday: 'long', month: 'short', day: 'numeric' });
  const weekdayLong = formatter({ weekday: 'long' });
  const weekdayShort = formatter({ weekday: 'short' });
  const month = formatter({ month: 'long', year: 'numeric' });
  const monthOnly = formatter({ month: 'long' });
  const monthShort = formatter({ month: 'short' });
  const weekdayFormatter = formatter({ weekday: language === 'he' ? 'narrow' : 'short' });
  // 2026-11-29 is a Sunday.
  const weekdays = Array.from({ length: 7 }, (_, index) =>
    weekdayFormatter.format(new Date(Date.UTC(2026, 10, 29 + index))),
  );

  const utc = (value: string) => new Date(`${value.slice(0, 10)}T00:00:00Z`);

  function amount(value: number, currency: string) {
    return formatAmountParts(value, currency, { sign: 'never', decimals: 2 }).text;
  }
  return {
    amount,
    signedAmount: (value, currency) =>
      formatAmountParts(value, currency, { sign: 'always', decimals: 2 }).text,
    date: (value, { year = false } = {}) => (year ? dayAndYear : day).format(utc(value)),
    longDate: (value) => longDay.format(utc(value)),
    weekdayDate: (value) => weekdayDate.format(utc(value)),
    weekdayDay: (value, { short = false } = {}) =>
      `${(short ? weekdayShort : weekdayLong).format(utc(value))} ${utc(value).getUTCDate()}`,
    month: (value) => month.format(new Date(`${value}-01T00:00:00Z`)),
    monthShort: (value) => monthShort.format(new Date(`${value}-01T00:00:00Z`)),
    monthParts: (value) => ({
      month: monthOnly.format(new Date(`${value}-01T00:00:00Z`)),
      year: value.slice(0, 4),
    }),
    weekdaysShort: () => weekdays,
  };
}

const formats: Record<Language, Format> = { en: createFormat('en'), he: createFormat('he') };

/** Numbers and dates in today's language. Amounts read the same in both. */
export function useFormat(): Format {
  return formats[useLanguage()];
}
