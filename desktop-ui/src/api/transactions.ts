import type { RecategorizeByIdsResponse } from '@shared/api/advisor';
import type {
  ActivitySinceResponse,
  ReviewCountResponse,
  ReviewDecision,
  ReviewDecisionResponse,
  Transaction,
  TransactionCommandResponse,
  TransactionPatch,
  TransactionQuery,
  TransactionResponse,
  TransactionsResponse,
  UndoReviewDecision,
} from '@shared/api/transactions';
import {
  infiniteQueryOptions,
  mutationOptions,
  queryOptions,
  type InfiniteData,
} from '@tanstack/react-query';
import { useSyncExternalStore } from 'react';
import { createEditQueue, type PendingEdit } from './edit-queue';
import { http } from './http';
import { queryClient } from './query-client';
import { refresh } from './resources';

export type { Transaction, TransactionPatch };
export type TransactionFilters = Omit<TransactionQuery, 'offset' | 'limit'>;

const pageSize = 60;

export const transactionQueries = {
  /** Every match, a page at a time. */
  list: (filters: TransactionFilters) =>
    infiniteQueryOptions({
      queryKey: ['transactions', 'list', filters],
      queryFn: ({ pageParam, signal }) =>
        http.get<TransactionsResponse>('/transactions', {
          query: { ...filters, offset: pageParam, limit: pageSize },
          signal,
        }),
      initialPageParam: 0,
      getNextPageParam: ({ pagination }) =>
        pagination.hasMore ? pagination.offset + pagination.limit : null,
    }),

  detail: (id: number) =>
    queryOptions({
      queryKey: ['transactions', 'detail', id],
      queryFn: ({ signal }) => http.get<TransactionResponse>(`/transactions/${id}`, { signal }),
      // Its row in a loaded list has every field, so opening it never waits.
      initialData: () => loadedRow(id),
      select: ({ transaction }) => transaction,
    }),

  reviewCount: () =>
    queryOptions({
      queryKey: ['transactions', 'review-count'],
      queryFn: ({ signal }) =>
        http.get<ReviewCountResponse>('/transactions/needs-review/count', { signal }),
      select: ({ count }) => count,
    }),

  /** What arrived after a moment in time, for example since the last visit. */
  since: (since: string) =>
    queryOptions({
      queryKey: ['transactions', 'since', since],
      queryFn: ({ signal }) =>
        http.get<ActivitySinceResponse>('/transactions/since', { query: { since }, signal }),
    }),
};

function loadedRow(id: number): TransactionResponse | undefined {
  const lists = queryClient.getQueriesData<InfiniteData<TransactionsResponse>>({
    queryKey: ['transactions', 'list'],
  });
  for (const [, list] of lists)
    for (const { transactions } of list?.pages ?? []) {
      const transaction = transactions.find((row) => row.id === id);
      if (transaction) return { transaction };
    }
  return undefined;
}

// ── Editing ──

const queue = createEditQueue<Transaction, TransactionPatch>({
  async submit(id, command) {
    const { transaction } = await http.post<TransactionCommandResponse>(
      `/transactions/${id}/commands`,
      command,
    );
    return transaction;
  },
  onSaved(saved) {
    replaceTransactions([saved]);
    void refresh(queryClient, 'transactions');
  },
});

/** Shows the edit at once and saves it in the background. */
export const editTransaction = queue.edit;
export const retryTransactionEdit = queue.retry;
/** Drops a failed edit. After a lost reply it may have been saved, so the list is read again. */
export function discardTransactionEdit(id: number): void {
  queue.discard(id);
  void refresh(queryClient, 'transactions');
}
export const clearTransactionEdits = queue.clear;
export const flushTransactionEdits = queue.flush;
export const hasPendingTransactionEdits = () => queue.getEdits().size > 0;

export type TransactionEdits = ReadonlyMap<number, PendingEdit<Transaction, TransactionPatch>>;

/** Edits the server has not confirmed yet, by transaction id. */
export function useTransactionEdits(): TransactionEdits {
  return useSyncExternalStore(queue.subscribe, queue.getEdits);
}

/** The transaction as the person sees it: saved data with their unsaved edit on top. */
export function withEdit(transaction: Transaction, edits: TransactionEdits): Transaction {
  const patch = edits.get(transaction.id)?.patch;
  if (!patch) return transaction;
  const { category, ignored, effectiveDate, note, owner, reviewed } = patch;
  return {
    ...transaction,
    ...(category !== undefined && { category }),
    ...(ignored !== undefined && { ignored }),
    ...(effectiveDate !== undefined && {
      effectiveDate,
      reportingDate: effectiveDate ?? transaction.date,
    }),
    ...(note !== undefined && { note }),
    ...(owner && {
      expenseOwnerType: owner.type,
      expenseOwnerMemberId: owner.memberId ?? null,
    }),
    ...(reviewed && { needsReview: false }),
  };
}

/** Puts newer versions into every loaded list, ahead of the refetch that recounts totals. */
export function replaceTransactions(saved: readonly Transaction[]): void {
  const byId = new Map(saved.map((transaction) => [transaction.id, transaction]));
  queryClient.setQueriesData<InfiniteData<TransactionsResponse>>(
    { queryKey: ['transactions', 'list'] },
    (data) =>
      data && {
        ...data,
        pages: data.pages.map((page) => ({
          ...page,
          transactions: page.transactions.map((row) => byId.get(row.id) ?? row),
        })),
      },
  );
  for (const transaction of saved)
    queryClient.setQueryData<TransactionResponse>(['transactions', 'detail', transaction.id], {
      transaction,
    });
}

const categorizeKey = ['categorize-with-ai'];

/** While AI works on the selection, the selection does not change. */
export const isCategorizing = () => queryClient.isMutating({ mutationKey: categorizeKey }) > 0;

/** Lets AI choose categories. `contextToken` comes from the list the ids were picked in. */
export const categorizeWithAi = mutationOptions({
  mutationKey: categorizeKey,
  mutationFn: (body: { ids: number[]; contextToken: string }) =>
    http.post<RecategorizeByIdsResponse>('/ai/recategorize', body),
  onSuccess: ({ transactions }) => replaceTransactions(transactions),
  meta: { changes: ['transactions'], showsOwnError: true },
});

// ── Review ──

export const decideReview = mutationOptions({
  mutationFn: ({ id, ...decision }: ReviewDecision & { id: number }) =>
    http.patch<ReviewDecisionResponse>(`/transactions/${id}/review`, decision),
  meta: { changes: ['transactions'], showsOwnError: true },
});

export const undoReview = mutationOptions({
  mutationFn: ({ id, ...undo }: UndoReviewDecision & { id: number }) =>
    http.patch<TransactionResponse>(`/transactions/${id}/review/undo`, undo),
  meta: { changes: ['transactions'], showsOwnError: true },
});
