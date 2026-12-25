import { z } from 'zod';

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export const netWorthHistoryQuerySchema = z.object({
  startDate: isoDate.optional(),
  endDate: isoDate.optional(),
  granularity: z.enum(['daily', 'weekly', 'monthly']).default('monthly'),
});
export type NetWorthHistoryQuery = Partial<z.input<typeof netWorthHistoryQuerySchema>>;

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
}

export interface NetWorthHistory {
  series: NetWorthHistoryPoint[];
}
