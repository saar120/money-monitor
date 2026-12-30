import { expect, it } from 'vitest';
import { affectedBy } from './resources';

it('follows what is computed from a change, through other resources', () => {
  expect(affectedBy(['categories'])).toEqual(
    new Set(['categories', 'transactions', 'summary', 'budgets', 'recurring']),
  );
  expect(affectedBy(['liabilities'])).toEqual(new Set(['liabilities', 'netWorth']));
  expect(affectedBy(['exchangeRates'])).toEqual(
    new Set(['exchangeRates', 'assets', 'liabilities', 'netWorth']),
  );
  expect(affectedBy(['accounts'])).toEqual(
    new Set([
      'accounts',
      'ownershipRules',
      'transactions',
      'summary',
      'budgets',
      'recurring',
      'assets',
      'netWorth',
      'sync',
    ]),
  );
  expect(affectedBy(['settings'])).toEqual(new Set(['settings', 'recurring', 'summary']));
});
