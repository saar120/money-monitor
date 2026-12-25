import type { Account, AccountsResponse } from '@shared/api/accounts';
import { queryOptions } from '@tanstack/react-query';
import { http } from './http';

export type { Account };

export const accountQueries = {
  all: () =>
    queryOptions({
      queryKey: ['accounts'],
      queryFn: ({ signal }) => http.get<AccountsResponse>('/accounts', { signal }),
      select: ({ accounts }) => accounts,
    }),
};
