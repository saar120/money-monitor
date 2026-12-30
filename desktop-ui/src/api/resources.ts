import type { QueryClient } from '@tanstack/react-query';

/**
 * What each kind of data is computed from. Every query key starts with one of these names, and
 * every write names what it changed, so nothing on screen goes stale and no write needs its own
 * list of queries to refresh.
 */
const computedFrom = {
  accounts: [],
  members: [],
  categories: [],
  ownershipRules: ['accounts'],
  transactions: ['accounts', 'categories', 'ownershipRules', 'members'],
  summary: ['transactions', 'recurring'],
  budgets: ['transactions', 'categories'],
  recurring: ['transactions', 'accounts', 'settings'],
  assets: ['accounts', 'exchangeRates'],
  liabilities: ['exchangeRates'],
  netWorth: ['accounts', 'assets', 'liabilities', 'exchangeRates'],
  exchangeRates: [],
  sync: ['accounts'],
  advisor: [],
  alerts: [],
  settings: [],
  updates: [],
  mobileAccess: [],
} as const;

export type Resource = keyof typeof computedFrom;

/** Every resource backed by the local server database or files (not desktop shell state). */
export const serverResources: readonly Resource[] = [
  'accounts',
  'members',
  'categories',
  'ownershipRules',
  'assets',
  'liabilities',
  'exchangeRates',
  'advisor',
  'alerts',
  'settings',
  'sync',
];

const sources: Record<Resource, readonly Resource[]> = computedFrom;

/** The changed resources and everything computed from them, directly or through others. */
export function affectedBy(changed: readonly Resource[]): Set<Resource> {
  const affected = new Set(changed);
  for (const resource of affected)
    for (const [name, from] of Object.entries(sources) as [Resource, readonly Resource[]][])
      if (from.includes(resource)) affected.add(name);
  return affected;
}

/** Refetches what is on screen and marks the rest stale. */
export function refresh(client: QueryClient, ...changed: Resource[]): Promise<void> {
  const affected = affectedBy(changed);
  return client.invalidateQueries({ predicate: ({ queryKey }) => affected.has(queryKey[0]) });
}
