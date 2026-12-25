import { shiftMonth, type RecurringCharge } from '../../src/shared/subscription-calendar.ts';
import type { RecurringPaymentDetail, RecurringPayments } from './mobile-api.ts';

export type FixtureScenarioName =
  | 'normal'
  | 'needs-attention'
  | 'light-data'
  | 'review-heavy'
  | 'inbox-zero'
  | 'no-budget'
  | 'no-transactions'
  | 'category-shift'
  | 'small-bars'
  | 'slower-spending'
  | 'mixed-currency';

export type Transaction = {
  id: string;
  resourceVersion?: number;
  occurredAt: string;
  merchant: string;
  description?: string;
  note?: string | null;
  amount: number;
  category: string;
  account: string;
  accountId?: string;
  pending?: boolean;
  categorySuggestions?: string[];
  needsReview?: boolean;
  owner: string;
  included: boolean;
  effectiveDate: string;
  currencyCode?: string;
};

type CategorySpend = {
  name: string;
  spent: number;
  previous: number;
  budget: number | null;
  color: string;
};

export type BudgetProgress = {
  name: string;
  categoryNames: string[] | null;
  spent: number;
  limit: number;
  remaining: number;
  usedPercent: number;
  elapsedPercent: number;
  status: 'on_track' | 'watch' | 'over_budget';
};

export type MerchantChange = {
  name: string;
  category: string;
  current: number;
  previous: number;
  count: number;
};

type Freshness = {
  account: string;
  detail: string;
  state: 'fresh' | 'aging' | 'stale';
};

export type HomeData = {
  snapshot?: {
    id: string;
    calculatedAt: string;
    staleAt: string;
    deleteAfter: string;
    complete: boolean;
    cacheable: boolean;
  };
  currentDate: string;
  monthKey: string;
  month: string;
  availableMonths: string[];
  currencyCode: string;
  spent: number;
  income: number;
  previousSpent: number;
  spendingVsIncomePercent: number | null;
  available: number | null;
  budget: number | null;
  budgetStatus: string;
  budgetNote: string;
  netWorth: number;
  netWorthChange: number | null;
  assets: number | null;
  liabilities: number | null;
  categories: CategorySpend[];
  trend: Array<{ day: number; current: number; previous: number }>;
  budgets: BudgetProgress[];
  merchants: MerchantChange[];
  reviewCount: number;
  sinceLastVisit: { transactions: number; spent: number } | null;
  netWorthHistory: Array<{ date: string; total: number }>;
  freshness: Freshness[];
  accounts: Array<{ id: string; label: string }>;
};

export type FixtureScenario = HomeData & {
  name: FixtureScenarioName;
  transactions: Transaction[];
};

// Deterministic review metadata mirrors a realistically sized Mac category response.
export const FIXTURE_REVIEW_CATEGORIES = [
  'Dining',
  'Groceries',
  'Housing',
  'Transport',
  'Travel',
  'Shopping',
  'Health',
  'Subscriptions',
  'Utilities',
  'Entertainment',
  'Education',
  'Personal',
  'Gifts',
  'Insurance',
  'Taxes',
  'Pets',
  'Fees',
  'Transfer',
  'Income',
  'Other',
] as const;

const normalTransactions: Transaction[] = [
  {
    id: 'txn-wolt',
    occurredAt: '2026-09-07T18:42:00+03:00',
    merchant: 'Wolt · וולט',
    description: 'Dinner delivery',
    amount: -86.4,
    category: 'Dining',
    account: 'One Zero · 4421',
    pending: true,
    owner: 'Saar',
    included: true,
    effectiveDate: '2026-09-07',
  },
  {
    id: 'txn-shufersal',
    occurredAt: '2026-09-07T14:20:00+03:00',
    merchant: 'שופרסל דיל רמת אביב',
    description: 'Weekly groceries',
    amount: -412.6,
    category: 'Groceries',
    account: 'Isracard · 3098',
    owner: 'Household',
    included: true,
    effectiveDate: '2026-09-07',
  },
  {
    id: 'txn-salary',
    occurredAt: '2026-09-07T09:10:00+03:00',
    merchant: 'משכורת · Acme Labs',
    description: 'Monthly salary',
    amount: 32500,
    category: 'Income',
    account: 'One Zero · 4421',
    owner: 'Saar',
    included: true,
    effectiveDate: '2026-09-07',
  },
  {
    id: 'txn-superpharm',
    occurredAt: '2026-09-06T20:16:00+03:00',
    merchant: 'סופר־פארם',
    description: 'Dizengoff Center',
    amount: -214.9,
    category: 'Health',
    account: 'Isracard · 3098',
    needsReview: true,
    owner: 'Household',
    included: true,
    effectiveDate: '2026-09-06',
  },
  {
    id: 'txn-apple',
    occurredAt: '2026-09-06T08:03:00+03:00',
    merchant: 'Apple.com/bill',
    description: 'iCloud+',
    amount: -39.9,
    category: 'Subscriptions',
    account: 'Amex · 1004',
    owner: 'Saar',
    included: true,
    effectiveDate: '2026-09-06',
  },
  {
    id: 'txn-rami-levy',
    occurredAt: '2026-09-05T17:36:00+03:00',
    merchant: 'רמי לוי שיווק השקמה',
    description: 'Groceries · Bnei Brak',
    amount: -627.45,
    category: 'Groceries',
    account: 'One Zero · 4421',
    owner: 'Household',
    included: true,
    effectiveDate: '2026-09-05',
  },
  {
    id: 'txn-bit-noa',
    occurredAt: '2026-09-05T12:04:00+03:00',
    merchant: 'bit · העברה לנועה',
    description: 'Weekend apartment',
    amount: -1800,
    category: 'Transfer',
    account: 'One Zero · 4421',
    needsReview: true,
    owner: 'Saar',
    included: true,
    effectiveDate: '2026-09-05',
  },
  {
    id: 'txn-zara',
    occurredAt: '2026-09-04T16:40:00+03:00',
    merchant: 'Zara',
    description: 'Clothing · Tel Aviv',
    amount: -389.9,
    category: 'Shopping',
    account: 'Amex · 1004',
    owner: 'Saar',
    included: true,
    effectiveDate: '2026-09-04',
  },
  {
    id: 'txn-gett',
    occurredAt: '2026-09-04T23:18:00+03:00',
    merchant: 'Gett',
    description: 'Ride · Tel Aviv',
    amount: -63.2,
    category: 'Transport',
    account: 'Amex · 1004',
    pending: true,
    owner: 'Saar',
    included: true,
    effectiveDate: '2026-09-04',
  },
  {
    id: 'txn-electric',
    occurredAt: '2026-09-03T11:20:00+03:00',
    merchant: 'חברת החשמל',
    description: 'Electricity bill',
    amount: -486.2,
    category: 'Utilities',
    account: 'One Zero · 4421',
    owner: 'Household',
    included: true,
    effectiveDate: '2026-09-03',
  },
  {
    id: 'txn-arnona',
    occurredAt: '2026-09-03T07:48:00+03:00',
    merchant: 'עיריית תל אביב־יפו',
    description: 'ארנונה · Jul–Aug',
    amount: -1248.6,
    category: 'Housing',
    account: 'One Zero · 4421',
    owner: 'Household',
    included: true,
    effectiveDate: '2026-09-03',
  },
  {
    id: 'txn-holmes',
    occurredAt: '2026-09-02T09:15:00+03:00',
    merchant: 'Holmes Place',
    description: 'Gym membership',
    amount: -219,
    category: 'Health',
    account: 'Amex · 1004',
    owner: 'Saar',
    included: true,
    effectiveDate: '2026-09-02',
  },
  {
    id: 'txn-interest',
    occurredAt: '2026-09-02T06:00:00+03:00',
    merchant: 'Interest credit',
    description: 'Current account interest',
    amount: 12.84,
    category: 'Income',
    account: 'One Zero · 4421',
    owner: 'Saar',
    included: true,
    effectiveDate: '2026-09-02',
  },
  {
    id: 'txn-booking',
    occurredAt: '2026-09-01T22:41:00+03:00',
    merchant: 'Booking.com · Amsterdam',
    description: 'Hotel reservation',
    amount: -4850,
    category: 'Travel',
    account: 'Amex · 1004',
    needsReview: true,
    owner: 'Household',
    included: true,
    effectiveDate: '2026-09-01',
  },
  {
    id: 'txn-coffee',
    occurredAt: '2026-09-01T08:12:00+03:00',
    merchant: 'Coffee Lab',
    description: 'אספרסו',
    amount: -18,
    category: 'Dining',
    account: 'One Zero · 4421',
    owner: 'Saar',
    included: true,
    effectiveDate: '2026-09-01',
  },
];

const normal: FixtureScenario = {
  name: 'normal',
  currentDate: '2026-09-07',
  monthKey: '2026-09',
  month: 'September',
  availableMonths: ['2026-09', '2026-08'],
  currencyCode: 'ILS',
  spent: 18920,
  income: 50000,
  previousSpent: 19620,
  spendingVsIncomePercent: 38,
  available: 41080,
  budget: 60000,
  budgetStatus: 'On track',
  budgetNote: '15 points behind the month',
  netWorth: 1284500,
  netWorthChange: 29400,
  assets: 1512000,
  liabilities: 227500,
  categories: [
    { name: 'Travel', spent: 4850, previous: 0, budget: null, color: '#a45cf0' },
    { name: 'Groceries', spent: 2850, previous: 3160, budget: 7500, color: '#22b573' },
    { name: 'Housing', spent: 2610, previous: 7200, budget: 15000, color: '#4f7cff' },
    { name: 'Dining', spent: 2160, previous: 1740, budget: 6000, color: '#ff7a45' },
    { name: 'Transfer', spent: 1800, previous: 1500, budget: null, color: '#8a9099' },
    { name: 'Transport', spent: 1550, previous: 2010, budget: 5000, color: '#19b5d8' },
    { name: 'Shopping', spent: 1360, previous: 2150, budget: 4500, color: '#f2528d' },
    { name: 'Utilities', spent: 920, previous: 890, budget: 1800, color: '#f5b301' },
    { name: 'Health', spent: 680, previous: 790, budget: 1200, color: '#14b8a6' },
    { name: 'Subscriptions', spent: 140, previous: 180, budget: null, color: '#6d5ef5' },
  ],
  budgets: [
    {
      name: 'Monthly spending',
      categoryNames: [],
      spent: 18920,
      limit: 60000,
      remaining: 41080,
      usedPercent: 32,
      elapsedPercent: 23,
      status: 'on_track',
    },
    {
      name: 'Dining',
      categoryNames: ['Dining'],
      spent: 2160,
      limit: 7000,
      remaining: 4840,
      usedPercent: 31,
      elapsedPercent: 23,
      status: 'on_track',
    },
  ],
  merchants: [
    { name: 'Wolt', category: 'Dining', current: 870, previous: 440, count: 6 },
    { name: 'Restaurants', category: 'Dining', current: 910, previous: 620, count: 4 },
    { name: 'Zara', category: 'Shopping', current: 680, previous: 180, count: 2 },
    { name: 'Gett', category: 'Transport', current: 330, previous: 710, count: 5 },
  ],
  reviewCount: 3,
  sinceLastVisit: { transactions: 6, spent: 384 },
  netWorthHistory: [
    { date: '2026-04-01', total: 1198000 },
    { date: '2026-05-01', total: 1214000 },
    { date: '2026-06-01', total: 1238000 },
    { date: '2026-07-01', total: 1246000 },
    { date: '2026-08-01', total: 1255100 },
    { date: '2026-09-07', total: 1284500 },
  ],
  trend: [
    { day: 1, current: 2920, previous: 2600 },
    { day: 3, current: 6450, previous: 7200 },
    { day: 5, current: 12680, previous: 14100 },
    { day: 7, current: 18920, previous: 19620 },
  ],
  freshness: [
    { account: 'One Zero · 4421', detail: 'Updated just now', state: 'fresh' },
    { account: 'Amex · 1004', detail: 'Updated 14 min ago', state: 'fresh' },
    { account: 'Isracard · 3098', detail: 'Updated 2 hr ago', state: 'aging' },
    { account: 'Altshuler pension', detail: 'Last valued 3 days ago', state: 'aging' },
  ],
  accounts: [
    { id: 'account-one-zero', label: 'One Zero · 4421' },
    { id: 'account-amex', label: 'Amex · 1004' },
    { id: 'account-isracard', label: 'Isracard · 3098' },
    { id: 'account-pension', label: 'Altshuler pension' },
  ],
  transactions: normalTransactions,
};

/** The normal month's categories with other amounts for some. They still add up to `spent`. */
const categoriesWith = (spent: Record<string, number>) =>
  normal.categories.map((category) => ({
    ...category,
    spent: spent[category.name] ?? category.spent,
  }));

const needsAttention: FixtureScenario = {
  ...normal,
  name: 'needs-attention',
  spent: 26840,
  available: -2640,
  budgetStatus: 'Over budget',
  budgetNote: '₪2,640 over September plan',
  categories: categoriesWith({ Dining: 3610, Shopping: 4280, Housing: 6160 }),
  budgets: [
    {
      name: 'Monthly spending',
      categoryNames: [],
      spent: 26840,
      limit: 24200,
      remaining: -2640,
      usedPercent: 111,
      elapsedPercent: 23,
      status: 'over_budget',
    },
    {
      name: 'Dining',
      categoryNames: ['Dining'],
      spent: 3610,
      limit: 2400,
      remaining: -1210,
      usedPercent: 150,
      elapsedPercent: 23,
      status: 'over_budget',
    },
  ],
  trend: [
    { day: 1, current: 4100, previous: 2600 },
    { day: 3, current: 9800, previous: 7200 },
    { day: 5, current: 18200, previous: 14100 },
    { day: 7, current: 26840, previous: 19620 },
  ],
  freshness: [
    { account: 'One Zero · 4421', detail: 'Updated 5 min ago', state: 'fresh' },
    { account: 'Amex · 1004', detail: 'Connection needs attention', state: 'stale' },
    { account: 'Isracard · 3098', detail: 'Last updated yesterday', state: 'stale' },
    { account: 'Max · 7712', detail: 'Never synced', state: 'stale' },
    { account: 'Bank Hapoalim · 2468', detail: 'Last updated 3 days ago', state: 'stale' },
    { account: 'Altshuler pension', detail: 'Last valued 8 days ago', state: 'stale' },
  ],
};

const lightData: FixtureScenario = {
  ...normal,
  name: 'light-data',
  spent: 627,
  income: 0,
  previousSpent: 910,
  spendingVsIncomePercent: null,
  available: 6573,
  budget: 7200,
  budgetStatus: 'Plenty available',
  budgetNote: '7 days of activity',
  netWorth: 48200,
  netWorthChange: 320,
  assets: 48200,
  liabilities: 0,
  categories: [{ name: 'Groceries', spent: 627, previous: 910, budget: 1800, color: '#22b573' }],
  trend: [
    { day: 1, current: 0, previous: 0 },
    { day: 3, current: 220, previous: 350 },
    { day: 5, current: 410, previous: 610 },
    { day: 7, current: 627, previous: 910 },
  ],
  budgets: [
    {
      name: 'Monthly spending',
      categoryNames: [],
      spent: 627,
      limit: 7200,
      remaining: 6573,
      usedPercent: 9,
      elapsedPercent: 23,
      status: 'on_track',
    },
  ],
  merchants: [{ name: 'Rami Levy', category: 'Groceries', current: 627, previous: 910, count: 1 }],
  reviewCount: 0,
  sinceLastVisit: null,
  freshness: [{ account: 'One Zero · 4421', detail: 'Updated just now', state: 'fresh' }],
  transactions: [normalTransactions.find((tx) => tx.id === 'txn-rami-levy')!],
};

const heavyReview = normalTransactions.filter(({ amount }) => amount < 0).slice(0, 8);

export const fixtureScenarios: Record<FixtureScenarioName, FixtureScenario> = {
  normal,
  'needs-attention': needsAttention,
  'light-data': lightData,
  'review-heavy': {
    ...normal,
    name: 'review-heavy',
    reviewCount: heavyReview.length,
    transactions: normalTransactions.map((transaction) => ({
      ...transaction,
      needsReview: heavyReview.includes(transaction),
    })),
  },
  'inbox-zero': {
    ...normal,
    name: 'inbox-zero',
    reviewCount: 0,
    transactions: normalTransactions.map((transaction) => ({ ...transaction, needsReview: false })),
  },
  'no-budget': {
    ...normal,
    name: 'no-budget',
    available: null,
    budget: null,
    budgetStatus: 'No budget',
    budgetNote: 'No monthly budget',
    budgets: [],
    categories: normal.categories.map((category) => ({ ...category, budget: null })),
  },
  'no-transactions': {
    ...lightData,
    name: 'no-transactions',
    spent: 0,
    previousSpent: 0,
    available: lightData.budget,
    categories: [],
    merchants: [],
    budgets: lightData.budgets.map((budget) => ({
      ...budget,
      spent: 0,
      remaining: budget.limit,
      usedPercent: 0,
    })),
    transactions: [],
    trend: [],
    sinceLastVisit: null,
  },
  'small-bars': {
    ...normal,
    name: 'small-bars',
    categories: categoriesWith({
      Dining: 6100,
      Groceries: 1050,
      Housing: 1250,
      Shopping: 580,
    }).map((category) => (category.name === 'Dining' ? { ...category, previous: 100 } : category)),
  },
  'category-shift': {
    ...normal,
    name: 'category-shift',
    categories: [
      ...categoriesWith({ Dining: 4120, Groceries: 2230.1, Housing: 1250 }).map((category) =>
        category.name === 'Dining' ? { ...category, previous: 1540 } : category,
      ),
      { name: 'Other', spent: -2480.1, previous: 30.57, budget: null, color: '#52799A' },
    ],
    merchants: [
      ...normal.merchants.map((merchant) =>
        merchant.category === 'Dining' ? { ...merchant, current: merchant.current * 2 } : merchant,
      ),
      { name: 'Friend repayment', category: 'Other', current: -2500, previous: 0, count: 1 },
      { name: 'CashCal', category: 'Other', current: 19.9, previous: 30.57, count: 1 },
    ],
    transactions: [
      ...normal.transactions,
      {
        id: 'txn-friend-repayment',
        occurredAt: '2026-09-06T12:00:00+03:00',
        merchant: 'Friend repayment',
        amount: 2500,
        category: 'Other',
        account: 'One Zero · 4421',
        owner: 'Saar',
        included: true,
        effectiveDate: '2026-09-06',
      },
      {
        id: 'txn-cashcal',
        occurredAt: '2026-09-06T11:00:00+03:00',
        merchant: 'CashCal',
        amount: -19.9,
        category: 'Other',
        account: 'CashCal · 4185',
        owner: 'Saar',
        included: true,
        effectiveDate: '2026-09-06',
      },
    ],
  },
  'slower-spending': {
    ...normal,
    name: 'slower-spending',
    spent: 14300,
    categories: categoriesWith({ Dining: 700, Groceries: 1050, Housing: 1250 }),
    previousSpent: 19620,
    spendingVsIncomePercent: 53,
    budgetNote: '₪5,320 below last month’s pace',
    trend: normal.trend.map((point) => ({ ...point, current: Math.round(point.current * 0.76) })),
  },
  'mixed-currency': {
    ...normal,
    name: 'mixed-currency',
    transactions: normalTransactions.map((transaction, index) =>
      index === 0 ? { ...transaction, amount: -22.5, currencyCode: 'USD' } : transaction,
    ),
  },
};

const demoSubscriptions = [
  ['Notion', 2, 46, 'Subscriptions'],
  ['Holmes Place', 4, 219, 'Health'],
  ['Apple.com/bill', 6, 39.9, 'Subscriptions'],
  ['Spotify', 11, 23.9, 'Subscriptions'],
  ['חברת החשמל', 18, 340, 'Utilities'],
  ['Figma', 21, 58, 'Subscriptions'],
  ['Dropbox', 24, 43, 'Subscriptions'],
  ['Netflix', 28, 54.9, 'Subscriptions'],
] as const;

/** Demo subscriptions: three charged months, then a year of expected charges. */
export function fixtureRecurringPayments(scenario: FixtureScenario): RecurringPayments {
  const today = scenario.currentDate;
  const empty = scenario.name === 'no-transactions' || scenario.name === 'light-data';
  const payments = (empty ? [] : demoSubscriptions).map(([name, day, amount, category]) => {
    const charges = Array.from({ length: 16 }, (_, index): RecurringCharge => {
      const date = `${shiftMonth(today.slice(0, 7), index - 3)}-${String(day).padStart(2, '0')}`;
      const isSimulatedLate =
        scenario.name === 'needs-attention' &&
        name === 'Holmes Place' &&
        date === `${today.slice(0, 7)}-04`;
      return {
        date,
        amount,
        status: !isSimulatedLate && date <= today ? 'charged' : 'expected',
      };
    });
    const charged = charges.filter((charge) => charge.status === 'charged');
    return {
      accountId: 'demo-account',
      merchantKey: name,
      name,
      accountName: 'Amex · 1004',
      category,
      currencyCode: 'ILS',
      usualAmount: amount,
      monthlyCost: amount,
      annualCost: Math.round(amount * 1200) / 100,
      frequency: 'monthly' as const,
      occurrences: charged.length,
      lastChargeDate: charged[charged.length - 1]!.date,
      nextExpectedDate: charges[charged.length]!.date,
      confidence: 'likely' as const,
      kind: 'subscription' as const,
      source: 'automatic' as const,
      charges,
    };
  });
  const monthlyCost =
    Math.round(payments.reduce((sum, payment) => sum + payment.monthlyCost, 0) * 100) / 100;
  return {
    asOfDate: today,
    payments,
    suggestions: [],
    excluded: [],
    totals: payments.length
      ? [
          {
            currencyCode: 'ILS',
            monthlyCost,
            annualCost: Math.round(monthlyCost * 1200) / 100,
          },
        ]
      : [],
    classificationPending: false,
  };
}

/**
 * Daily transactions for historical fixture months (e.g. August 2026) so turning the month on Home
 * shows real calendar stickers and day lists. The Mac API currently returns only summary totals
 * for historical overview months without per-day top merchants.
 */
export function fixtureHomeMonthTransactions(
  scenario: FixtureScenario,
  monthKey: string,
): Transaction[] {
  if (monthKey === scenario.monthKey) return scenario.transactions;
  if (scenario.name === 'no-transactions') return [];
  if (scenario.name === 'light-data') {
    return [
      {
        id: `hist-${monthKey}-groceries`,
        occurredAt: `${monthKey}-05T17:10:00+03:00`,
        merchant: 'רמי לוי שיווק השקמה',
        amount: -910,
        category: 'Groceries',
        account: 'One Zero · 4421',
        owner: 'Household',
        included: true,
        effectiveDate: `${monthKey}-05`,
      },
    ];
  }

  const template: Array<[number, string, number, string, string]> = [
    [1, 'עיריית תל אביב־יפו', -7200, 'Housing', 'Household'],
    [3, 'חברת החשמל', -490, 'Utilities', 'Household'],
    [5, 'רמי לוי שיווק השקמה', -742.5, 'Groceries', 'Household'],
    [7, 'Wolt · וולט', -164.8, 'Dining', 'Saar'],
    [9, 'סופר־פארם', -238.4, 'Health', 'Household'],
    [11, 'Gett', -92, 'Transport', 'Saar'],
    [13, 'שופרסל דיל רמת אביב', -618.2, 'Groceries', 'Household'],
    [15, 'Zara', -520, 'Shopping', 'Saar'],
    [18, 'Spotify', -23.9, 'Subscriptions', 'Saar'],
    [21, 'Figma', -58, 'Subscriptions', 'Saar'],
    [22, 'Coffee Lab', -48, 'Dining', 'Saar'],
    [24, 'Dropbox', -43, 'Subscriptions', 'Saar'],
    [26, 'רמי לוי שיווק השקמה', -685.3, 'Groceries', 'Household'],
    [28, 'Netflix', -54.9, 'Subscriptions', 'Household'],
  ];

  return template.map(([day, merchant, amount, category, owner]) => {
    const date = `${monthKey}-${String(day).padStart(2, '0')}`;
    return {
      id: `hist-${monthKey}-${day}-${category.toLowerCase()}`,
      occurredAt: `${date}T12:30:00+03:00`,
      merchant,
      amount,
      category,
      account: 'Isracard · 3098',
      owner,
      included: true,
      effectiveDate: date,
    };
  });
}

export function fixtureRecurringPaymentDetail(
  scenario: FixtureScenario,
  merchantKey: string,
): RecurringPaymentDetail | null {
  const payment = fixtureRecurringPayments(scenario).payments.find(
    (item) => item.merchantKey === merchantKey,
  );
  if (!payment) return null;
  return {
    payment,
    previousAmount: null,
    changedOnDate: null,
    transactions: payment.charges
      .filter((charge) => charge.status === 'charged')
      .reverse()
      .map(({ date, amount }) => ({
        id: `demo-${merchantKey}-${date}`,
        date,
        description: payment.name,
        amount,
        inPattern: true,
      })),
  };
}
