import assert from 'node:assert/strict';
import test from 'node:test';
import { spendingRows } from '../explore/model.ts';
import {
  compareMonths,
  endOfMonth,
  merchantBreakdown,
  monthsEndingAt,
  monthStats,
  refundedAmount,
  stackedParts,
} from './model.ts';

const total = (values: number[]) =>
  Math.round(values.reduce((sum, value) => sum + value, 0) * 100) / 100;

test('the chart ends at the chosen month and never invents one', () => {
  const months = ['2026-01', '2026-02', '2026-03', '2026-04'].map((month) => ({ month }));
  assert.deepEqual(
    monthsEndingAt(months, '2026-03', '3').map((item) => item.month),
    ['2026-01', '2026-02', '2026-03'],
  );
  assert.equal(monthsEndingAt(months, '2026-02', '6').length, 2);
  assert.equal(endOfMonth('2028-02'), '2028-02-29');
});

test('comparisons name the month before and stay quiet without one', () => {
  assert.deepEqual(compareMonths(690, 1000, '2026-01', false), {
    kind: 'less',
    delta: 310,
    prevMonth: '2025-12',
    samePoint: false,
  });
  assert.equal(compareMonths(100.4, 100, '2026-09', true)?.kind, 'same');
  assert.equal(compareMonths(100, null, '2026-09', false), null);
  assert.equal(compareMonths(0, 0, '2026-09', false), null);
});

test('average, highest and lowest come from the shown months', () => {
  const stats = monthStats([
    { month: '2026-07', value: 300 },
    { month: '2026-08', value: 0 },
    { month: '2026-09', value: 100 },
  ]);
  assert.equal(stats?.average, 133.33);
  assert.equal(stats?.highest.month, '2026-07');
  assert.equal(stats?.lowest.month, '2026-08');
});

test('merchant rows with "other" add up to the category and its change', () => {
  const merchant = { category: 'Dining', count: 1 };
  const { rows, other } = merchantBreakdown(
    [
      { ...merchant, name: 'A', current: 120.5, previous: 200 },
      { ...merchant, name: 'B', current: 300, previous: 0 },
      { ...merchant, name: 'C', category: 'Travel', current: 900, previous: 0 },
    ],
    { name: 'Dining', spent: 500, previous: 260 },
  );
  assert.deepEqual(
    rows.map((row) => row.name),
    ['B', 'A'],
  );
  assert.equal(total([...rows.map((row) => row.current), other!.value]), 500);
  assert.equal(total([...rows.map((row) => row.current - row.previous), other!.delta]), 240);
});

test('a column keeps six categories and the rest, and rows add up in a refund month', () => {
  const categories = [800, 700, 600, 500, 400, 300, 200, 100, -50].map((spent, index) => ({
    name: `c${index}`,
    spent,
    color: '#000000',
  }));
  const parts = stackedParts(
    categories,
    categories.map((category) => category.name),
    '#888888',
  );
  assert.equal(parts.length, 7);
  assert.equal(parts.at(-1)?.value, 300);
  assert.equal(total(parts.map((part) => part.value)), 3600);

  const refunded = refundedAmount(3650, categories);
  const rows = spendingRows(categories, refunded, '#888888');
  assert.equal(total(rows.filter((row) => row.kind !== 'received').map((row) => row.value)), 3650);
});
