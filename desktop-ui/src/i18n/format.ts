import { useLanguage, type Language } from './language';

const symbols: Partial<Record<string, string>> = { ILS: '₪', USD: '$', EUR: '€', GBP: '£' };
const locales: Record<Language, string> = { en: 'en-US', he: 'he-IL' };
const twoDecimals = new Intl.NumberFormat('en-US', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export interface Format {
  /** Without a sign: `₪1,234.50`. The words around it say whether it was spent or earned. */
  amount(value: number, currency: string): string;
  /** With a sign, for a ledger: `−₪42.50`, `+₪30.00`. */
  signedAmount(value: number, currency: string): string;
  /** A calendar date: `Sep 12` or `Sep 12, 2026`. */
  date(value: string, options?: { year?: boolean }): string;
  /** `September 2026`. */
  month(value: string): string;
}

function createFormat(language: Language): Format {
  const formatter = (options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(locales[language], { timeZone: 'UTC', ...options });
  const day = formatter({ month: 'short', day: 'numeric' });
  const dayAndYear = formatter({ month: 'short', day: 'numeric', year: 'numeric' });
  const month = formatter({ month: 'long', year: 'numeric' });

  function amount(value: number, currency: string) {
    const number = twoDecimals.format(Math.abs(value));
    const symbol = symbols[currency];
    return symbol ? `${symbol}${number}` : `${number} ${currency}`;
  }
  return {
    amount,
    signedAmount: (value, currency) =>
      `${value < 0 ? '−' : value > 0 ? '+' : ''}${amount(value, currency)}`,
    date: (value, { year = false } = {}) =>
      (year ? dayAndYear : day).format(new Date(`${value.slice(0, 10)}T00:00:00Z`)),
    month: (value) => month.format(new Date(`${value}-01T00:00:00Z`)),
  };
}

const formats: Record<Language, Format> = { en: createFormat('en'), he: createFormat('he') };

/** Numbers and dates in today's language. Amounts read the same in both. */
export function useFormat(): Format {
  return formats[useLanguage()];
}
