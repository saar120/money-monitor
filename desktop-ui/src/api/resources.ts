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
  ownershipRules: [],
  transactions: ['accounts', 'categories', 'ownershipRules', 'members'],
  summary: ['transactions'],
  budgets: ['transactions', 'categories'],
  recurring: ['transactions', 'accounts'],
  assets: [],
  liabilities: [],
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
