import type { Transaction } from '../fixtures.ts';
import { currentLocale } from '../locale-state.ts';
import { t } from '../translations.ts';
export function transactionTotal(data: Transaction[]) {
  const currencies = new Set(data.map((item) => item.currencyCode));
  return currencies.size === 1
    ? {
        value: data.reduce((sum, item) => sum + item.amount, 0),
        currencyCode: data[0]!.currencyCode,
      }
    : null;
}
export function groupTransactions(transactions: Transaction[], currentDate: string) {
  const grouped = new Map<string, Transaction[]>();
  for (const transaction of transactions) {
    const day = transaction.effectiveDate || transaction.occurredAt.slice(0, 10);
    const group = grouped.get(day) ?? [];
    group.push(transaction);
    grouped.set(day, group);
  }

  return [...grouped.entries()]
    .sort(([a], [b]) => b.localeCompare(a))
    .map(([day, data]) => {
      return { id: day, title: dayLabel(day, currentDate), total: transactionTotal(data), data };
    });
}
function dayLabel(day: string, currentDate: string) {
  if (day === currentDate) return t('today');
  const previous = new Date(`${currentDate}T12:00:00Z`);
  previous.setUTCDate(previous.getUTCDate() - 1);
  if (day === previous.toISOString().slice(0, 10)) return t('yesterday');
  return new Intl.DateTimeFormat(currentLocale(), {
    month: 'short',
    day: 'numeric',
  }).format(new Date(`${day}T12:00:00Z`));
}
