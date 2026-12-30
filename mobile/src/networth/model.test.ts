import assert from 'node:assert/strict';
import test from 'node:test';
import { assetsShare, indexAt, linePoints } from './model.ts';

test('the line spans the width and a flat history sits in the middle', () => {
  const points = linePoints([10, 30, 20], 116, 126);
  assert.deepEqual(points, [
    { x: 8, y: 116 },
    { x: 58, y: 16 },
    { x: 108, y: 66 },
  ]);
  assert.equal(linePoints([5, 5], 116, 126)[0]!.y, 66);
  assert.equal(indexAt(-20, points), 0);
  assert.equal(indexAt(70, points), 1);
  assert.equal(indexAt(500, points), 2);
});

test('neither tile gets under 30% of the row', () => {
  assert.equal(assetsShare(1_512_000, 227_500), 0.7);
  assert.equal(assetsShare(0, 100), 0.3);
  assert.equal(assetsShare(60, 40), 0.6);
  assert.equal(assetsShare(0, 0), 0.5);
});
