import assert from 'node:assert/strict';
import test from 'node:test';
import { activeFilters, monthlyActivity } from './activity-filters.ts';

test('Home links follow the Mac reporting cutoff and inclusion without adding a status filter', () => {
  const period = { startDate: '2026-09-01', endDate: '2026-09-07', inclusion: 'included' };
  for (const flow of ['debit', 'credit', 'net']) {
    assert.deepEqual(monthlyActivity('2026-09-07', flow), {
      ...period,
      direction: flow === 'net' ? undefined : flow,
    });
  }
  assert.equal(monthlyActivity('2024-02-29').startDate, '2024-02-01');
  assert.deepEqual(monthlyActivity('2025-02-29'), { inclusion: 'all' });
});

test('removing grouped filters clears both underlying fields and preserves other selections', () => {
  const criteria = { ...monthlyActivity('2026-09-07', 'credit'), account: 'Card', accountId: 'a1' };
  const filters = activeFilters(criteria);
  assert.equal(filters.length, 4);
  const [dates, account] = ['dates', 'account'].map(
    (key) => filters.find((f) => f.key === key)!.clear,
  );
  const next = { ...criteria, ...dates, ...account };
  assert.equal(next.accountId, undefined);
  assert.equal(next.endDate, undefined);
  assert.deepEqual(
    activeFilters(next).map((f) => f.key),
    ['direction', 'inclusion'],
  );
});

test('monthly links preserve commas and allow category filters to be replaced or removed', () => {
  const link = (raw: string) => monthlyActivity('2026-09-07', 'net', raw);
  assert.equal(link('["Food, drinks"]').category, 'Food, drinks');
  const group = link('["Housing","Bills"]');
  const chip = activeFilters(group).find((filter) => filter.key === 'categories')!;
  assert.equal({ ...group, ...chip.clear }.categories, undefined);
  for (const invalid of ['food', '{}', '[1]', '[""]']) assert.deepEqual(link(invalid), link('[]'));
});
