import assert from 'node:assert/strict';
import test from 'node:test';
import { groupTransactions } from './group-transactions.ts';
test('day totals sum signed rows only within a single currency', () => {
  const day = '2026-01-01';
  const row = {
    id: '1',
    effectiveDate: day,
    occurredAt: day,
    merchant: 'Test',
    account: 'Card',
    category: 'Food',
    owner: 'Demo',
    included: true,
    amount: -12,
    currencyCode: 'ILS',
  };
  const refund = { ...row, id: '2', amount: 3 };
  assert.deepEqual(groupTransactions([row, refund], day)[0]?.total, {
    value: -9,
    currencyCode: 'ILS',
  });
  assert.equal(groupTransactions([row, { ...refund, currencyCode: 'USD' }], day)[0]?.total, null);
});
