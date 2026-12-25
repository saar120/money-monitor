import https from 'node:https';
import { syncBuiltinESMExports } from 'node:module';
import tls from 'node:tls';
import { rates } from './world.ts';

/** Answers the two exchange rate services and refuses every other outbound request. */
export function blockNetwork(): void {
  globalThis.fetch = async (input) => {
    const url = input instanceof Request ? input.url : String(input);
    if (url.startsWith('https://www.boi.org.il/'))
      return Response.json({
        exchangeRates: [
          { key: 'USD', currentExchangeRate: rates.USD },
          { key: 'EUR', currentExchangeRate: rates.EUR },
        ],
      });
    if (url.startsWith('https://api.coingecko.com/'))
      return Response.json({ bitcoin: { ils: rates.BTC } });
    throw refused(url);
  };
  const refuse = () => {
    throw refused('a TLS socket');
  };
  https.request = refuse as unknown as typeof https.request;
  https.get = refuse as unknown as typeof https.get;
  tls.connect = refuse as unknown as typeof tls.connect;
  syncBuiltinESMExports();
}

function refused(target: string): Error {
  return new Error(`E2E backend refused an outbound connection to ${target}`);
}
