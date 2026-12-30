import { currencySymbol } from './design/tokens.ts';
import { currentLanguage, currentLocale } from './locale-state.ts';
import { t } from './translations.ts';

/** The same form as `formatFigureParts`: the sign, the currency and the digits without spaces. */
function hebrewCurrency(value: number, currencyCode: string, precise: boolean, signed: boolean) {
  const digits = new Intl.NumberFormat('en-IL', {
    minimumFractionDigits: precise ? 2 : 0,
    maximumFractionDigits: precise ? 2 : 0,
  }).format(Math.abs(value));
  const amount = currencySymbol(currencyCode) + digits;
  if (!signed || value === 0) return amount;
  // The left-to-right mark keeps the sign on the number's left inside right-to-left text.
  return `\u200e${value > 0 ? '+' : '−'}${amount}`;
}

function shekelAmount(value: number, precise: boolean) {
  if (currentLanguage() === 'he') {
    return hebrewCurrency(Math.abs(value), 'ILS', precise, false);
  }
  const number = new Intl.NumberFormat('en-IL', {
    minimumFractionDigits: precise ? 2 : 0,
    maximumFractionDigits: precise ? 2 : 0,
  }).format(Math.abs(value));
  return `₪${number}`;
}

export function formatShekels(value: number, precise = false): string {
  if (currentLanguage() === 'he') return hebrewCurrency(value, 'ILS', precise, true);
  const absolute = shekelAmount(value, precise);
  if (value > 0) return `+${absolute}`;
  if (value < 0) return `−${absolute}`;
  return absolute;
}

export function formatUnsignedShekels(value: number): string {
  return shekelAmount(value, false);
}

export function formatMoney(value: number, currencyCode = 'ILS', precise = false): string {
  if (currencyCode === 'ILS') return formatShekels(value, precise);
  if (currentLanguage() === 'he') return hebrewCurrency(value, currencyCode, precise, true);
  const formatted = new Intl.NumberFormat(currentLocale(), {
    style: 'currency',
    currency: currencyCode,
    currencyDisplay: 'narrowSymbol',
    minimumFractionDigits: precise ? 2 : 0,
    maximumFractionDigits: precise ? 2 : 0,
  })
    .format(Math.abs(value))
    .replace('US$', '$'); // Hermes on iOS ignores narrowSymbol.
  if (value > 0) return `+${formatted}`;
  if (value < 0) return `−${formatted}`;
  return formatted;
}

export function formatUnsignedMoney(value: number, currencyCode = 'ILS', precise = false): string {
  if (currentLanguage() === 'he')
    return hebrewCurrency(Math.abs(value), currencyCode, precise, false);
  const formatted = formatMoney(Math.abs(value), currencyCode, precise);
  return formatted.startsWith('+') ? formatted.slice(1) : formatted;
}

export function spendingTotal(value: number, currencyCode = 'ILS') {
  return {
    amount: formatUnsignedMoney(value, currencyCode),
    label: value > 0 ? t('netSpent') : value < 0 ? t('netReceived') : t('noNetSpending'),
  } as const;
}

export function formatSpendingChange(value: number, currencyCode = 'ILS'): string {
  if (value === 0) return t('noChange');
  return t(value > 0 ? 'amountMoreSpent' : 'amountLessSpent', {
    amount: formatUnsignedMoney(value, currencyCode),
  });
}

export function formatSpendingComparison(value: number, currencyCode = 'ILS'): string {
  if (value === 0) return t('unchangedFromLastMonth');
  return t(value > 0 ? 'moreSpentThanLastMonth' : 'lessSpentThanLastMonth', {
    amount: formatUnsignedMoney(value, currencyCode),
  });
}

// Both inputs are Mac-calculated, posted/included overview aggregates in the same currency.
export function overviewCashFlow(income: number, spending: number): number {
  return Math.round((income - spending + Number.EPSILON) * 100) / 100;
}

export function cashFlowSummary(months: ReadonlyArray<{ income: number; spending: number }>) {
  const income = months.reduce((sum, month) => sum + month.income, 0);
  const spending = months.reduce((sum, month) => sum + month.spending, 0);
  const total = overviewCashFlow(income, spending);
  const average = months.length
    ? Math.round((total / months.length + Number.EPSILON) * 100) / 100
    : 0;
  return { average, income, spending, total };
}

/** Categories by their largest month, so that one big month is enough to be named in the chart. */
export function monthlyCategoryNames(
  months: ReadonlyArray<{ categories: ReadonlyArray<{ name: string; spent: number }> }>,
): string[] {
  const peaks = new Map<string, number>();
  for (const month of months) {
    for (const category of month.categories) {
      peaks.set(category.name, Math.max(peaks.get(category.name) ?? 0, category.spent));
    }
  }
  return [...peaks]
    .sort(
      ([leftName, left], [rightName, right]) => right - left || leftName.localeCompare(rightName),
    )
    .map(([name]) => name);
}

export function monthlyCategorySpending(month: {
  categories: ReadonlyArray<{ spent: number }>;
}): number {
  return month.categories.reduce((total, category) => total + Math.max(0, category.spent), 0);
}

export function categoryTransactions<T extends { category: string }>(
  transactions: ReadonlyArray<T>,
  category: string,
): T[] {
  return transactions.filter((transaction) => transaction.category === category);
}

export function niceChartMaximum(value: number, divisions = 4): number {
  if (value <= 0) return divisions;
  const roughStep = value / divisions;
  const magnitude = 10 ** Math.floor(Math.log10(roughStep));
  const normalized = roughStep / magnitude;
  const niceStep = normalized <= 1 ? 1 : normalized <= 2 ? 2 : normalized <= 5 ? 5 : 10;
  return niceStep * magnitude * divisions;
}

export function formatCompactNumber(value: number): string {
  if (value === 0) return '0';
  if (value >= 1_000) return `${Math.round(value / 1_000)}K`;
  return String(Math.round(value));
}

export type CategoryRanking = 'spending' | 'changes';

export function rankCategories<T extends { spent: number; previous: number }>(
  categories: readonly T[],
  ranking: CategoryRanking,
) {
  return categories
    .map((category) => ({
      category,
      value:
        ranking === 'spending'
          ? category.spent
          : (Math.round(category.spent * 100) - Math.round(category.previous * 100)) / 100,
    }))
    .filter(({ value }) => (ranking === 'spending' ? value > 0 : value !== 0))
    .sort((a, b) => Math.abs(b.value) - Math.abs(a.value));
}
