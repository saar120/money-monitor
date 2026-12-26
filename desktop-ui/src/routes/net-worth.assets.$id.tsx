import { createFileRoute } from '@tanstack/react-router';
import { assetQueries } from '@/api/assets';
import { netWorthQueries } from '@/api/net-worth';
import { preload } from '@/api/query-client';
import { AssetPage } from '@/features/net-worth/AssetPage';
import { Pending } from '@/features/net-worth/NetWorthPage';
import { snapshots } from '@/features/net-worth/queries';
export const Route = createFileRoute('/net-worth/assets/$id')({
  loader: ({ params }) => {
    const id = Number(params.id);
    return preload(
      assetQueries.detail(id),
      netWorthQueries.current(),
      snapshots(id),
      assetQueries.movements(id),
    );
  },
  pendingMs: 150,
  pendingComponent: Pending,
  component: Details,
});
function Details() {
  const { id } = Route.useParams();
  return <AssetPage key={id} id={Number(id)} />;
}
