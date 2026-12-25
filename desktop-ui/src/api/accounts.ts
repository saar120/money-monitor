import type {
  Account,
  AccountBalanceHistoryQuery,
  AccountBalanceHistoryResponse,
  AccountBalancePoint,
  AccountNextCharge,
  AccountResponse,
  AccountsResponse,
  CreateAccountInput,
  DeleteAccountResponse,
  UpdateAccountInput,
} from '@shared/api/accounts';
import { mutationOptions, queryOptions } from '@tanstack/react-query';
import { http } from './http';

export type {
  Account,
  AccountBalanceHistoryQuery,
  AccountBalanceHistoryResponse,
  AccountBalancePoint,
  AccountNextCharge,
  CreateAccountInput,
  UpdateAccountInput,
};

export const accountQueries = {
  all: () =>
    queryOptions({
      queryKey: ['accounts'],
      queryFn: ({ signal }) => http.get<AccountsResponse>('/accounts', { signal }),
      select: ({ accounts }) => accounts,
    }),

  balanceHistory: (id: number, query: AccountBalanceHistoryQuery = {}) =>
    queryOptions({
      queryKey: ['accounts', id, 'balance-history', query],
      queryFn: ({ signal }) =>
        http.get<AccountBalanceHistoryResponse>(`/accounts/${id}/balance-history`, {
          query,
          signal,
        }),
    }),
};

export const createAccount = mutationOptions({
  mutationFn: (body: CreateAccountInput) => http.post<AccountResponse>('/accounts', body),
  meta: { changes: ['accounts'] },
});

export const updateAccount = mutationOptions({
  mutationFn: ({ id, ...body }: UpdateAccountInput & { id: number }) =>
    http.put<AccountResponse>(`/accounts/${id}`, body),
  meta: { changes: ['accounts'] },
});

export const deleteAccount = mutationOptions({
  mutationFn: ({ id, deleteTransactions = false }: { id: number; deleteTransactions?: boolean }) =>
    http.delete<DeleteAccountResponse>(`/accounts/${id}`, {
      query: { deleteTransactions },
    }),
  meta: { changes: ['accounts'] },
});
