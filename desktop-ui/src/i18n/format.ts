import { useLanguage, type Language } from './language';

const symbols: Partial<Record<string, string>> = { ILS: '₪', USD: '$', EUR: '€', GBP: '£' };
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

/** Splits an amount so currency symbol, integer and decimals can be styled apart. */
export function formatAmountParts(
  value: number,
  currency: string,
  options?: { sign?: AmountSign; decimals?: number },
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
  const formatted = numberFormat(decimalsCount).format(Math.abs(normalized));
  const dotIndex = formatted.indexOf('.');
  const integer = dotIndex === -1 ? formatted : formatted.slice(0, dotIndex);
  const decimals = dotIndex === -1 ? '' : formatted.slice(dotIndex);
  const knownSymbol = symbols[currency];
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
  /** `September 2026`. */
  month(value: string): string;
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
  const month = formatter({ month: 'long', year: 'numeric' });
  const monthOnly = formatter({ month: 'long' });
  const weekdayFormatter = formatter({ weekday: language === 'he' ? 'narrow' : 'short' });
  // 2026-11-29 is a Sunday.
  const weekdays = Array.from({ length: 7 }, (_, index) =>
    weekdayFormatter.format(new Date(Date.UTC(2026, 10, 29 + index))),
  );

  function amount(value: number, currency: string) {
    return formatAmountParts(value, currency, { sign: 'never', decimals: 2 }).text;
  }
  return {
    amount,
    signedAmount: (value, currency) =>
      formatAmountParts(value, currency, { sign: 'always', decimals: 2 }).text,
    date: (value, { year = false } = {}) =>
      (year ? dayAndYear : day).format(new Date(`${value.slice(0, 10)}T00:00:00Z`)),
    month: (value) => month.format(new Date(`${value}-01T00:00:00Z`)),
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
