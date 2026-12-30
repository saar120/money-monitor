import { createFileRoute } from '@tanstack/react-router';
import { NetWorthPage, Pending } from '@/features/net-worth/NetWorthPage';
import { loadWorth } from '@/features/net-worth/queries';
export const Route = createFileRoute('/net-worth/')({
  loader: loadWorth,
  pendingMs: 150,
  pendingComponent: Pending,
  component: NetWorthPage,
});
