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
import { queryClient } from './query-client';
import { refresh } from './resources';
import { ApiError } from './errors';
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

// The mutation has no variables. Only the open form knows how to read the fields.
export function signInOptions(submit: () => Promise<number>) {
  return mutationOptions({
    gcTime: 0,
    meta: { showsOwnError: true },
    mutationFn: async () => {
      try {
        return await submit();
      } catch (error) {
        throw new ApiError(error instanceof ApiError && error.status === 409 ? 409 : 400, {
          error: 'Sign-in details could not be saved',
        });
      }
    },
  });
}
export async function connectAccount(body: CreateAccountInput) {
  try {
    return await http.post<AccountResponse>('/accounts', body);
  } finally {
    await refresh(queryClient, 'accounts');
  }
}

export async function replaceSignIn(id: number, credentials: Record<string, string>) {
  await http.put<AccountResponse>(`/accounts/${id}`, { credentials } satisfies UpdateAccountInput);
  await refresh(queryClient, 'accounts');
}

function editable(a: Account) {
  const {
    displayName,
    memberId,
    isActive,
    manualLogin,
    manualScrapeOnly,
    showBrowser,
    stalenessDays,
    companyId,
  } = a;
  return {
    displayName,
    memberId,
    isActive,
    manualLogin,
    manualScrapeOnly,
    showBrowser,
    stalenessDays,
    companyId,
  };
}
export async function checkAccount(original: Account) {
  const fresh = await queryClient.query({ ...accountQueries.all(), staleTime: 0 });
  const current = fresh.find((row) => row.id === original.id);
  if (!current || JSON.stringify(editable(current)) !== JSON.stringify(editable(original)))
    throw new ApiError(409, { error: 'Account changed' });
}

export const createAccount = mutationOptions({
  gcTime: 0,
  mutationFn: connectAccount,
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
