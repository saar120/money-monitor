import type { Asset } from '@/api/assets';
import type { NetWorth, NetWorthChangeItem } from '@/api/net-worth';

export function allocation(worth: NetWorth) {
  const totals = new Map([['bank', worth.banksTotal]]);
  for (const asset of worth.assets)
    totals.set(asset.type, (totals.get(asset.type) ?? 0) + asset.totalValueIls);
  return Array.from(totals, ([type, value]) => ({ type, value }))
    .filter((row) => row.value > 0)
    .sort((a, b) => b.value - a.value);
}

export function nativeValue(asset: Asset, rates: Record<string, number>) {
  if (asset.holdings.every((h) => h.currency === asset.currency && h.type !== 'crypto'))
    return asset.holdings.reduce((sum, h) => sum + h.currentValue, 0);
  const rate = rates[asset.currency];
  return rate ? asset.totalValueIls / rate : null;
}

export function cents(n: number) {
  return Math.round(n * 100);
}
export function changeRows(items: NetWorthChangeItem[], excluded: Set<number>, expanded: boolean) {
  const rows = items.filter(
    (row) => (row.change !== 0 || row.added) && !(row.kind === 'asset' && excluded.has(row.id)),
  );
  const visible = expanded ? rows : rows.slice(0, 8);
  const rest = rows.slice(visible.length);
  const other = rest.reduce((sum, row) => sum + cents(row.change), 0) / 100;
  const total = visible.reduce((sum, row) => sum + cents(row.change), cents(other)) / 100;
  return { visible, other, count: rest.length, total };
}
