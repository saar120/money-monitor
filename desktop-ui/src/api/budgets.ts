import type {
  Budget,
  BudgetMonthlyBreakdown,
  BudgetMonthlyView,
  BudgetPeriod,
  BudgetProgress,
  BudgetProgressListResponse,
  BudgetProgressQuery,
  BudgetResponse,
  BudgetsResponse,
  BudgetTransferResponse,
  CreateBudgetInput,
  TransferBudgetInput,
  UpdateBudgetInput,
} from '@shared/api/budgets';
import type { DeletedResponse } from '@shared/api/common';
import { mutationOptions, queryOptions } from '@tanstack/react-query';
import { http } from './http';

export type {
  Budget,
  BudgetMonthlyBreakdown,
  BudgetMonthlyView,
  BudgetPeriod,
  BudgetProgress,
  BudgetProgressQuery,
  BudgetTransferResponse,
  CreateBudgetInput,
  TransferBudgetInput,
  UpdateBudgetInput,
};

export const budgetQueries = {
  all: () =>
    queryOptions({
      queryKey: ['budgets', 'list'],
      queryFn: ({ signal }) => http.get<BudgetsResponse>('/budgets', { signal }),
      select: ({ budgets }) => budgets,
    }),

  progress: (query: BudgetProgressQuery = {}) =>
    queryOptions({
      queryKey: ['budgets', 'progress', query],
      queryFn: ({ signal }) =>
        http.get<BudgetProgressListResponse>('/budgets/progress', { query, signal }),
      select: ({ progress }) => progress,
    }),

  detailProgress: (id: number, query: BudgetProgressQuery = {}) =>
    queryOptions({
      queryKey: ['budgets', 'detail-progress', id, query],
      queryFn: ({ signal }) =>
        http.get<BudgetProgress>(`/budgets/${id}/progress`, { query, signal }),
    }),
};

export const createBudget = mutationOptions({
  mutationFn: (body: CreateBudgetInput) => http.post<BudgetResponse>('/budgets', body),
  meta: { changes: ['budgets'] },
});

export const updateBudget = mutationOptions({
  mutationFn: ({ id, ...body }: UpdateBudgetInput & { id: number }) =>
    http.patch<BudgetResponse>(`/budgets/${id}`, body),
  meta: { changes: ['budgets'] },
});

export const deleteBudget = mutationOptions({
  mutationFn: (id: number) => http.delete<DeletedResponse>(`/budgets/${id}`),
  meta: { changes: ['budgets'] },
});

export const transferBudget = mutationOptions({
  mutationFn: (body: TransferBudgetInput) =>
    http.post<BudgetTransferResponse>('/budgets/transfer', body),
  meta: { changes: ['budgets'] },
});
