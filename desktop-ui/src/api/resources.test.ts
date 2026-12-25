import { expect, it } from 'vitest';
import { affectedBy } from './resources';

it('follows what is computed from a change, through other resources', () => {
  expect(affectedBy(['categories'])).toEqual(
    new Set(['categories', 'transactions', 'summary', 'budgets', 'recurring']),
  );
  expect(affectedBy(['liabilities'])).toEqual(new Set(['liabilities', 'netWorth']));
});
