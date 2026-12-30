import { expect, test } from 'vitest';
import { chartLabel } from './chart-label';

test('names categories and calendar months and preserves other labels', () => {
  const categories = new Map([['rent', 'Housing']]);
  const labels = ['rent', '2026-09', '2026-13', 'Rent paid'];
  expect(labels.map((label) => chartLabel(label, categories, () => 'September 2026'))).toEqual([
    'Housing',
    'September 2026',
    '2026-13',
    'Rent paid',
  ]);
});
