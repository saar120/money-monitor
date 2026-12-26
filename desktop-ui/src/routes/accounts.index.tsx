import { createFileRoute } from '@tanstack/react-router';
import * as z from 'zod/mini';
import { accountQueries } from '@/api/accounts';
import { memberQueries } from '@/api/members';
import { categoryQueries } from '@/api/categories';
import { preload, queryClient } from '@/api/query-client';
import { AccountsPage, AccountsPending } from '@/features/accounts/AccountsPage';
import { recent, history } from '@/features/accounts/queries';
import { id } from '@/lib/search-params';
export const Route = createFileRoute('/accounts/')({
  validateSearch: z.object({ add: id, account: id }),
  loader: async ({ location }) => {
    await preload(accountQueries.all(), memberQueries.all(), categoryQueries.all());
    const accounts = await queryClient
      .query({ ...accountQueries.all(), staleTime: 'static' })
      .catch(() => []);
    const selected =
      accounts.find(
        (a) => a.id === Number(new URLSearchParams(location.searchStr).get('account')),
      ) ??
      accounts.find((a) => a.isActive && a.accountType === 'bank') ??
      accounts.find((a) => a.isActive) ??
      accounts[0];
    if (selected)
      await preload(
        recent(selected.id),
        ...(selected.accountType === 'bank' ? [history(selected.id)] : []),
      );
  },
  pendingMs: 150,
  pendingComponent: AccountsPending,
  component: AccountsPage,
});
