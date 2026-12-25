import * as z from 'zod/mini';
import type { TransactionFilters } from '@/api/transactions';
import { parseOwner } from '@/lib/owner';
import { monthRange, thisMonth } from '@/lib/month';
import { date, id, month, oneOf, owner, text } from '@/lib/search-params';

/** Everything that decides what Activity shows is in its address. */
export const activitySearch = z.object({
  /** Absent means this month. A search or a date range looks beyond it. */
  month,
  search: text,
  category: text,
  account: id,
  accountType: oneOf('bank', 'credit_card'),
  owner,
  status: oneOf('completed', 'pending'),
  direction: oneOf('income', 'expense'),
  inclusion: oneOf('included', 'ignored'),
  review: oneOf('needed'),
  startDate: date,
  endDate: date,
  sort: oneOf('date', 'description', 'amount'),
  order: oneOf('asc'),
  /** The transaction whose details are open. */
  transactionId: id,
});
export type ActivitySearch = z.output<typeof activitySearch>;

/** The sort is not a filter, and neither is the search, which has its own way to clear. */
export const noFilters = {
  category: '',
  account: undefined,
  accountType: undefined,
  owner: undefined,
  status: undefined,
  direction: undefined,
  inclusion: undefined,
  review: undefined,
  startDate: undefined,
  endDate: undefined,
} satisfies Partial<ActivitySearch>;

export function hasDateRange({ startDate, endDate }: ActivitySearch): boolean {
  return Boolean(startDate ?? endDate);
}

/** Both dates count as one. */
export function countFilters(search: ActivitySearch): number {
  const names = Object.keys(noFilters) as (keyof typeof noFilters)[];
  const others = names.filter((name) => name !== 'startDate' && name !== 'endDate');
  return others.filter((name) => search[name]).length + Number(hasDateRange(search));
}

const sortColumns = { date: 'date', description: 'description', amount: 'chargedAmount' } as const;

/** What the address asks for, in the server's terms. */
export function toFilters(search: ActivitySearch): TransactionFilters {
  const { direction, inclusion, startDate, endDate } = search;
  const owner = search.owner ? parseOwner(search.owner) : undefined;
  const dates =
    search.search || hasDateRange(search)
      ? { startDate, endDate }
      : monthRange(search.month ?? thisMonth());
  return {
    ...dates,
    search: search.search,
    category: search.category,
    accountId: search.account,
    accountType: search.accountType,
    ownerType: owner?.type,
    ownerMemberId: owner?.memberId ?? undefined,
    status: search.status,
    // Money in is positive.
    minAmount: direction === 'income' ? 0.01 : undefined,
    maxAmount: direction === 'expense' ? -0.01 : undefined,
    ignored: inclusion && inclusion === 'ignored',
    needsReview: search.review && true,
    sortBy: sortColumns[search.sort ?? 'date'],
    sortOrder: search.order ?? 'desc',
  };
}
