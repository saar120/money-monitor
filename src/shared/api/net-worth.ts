import { z } from 'zod';

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export const netWorthHistoryQuerySchema = z.object({
  startDate: isoDate.optional(),
  endDate: isoDate.optional(),
  granularity: z.enum(['daily', 'weekly', 'monthly']).default('monthly'),
});
export type NetWorthHistoryQuery = Partial<z.input<typeof netWorthHistoryQuerySchema>>;

export const netWorthChangesQuerySchema = z.object({
  from: z.iso.date(),
  to: z.iso.date(),
});
export type NetWorthChangesQuery = z.input<typeof netWorthChangesQuerySchema>;

export interface NetWorthBank {
  id: number;
  name: string;
  balance: number;
  balanceIls: number;
}

export interface NetWorthAssetHolding {
  name: string;
  currency: string;
  valueIls: number;
}

export interface NetWorthAsset {
  id: number;
  name: string;
  type: string;
  currency: string;
  liquidity: string;
  totalValueIls: number;
  holdings: NetWorthAssetHolding[];
}

export interface NetWorthLiability {
  id: number;
  name: string;
  currentBalanceIls: number;
}

export interface NetWorth {
  total: number;
  liquidTotal: number;
  banks: NetWorthBank[];
  banksTotal: number;
  assets: NetWorthAsset[];
  assetsTotal: number;
  liabilities: NetWorthLiability[];
  liabilitiesTotal: number;
  exchangeRates: Record<string, number>;
  ratesStale: boolean;
  calculatedAt: string;
}

export interface NetWorthHistoryPoint {
  date: string;
  total: number;
  liquidTotal: number;
  banks: number;
  assets: number;
  liabilities: number;
  // First non-zero values since the previous point, overall and for liquid items.
  added: number;
  liquidAdded: number;
}

export interface NetWorthHistory {
  series: NetWorthHistoryPoint[];
}

export type NetWorthChangeKind = 'account' | 'asset' | 'liability';

export interface NetWorthChangeItem {
  kind: NetWorthChangeKind;
  id: number;
  name: string;
  type: string;
  change: number;
  added: number;
}

export interface NetWorthChanges {
  from: string;
  to: string;
  total: number;
  added: number;
  items: NetWorthChangeItem[];
}
