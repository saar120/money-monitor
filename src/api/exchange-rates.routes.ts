import type { FastifyInstance } from 'fastify';
import { getExchangeRates } from '../services/exchange-rates.js';
import type { ExchangeRateResult } from '../shared/api/exchange-rates.js';

export async function exchangeRatesRoutes(app: FastifyInstance) {
  app.get<{ Reply: ExchangeRateResult }>('/api/exchange-rates', async () => {
    return getExchangeRates();
  });
}
