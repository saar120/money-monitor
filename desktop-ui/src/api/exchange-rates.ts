import type { ExchangeRateResult } from '@shared/api/exchange-rates';
import { queryOptions } from '@tanstack/react-query';
import { http } from './http';

export type { ExchangeRateResult };

export const exchangeRateQueries = {
  current: () =>
    queryOptions({
      queryKey: ['exchangeRates'],
      queryFn: ({ signal }) => http.get<ExchangeRateResult>('/exchange-rates', { signal }),
    }),
};
