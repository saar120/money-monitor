import { expect, it } from 'vitest';
import { compareSpending } from './comparison';

const compare = (spent: number, before: number) => compareSpending(spent, before, '2026-08', true);

it('compares with a month that had spending, and says nothing about one without', () => {
  expect(compare(250, 100.5)).toMatchObject({ kind: 'more', delta: 149.5, samePoint: true });
  expect(compare(80, 100)).toMatchObject({ kind: 'less', delta: 20 });
  expect(compare(100.6, 100)).toMatchObject({ kind: 'same', delta: 0 });
  expect(compare(250, 0)).toBeNull();
});
