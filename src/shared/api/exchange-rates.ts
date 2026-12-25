export interface ExchangeRateResult {
  rates: Record<string, number>;
  stale: boolean;
  fetchedAt: string;
  status?: 'fresh' | 'stale' | 'unavailable';
}
