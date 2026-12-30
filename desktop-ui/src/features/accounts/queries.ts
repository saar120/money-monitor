import { todayInIsrael } from '@shared/dates';
import { accountQueries } from '@/api/accounts';
import { transactionQueries } from '@/api/transactions';
export function history(id: number) {
  const to = todayInIsrael();
  const from = new Date(Date.parse(to) - 89 * 86400000).toISOString().slice(0, 10);
  return accountQueries.balanceHistory(id, { from, to });
}
export function recent(id: number) {
  return transactionQueries.list({ accountId: id, sortBy: 'date', sortOrder: 'desc' });
}
