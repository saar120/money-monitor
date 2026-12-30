import type { ExchangeRateResult } from '../shared/api/exchange-rates.js';

export type { ExchangeRateResult };

const CACHE_TTL_MS = 60 * 60 * 1000; // 1 hour
const RETRY_COOLDOWN_MS = 60 * 1000; // 1 min cooldown after a failed fetch

let cachedRates: Record<string, number> | null = null;
let lastFetched: Date | null = null;
let lastFailedAt: number | null = null;
let inflightFetch: Promise<ExchangeRateResult> | null = null;

async function fetchFiatRates(): Promise<Record<string, number>> {
  const res = await fetch('https://www.boi.org.il/PublicApi/GetExchangeRates?asXml=false', {
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw new Error(`Bank of Israel API returned ${res.status}`);
  const data = (await res.json()) as {
    exchangeRates: { key: string; currentExchangeRate: number }[];
  };

  const rates: Record<string, number> = {};
  for (const entry of data.exchangeRates) {
    if (
      entry.key &&
      typeof entry.currentExchangeRate === 'number' &&
      entry.currentExchangeRate > 0
    ) {
      rates[entry.key] = entry.currentExchangeRate;
    }
  }
  if (Object.keys(rates).length === 0) {
    throw new Error(
      'Bank of Israel API returned no valid exchange rates — response format may have changed',
    );
  }
  return rates;
}

async function fetchBtcRate(): Promise<number> {
  const res = await fetch(
    'https://api.coingecko.com/api/v3/simple/price?ids=bitcoin&vs_currencies=ils',
    { signal: AbortSignal.timeout(8000) },
  );
  if (!res.ok) throw new Error(`CoinGecko API returned ${res.status}`);
  const data = (await res.json()) as { bitcoin?: { ils?: number } };
  if (!data?.bitcoin?.ils || typeof data.bitcoin.ils !== 'number') {
    throw new Error('CoinGecko API returned unexpected response format');
  }
  return data.bitcoin.ils;
}

export async function getExchangeRates(): Promise<ExchangeRateResult> {
  // Return cached if fresh
  if (
    lastFailedAt === null &&
    cachedRates &&
    lastFetched &&
    Date.now() - lastFetched.getTime() < CACHE_TTL_MS
  ) {
    return {
      rates: { ...cachedRates },
      stale: false,
      fetchedAt: lastFetched.toISOString(),
    };
  }

  // If we recently failed and have stale cache, return it instead of hammering the API
  if (lastFailedAt !== null && Date.now() - lastFailedAt < RETRY_COOLDOWN_MS) {
    return {
      rates: cachedRates ? { ...cachedRates } : { ILS: 1 },
      stale: true,
      fetchedAt: lastFetched?.toISOString() ?? '',
      status: cachedRates ? 'stale' : 'unavailable',
    };
  }

  // Deduplicate concurrent requests — share one in-flight fetch
  if (inflightFetch) return inflightFetch;

  inflightFetch = (async () => {
    try {
      const [fiat, bitcoin] = await Promise.allSettled([fetchFiatRates(), fetchBtcRate()]);
      const stale = fiat.status === 'rejected' || bitcoin.status === 'rejected';
      lastFailedAt = stale ? Date.now() : null;
      if (fiat.status === 'rejected') console.error('Fiat rates unavailable:', fiat.reason);
      if (bitcoin.status === 'rejected') console.error('Bitcoin rate unavailable:', bitcoin.reason);
      if (fiat.status === 'fulfilled' || bitcoin.status === 'fulfilled') {
        const rates: Record<string, number> = {
          ILS: 1,
          ...(fiat.status === 'fulfilled' ? fiat.value : cachedRates),
        };
        const btc = bitcoin.status === 'fulfilled' ? bitcoin.value : cachedRates?.BTC;
        if (btc !== undefined) rates.BTC = btc;
        cachedRates = rates;
        lastFetched = new Date();
      }
      if (!cachedRates || !lastFetched)
        return { rates: { ILS: 1 }, stale: true, fetchedAt: '', status: 'unavailable' as const };
      return { rates: { ...cachedRates }, stale, fetchedAt: lastFetched.toISOString() };
    } finally {
      inflightFetch = null;
    }
  })();

  return inflightFetch;
}

export function convertToIls(
  amount: number,
  currency: string,
  rates: Record<string, number>,
): number {
  if (currency === 'ILS') return amount;

  const rate = rates[currency];
  if (rate === undefined) {
    console.warn(`Exchange rate not available for currency "${currency}", treating as 0`);
    return 0;
  }

  return amount * rate;
}
