import { once } from 'node:events';
import { bank } from './world.ts';

/**
 * Stands in for `israeli-bank-scrapers-core` (see fake-modules.ts).
 * The password chooses the outcome: `wrong` is rejected, `slow` runs until cancelled.
 */
interface Credentials {
  password?: string;
  otpCodeRetriever: () => Promise<string>;
}

export const CompanyTypes: Record<string, string> = new Proxy(
  {},
  { get: (_target, company) => String(company) },
);

export function createScraper(options: { companyId: string }) {
  return {
    // The backend replaces this for accounts where the user signs in by hand.
    login: async () => ({ success: true }),
    async scrape({ password, otpCodeRetriever }: Credentials) {
      await this.login();
      if (password === 'wrong')
        return failure('INVALID_PASSWORD', 'The bank rejected these sign-in details');
      if (password === 'slow') await syncCancelled();
      if (options.companyId === 'oneZero' && (await otpCodeRetriever()) !== bank.otp)
        return failure('INVALID_OTP', 'The code was not accepted');
      const date = new Date();
      date.setDate(date.getDate() - 1);
      return {
        success: true,
        accounts: [
          {
            accountNumber: '778899',
            balance: bank.balance,
            txns: bank.newTransactions.map(({ description, amount }, index) => ({
              type: 'normal',
              identifier: 9000 + index,
              date: date.toISOString(),
              processedDate: date.toISOString(),
              originalAmount: amount,
              originalCurrency: 'ILS',
              chargedAmount: amount,
              description,
              status: 'completed',
            })),
          },
        ],
      };
    },
  };
}

async function syncCancelled() {
  const { getActiveSessions } = await import('../../dist/scraper/session-manager.js');
  await once(getActiveSessions()[0]!.abortController.signal, 'abort');
}

function failure(errorType: string, errorMessage: string) {
  return { success: false, errorType, errorMessage };
}

/** Replaces src/scraper/chromium.ts, which would download a browser. */
export const ensureChromium = async () => '/e2e/no-browser';
