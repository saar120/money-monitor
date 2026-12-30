import Constants from 'expo-constants';
import { Settings } from 'react-native';
import { fixtureScenarios, type FixtureScenario, type FixtureScenarioName } from './fixtures';
import { currentLanguage } from './locale-state';
import { fixtureCategoryName, t } from './translations';

function fixtureFreshnessDetail(detail: string): string {
  const labels: Record<string, string> = {
    'Updated just now': t('updatedJustNow'),
    'Updated 14 min ago': t('updatedMinutes', { count: 14 }),
    'Updated 2 hr ago': t('updatedHours', { count: 2 }),
    'Last valued 3 days ago': t('lastValuedDays', { count: 3 }),
    'Updated 5 min ago': t('updatedMinutes', { count: 5 }),
    'Connection needs attention': t('connectionNeedsAttention'),
    'Last updated yesterday': t('lastUpdatedYesterday'),
    'Never synced': t('neverSynced'),
    'Last updated 3 days ago': t('updatedDays', { count: 3 }),
    'Last valued 8 days ago': t('lastValuedDays', { count: 8 }),
  };
  return labels[detail] ?? detail;
}

const configuredScenario = Constants.expoConfig?.extra?.fixtureScenario;
const launchScenario =
  (typeof configuredScenario === 'string' ? configuredScenario : undefined) ||
  (Settings.get('MM_FIXTURE_SCENARIO') as string | undefined);
const launchRefreshDelay = Number(Settings.get('MM_FIXTURE_REFRESH_DELAY_MS')) || 0;
let fixtureMode = Boolean(launchScenario && launchScenario in fixtureScenarios);

let selectedScenario: FixtureScenarioName =
  launchScenario && launchScenario in fixtureScenarios
    ? (launchScenario as FixtureScenarioName)
    : 'normal';

export function selectFixtureScenario(value: string | string[] | undefined): void {
  const candidate = Array.isArray(value) ? value[0] : value;
  if (candidate && candidate in fixtureScenarios) {
    selectedScenario = candidate as FixtureScenarioName;
    fixtureMode = true;
  }
}

export function isFixtureMode(): boolean {
  return fixtureMode;
}

export function getFixtureScenario(): FixtureScenario {
  const scenario = { ...fixtureScenarios[selectedScenario] };
  if (selectedScenario === 'normal') {
    const before = Settings.get('MM_FIXTURE_BEFORE_PAYDAY') === '1';
    const salary = 32500;
    const categories = scenario.categories.map((c) => ({ category: c.name, amount: c.spent }));
    scenario.transactions = [
      ...scenario.transactions,
      ...[
        { id: 'txn-savings', merchant: 'Savings deposit', amount: -2000, category: 'savings' },
        { id: 'txn-refund', merchant: 'Travel refund', amount: 100, category: 'Travel' },
      ].map((tx) => ({
        ...tx,
        occurredAt: '2026-09-05T08:00:00+03:00',
        effectiveDate: '2026-09-05',
        included: true,
        owner: 'Household',
        account: 'One Zero · 4421',
      })),
    ];
    const values = [0, -2920, -4110, -6450, -8650, -12680, -15420, before ? -1320 : 31180];
    scenario.homeFinance = {
      saved: 2000,
      yearSaved: 18400,
      capacity: 9200,
      free: 30816.1,
      received: before ? 17500 : 50000,
      netSpent: 16820,
      expected: before ? salary : 0,
      pending: 0,
      recurring: 363.9,
      pair: null,
      categories: categories.map((c) =>
        c.category === 'Travel' ? { ...c, amount: c.amount - 2100 } : c,
      ),
      daily: values.map((value, day) => ({
        day,
        value,
        saved: day >= 5 ? 2000 : 0,
        yearSaved: day >= 5 ? 18400 : 16400,
        categories: [],
      })),
      upcoming: [
        ...(before
          ? [
              {
                date: '2026-09-10',
                name: 'Acme Labs',
                category: 'income',
                amount: salary,
                kind: 'salary' as const,
              },
            ]
          : []),
        {
          date: '2026-09-11',
          name: 'Spotify',
          category: 'Subscriptions',
          amount: -23.9,
          kind: 'bill',
        },
        {
          date: '2026-09-18',
          name: 'Electricity',
          category: 'Utilities',
          amount: -340,
          kind: 'bill',
        },
      ],
      forecast: [
        { day: 7, value: values[7] },
        ...(before ? [{ day: 10, value: 31180 }] : []),
        { day: 11, value: 31156.1 },
        { day: 18, value: 30816.1 },
        { day: 30, value: 30816.1 },
      ],
    };
    const variant = Settings.get('MM_FIXTURE_HOME_CASE');
    const finance = scenario.homeFinance;
    if (variant === 'pair') {
      scenario.transactions.push({
        ...scenario.transactions.find((tx) => tx.id === 'txn-savings')!,
        id: 'txn-mirror',
        account: 'Savings',
        merchant: 'Savings credit',
        amount: 2000,
      });
      Object.assign(finance, {
        pair: { from: '2026-09-05', to: '2026-09-05', ids: [1, 2] },
        daily: [],
        forecast: [],
        free: null,
        saved: null,
        yearSaved: null,
      });
    }
    if (variant === 'six' || variant === 'negative') {
      const delta = variant === 'six' ? 100000 : -40000;
      finance.free = 30816.1 + delta;
      finance.daily[7]!.value += delta;
      for (const point of finance.forecast) point.value += delta;
    }
    if (before) {
      scenario.transactions = scenario.transactions.filter((tx) => tx.amount !== salary);
      scenario.income = 17500;
    }
  }
  if (currentLanguage() !== 'he') return scenario;
  return {
    ...scenario,
    categories: scenario.categories.map((category) => ({
      ...category,
      name: fixtureCategoryName(category.name),
    })),
    budgets: scenario.budgets.map((budget) => ({
      ...budget,
      name:
        budget.name === 'Monthly spending'
          ? t('monthlySpending')
          : fixtureCategoryName(budget.name),
      categoryNames: budget.categoryNames?.map(fixtureCategoryName) ?? null,
    })),
    merchants: scenario.merchants.map((merchant) => ({
      ...merchant,
      category: fixtureCategoryName(merchant.category),
    })),
    transactions: scenario.transactions.map((transaction) => ({
      ...transaction,
      category: fixtureCategoryName(transaction.category),
    })),
    freshness: scenario.freshness.map((account) => ({
      ...account,
      detail: fixtureFreshnessDetail(account.detail),
    })),
  };
}

export function getFixtureRefreshDelay(): number {
  return Math.max(0, launchRefreshDelay);
}
