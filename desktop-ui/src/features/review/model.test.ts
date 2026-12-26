import { expect, it } from 'vitest';
import type { Transaction } from '@shared/api/transactions';
import { remaining, successor, initial, categorize, decision } from './model';
it('takes the same slot or steps back at the end', () => {
  const rows = remaining([{ id: 1 }, { id: 2 }, { id: 3 }], new Set([2]));
  expect(rows).toEqual([{ id: 1 }, { id: 3 }]);
  expect(successor(rows, 1)).toBe(3);
  expect(successor(rows, 3)).toBe(1);
  expect(successor([{ id: 1 }], 1)).toBeUndefined();
});
it('previews category defaults and sends only deliberate overrides', () => {
  const row = {
    id: 1,
    resourceVersion: 2,
    expenseOwnerType: 'shared',
    effectiveDate: '2026-01-02',
    inclusionSource: 'category',
  } as Transaction;
  const draft = initial(row);
  expect(decision(draft)).toBeNull();
  const transfer = categorize(draft, 'transfer', true);
  expect(transfer.included).toBe(false);
  expect(decision(transfer)).not.toHaveProperty('included');
  expect(decision(transfer)).not.toHaveProperty('effectiveDate');
  expect(decision({ ...transfer, date: '1999-01-01' })).toBeNull();
  expect(decision(categorize({ ...transfer, touched: true, date: '' }, 'shopping'))).toMatchObject({
    included: false,
    effectiveDate: null,
  });
});
