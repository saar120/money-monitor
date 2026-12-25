/** Facts shared by the seeded backend and the specs. Everything here is synthetic. */

/** Every run lives on this day, so months, budgets and charts never depend on the real date. */
export const NOW = '2026-09-15T10:00:00+03:00';
export const TODAY = '2026-09-15';
export const THIS_MONTH = '2026-09';
export const LAST_MONTH = '2026-08';
export const TIMEZONE = 'Asia/Jerusalem';

/**
 * `seeded` is a household in daily use; `firstRun` is a new install before setup;
 * `large` adds three years of history (~10,000 transactions) for speed measurements.
 */
export type World = 'seeded' | 'firstRun' | 'large';

export interface SeededTransaction {
  description: string;
  amount: number;
  date: string;
  category: string | null;
  account: 'bank' | 'card';
  memo?: string;
  needsReview?: boolean;
  suggestions?: string[];
}

/** Known transactions added on top of the demo data, so specs can name what they look for. */
export const known = {
  coffee: tx('Blue Door Coffee', -42.5, '2026-09-12', 'cafe-bar'),
  market: tx('Green Market', -215.3, '2026-09-11', 'groceries', { memo: 'weekly shop' }),
  lastMonthMarket: tx('Green Market', -180, '2026-08-20', 'groceries'),
  books: tx('Paper Moon Books', -96, '2026-09-13', 'shopping'),
  refund: tx('Paper Moon Refund', 30, '2026-09-13', 'shopping'),
  /** Three uncategorized purchases for bulk work. */
  bulk: [
    tx('Night Owl Bakery', -31, '2026-09-10', null),
    tx('Night Owl Bakery', -27, '2026-09-08', null),
    tx('Harbor Cinema', -88, '2026-09-07', null),
  ],
  /** The review queue starts with these; the demo data adds one more. */
  review: [
    tx('Corner Workshop', -140, '2026-09-14', 'shopping', {
      needsReview: true,
      suggestions: ['house-expenses', 'shopping'],
    }),
    tx('Lakeside Kiosk', -18.9, '2026-09-14', 'cafe-bar', { needsReview: true }),
    tx('City Parking 24', -26, '2026-09-13', 'parking', { needsReview: true }),
  ],
  /** Charged monthly on the 20th, so the next one is due after TODAY. */
  subscription: { name: 'Nimbus Cloud', amount: 49.9, day: 20, category: 'subscriptions' },
  /** Regular, but not a known subscription, so the app only suggests it. */
  suggestedSubscription: { name: 'Riverside Studio', amount: 120, day: 3, category: 'fitness' },
} as const;

/** What the fake bank asks for and returns. */
export const bank = {
  otp: '135790',
  newTransactions: [
    { description: 'Airport Express', amount: -64 },
    { description: 'Tulip Flowers', amount: -110 },
  ],
  balance: 12_345.67,
} as const;

/** Shekels per unit, served in place of the Bank of Israel and CoinGecko. */
export const rates = { USD: 3.6, EUR: 3.9, BTC: 220_000 } as const;

/** The bot the fake Telegram accepts, and the only person who ever wrote to it. */
export const telegram = { token: '1234567890:e2e-telegram-bot-token', userId: 4242 } as const;

function tx(
  description: string,
  amount: number,
  date: string,
  category: string | null,
  extra: Partial<SeededTransaction> = {},
): SeededTransaction {
  return { description, amount, date, category, account: 'card', ...extra };
}
