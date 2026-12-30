import assert from 'node:assert/strict';
import test from 'node:test';
import { computePhoneHomeModel } from '../design/home-model.ts';
import { fixtureScenarios } from '../fixtures.ts';
import { spendingRows } from './model.ts';

test('spending rows add up to the figure in every fixture', () => {
  for (const overview of Object.values(fixtureScenarios)) {
    const { spent, refunded } = computePhoneHomeModel({
      overview,
      today: overview.currentDate,
      scope: null,
      transactions: [],
      recurring: [],
    });
    const rows = spendingRows(overview.categories, refunded, '#000000');
    const sum = rows
      .filter((row) => row.kind !== 'received')
      .reduce((total, row) => total + row.value, 0);
    if (rows.length) assert.equal(Math.round(sum * 100), Math.round(spent * 100), overview.name);
  }
});

test('money that came back is listed last, not among the spending', () => {
  const rows = spendingRows(
    [
      { name: 'Other', spent: -20, color: '#1' },
      { name: 'Dining', spent: 50, color: '#2' },
    ],
    5,
    '#3',
  );
  assert.deepEqual(
    rows.map((row) => row.kind),
    ['category', 'refunded', 'received'],
  );
});
