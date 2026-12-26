import { createFileRoute } from '@tanstack/react-router';
import { accountQueries } from '@/api/accounts';
import { preload } from '@/api/query-client';
import { syncQueries } from '@/api/sync';
import { SyncPage, SyncPending } from '@/features/sync/SyncPage';
export const Route = createFileRoute('/scraping')({
  loader: () => preload(accountQueries.all(), syncQueries.sessions({ limit: 50 })),
  pendingMs: 150,
  pendingComponent: SyncPending,
  component: SyncPage,
});
