import type { Transaction, TransactionsResponse } from '@shared/api/transactions';
import { queryOptions } from '@tanstack/react-query';
import { http } from '@/api/http';
import type { TransactionFilters } from '@/api/transactions';

const PAGE_SIZE = 500;
const LAST_VISIT_KEY = 'money-monitor:last-home-visit';

/**
 * Loads every transaction for the selected month and scope in pages of 500.
 * Stops when `hasMore` is false or a page brings no new transaction ids (preventing infinite loops).
 */
export function monthTransactionsQuery(filters: TransactionFilters) {
  return queryOptions({
    queryKey: ['transactions', 'home-month', filters] as const,
    queryFn: async ({ signal }): Promise<Transaction[]> => {
      const seen = new Set<number>();
      const collected: Transaction[] = [];
      let offset = 0;

      for (;;) {
        const page = await http.get<TransactionsResponse>('/transactions', {
          query: {
            ...filters,
            offset,
            limit: PAGE_SIZE,
            sortBy: 'date',
            sortOrder: 'desc',
          },
          signal,
        });

        let added = 0;
        for (const tx of page.transactions) {
          if (seen.has(tx.id)) continue;
          seen.add(tx.id);
          collected.push(tx);
          added++;
        }

        if (!page.pagination.hasMore || added === 0) break;
        offset = page.pagination.offset + page.pagination.limit;
      }

      return collected;
    },
  });
}

/** Top transactions needing review across all dates and owners so confirming slides the next one in. */
export function homeReviewQueueQuery() {
  return queryOptions({
    queryKey: ['transactions', 'home-review-queue'] as const,
    queryFn: ({ signal }) =>
      http.get<TransactionsResponse>('/transactions', {
        query: { needsReview: true, limit: 10, offset: 0, sortBy: 'date', sortOrder: 'desc' },
        signal,
      }),
    select: ({ transactions }) => transactions,
  });
}

export function readLastHomeVisit(): string | null {
  try {
    return localStorage.getItem(LAST_VISIT_KEY);
  } catch {
    return null;
  }
}

export function writeLastHomeVisit(iso: string): void {
  try {
    localStorage.setItem(LAST_VISIT_KEY, iso);
  } catch {
    // Storage unavailable (private mode or quota)
  }
}
