import assert from 'node:assert/strict';
import test from 'node:test';
import { isRootTabIndexPath, rootTabFromPath, rootTabHref } from './navigation-state.ts';

test('root tab persistence follows tab drill-down routes', () => {
  assert.equal(rootTabFromPath('/home'), 'home');
  assert.equal(rootTabFromPath('/explore'), 'explore');
  assert.equal(rootTabFromPath('/explore/category/Dining'), 'explore');
  assert.equal(rootTabFromPath('/activity/transaction-42'), 'activity');
  assert.equal(rootTabFromPath('/advisor'), 'advisor');
  assert.equal(rootTabFromPath('/transaction/42'), null);
});

test('saved tabs resolve to valid root routes', () => {
  assert.equal(rootTabHref('activity'), '/(tabs)/activity');
  assert.equal(rootTabHref('advisor'), '/(tabs)/advisor');
  assert.equal(rootTabHref('anything-else'), '/(tabs)/home');
});

test('only root tab index routes wait on tab screen layout to release launch cover', () => {
  assert.equal(isRootTabIndexPath('/home'), true);
  assert.equal(isRootTabIndexPath('/(tabs)/explore'), true);
  assert.equal(isRootTabIndexPath('/activity/'), true);
  assert.equal(isRootTabIndexPath('/advisor'), true);
  assert.equal(isRootTabIndexPath('/'), false);
  assert.equal(isRootTabIndexPath('/explore/budgets'), false);
  assert.equal(isRootTabIndexPath('/foundation'), false);
});
