import assert from 'node:assert/strict';
import test from 'node:test';
import { budgetHeadline } from '../design/home-model.ts';
import { fixtureScenarios } from '../fixtures.ts';
import { bySpent, closedHeights, layerState, openHeights } from './layers.ts';

const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);
const room = { area: 600, inset: 80, min: 50, fixed: false };

test('what the layers say adds up to the headline, with one over and one used up', () => {
  const { budgets, monthKey, currentDate } = fixtureScenarios.normal;
  const states = budgets.map(layerState);
  assert.equal(states.filter((s) => s.kind === 'over').length, 1);
  assert.equal(states.filter((s) => s.kind === 'used').length, 1);
  assert.equal(
    sum(states.map((s) => (s.kind === 'over' ? -s.amount : s.amount))),
    budgetHeadline(budgets, monthKey, currentDate).left,
  );
});

test('layers are ordered by spending and fill the screen', () => {
  const spent = bySpent(fixtureScenarios.normal.budgets).map((budget) => budget.spent);
  assert.deepEqual(
    spent,
    [...spent].sort((a, b) => a - b),
  );
  const heights = closedHeights(spent, room);
  assert.ok(Math.abs(sum(heights) - room.area) < 0.001);
  assert.ok(heights.every((height) => height >= 50));
  assert.ok(heights.at(-1)! >= 60 + room.inset);
});

test('nine layers or large text keep the minimum and scroll', () => {
  const nine = closedHeights(Array(9).fill(100), room);
  assert.deepEqual(nine, [50, 50, 50, 50, 50, 50, 50, 50, 140]);
  assert.deepEqual(closedHeights([1, 900], { ...room, fixed: true }), [50, 140]);
  assert.deepEqual(closedHeights([0, 0], room), [300, 300]);
});

test('the open layer takes its content and the others close', () => {
  assert.deepEqual(openHeights(3, 1, { openHeight: 300, inset: 80, min: 43 }), [43, 300, 123]);
});
