import { assetQueries } from '@/api/assets';
import { queryClient, preload } from '@/api/query-client';
import { netWorthQueries } from '@/api/net-worth';
import { liabilityQueries } from '@/api/liabilities';
import { accountQueries } from '@/api/accounts';
import { shiftMonth, thisMonth } from '@/lib/month';
export const history = netWorthQueries.history({ granularity: 'monthly' });
export async function loadWorth() {
  await preload(
    netWorthQueries.current(),
    history,
    assetQueries.list(),
    liabilityQueries.list(),
    accountQueries.all(),
  );
  const series = queryClient.getQueryData(history.queryKey)?.series.slice(-12);
  const from = series?.[0]?.date;
  const to = series?.at(-1)?.date;
  if (from && to && from !== to) await preload(netWorthQueries.changes({ from, to }));
}
export function snapshots(id: number) {
  return assetQueries.snapshots(id, { startDate: shiftMonth(thisMonth(), -12) + '-01' });
}
