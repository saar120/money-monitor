import type { Account, AccountBalancePoint } from '@/api/accounts';
import type { Transaction } from '@/api/transactions';

type Entry = Pick<Account, 'accountType' | 'balance' | 'nextCharge' | 'isActive'>;

export function wallet<T extends Entry>(accounts: readonly T[]) {
  const banks = accounts.filter((a) => a.isActive && a.accountType === 'bank');
  const cards = accounts.filter((a) => a.isActive && a.accountType === 'credit_card');
  const balances = banks.flatMap((a) => (a.balance == null ? [] : [a.balance]));
  const charges = cards.flatMap((a) => (a.nextCharge ? [a.nextCharge] : []));
  const bank = balances.length
    ? balances.reduce((sum, value) => sum + Math.round(value * 100), 0) / 100
    : null;
  const payment =
    cards.length && charges.length === cards.length
      ? {
          amount: charges.reduce((sum, c) => sum - Math.round(c.amount * 100), 0) / 100,
          date: charges.map((c) => c.date).sort()[0] as string,
        }
      : null;
  return { banks, cards, off: accounts.filter((a) => !a.isActive), bank, payment };
}

export function masked(number: string | null) {
  const digits = number?.replace(/\D/g, '');
  return digits ? '•••• ' + digits.slice(-4) : '';
}

export function movements(points: AccountBalancePoint[], rows: Transaction[]) {
  const byDate = new Map<string, Transaction>();
  for (const row of rows) {
    const date = row.date.slice(0, 10);
    if (
      !row.ignored &&
      row.status === 'completed' &&
      Math.abs(row.chargedAmount) > Math.abs(byDate.get(date)?.chargedAmount ?? 0)
    )
      byDate.set(date, row);
  }
  const result = new Map<string, Transaction>();
  for (const point of points
    .filter((p) => byDate.has(p.date))
    .sort(
      (a, b) =>
        Math.abs(byDate.get(b.date)?.chargedAmount ?? 0) -
        Math.abs(byDate.get(a.date)?.chargedAmount ?? 0),
    )) {
    if (
      [...result.keys()].some(
        (date) => Math.abs(Date.parse(date) - Date.parse(point.date)) < 8 * 86400000,
      )
    )
      continue;
    const row = byDate.get(point.date);
    if (row) result.set(point.date, row);
    if (result.size === 2) break;
  }
  return result;
}
