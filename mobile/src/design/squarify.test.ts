import assert from 'node:assert/strict';
import test from 'node:test';
import { layoutMosaic, squarify } from '../../../src/shared/design/squarify.ts';

test('squarify fills its bounds without overlap', () => {
  const items = [
    { id: 'housing', value: 7200 },
    { id: 'groceries', value: 2850 },
    { id: 'dining', value: 2160 },
    { id: 'transport', value: 1550 },
  ];
  const rects = squarify(items, 362, 210, { gap: 6 });

  assert.equal(rects.length, 4);
  for (const [i, a] of rects.entries()) {
    assert.ok(a.x >= -0.01 && a.x + a.width <= 362.01);
    assert.ok(a.y >= -0.01 && a.y + a.height <= 210.01);
    for (const b of rects.slice(i + 1)) {
      const apart =
        a.x + a.width <= b.x ||
        b.x + b.width <= a.x ||
        a.y + a.height <= b.y ||
        b.y + b.height <= a.y;
      assert.ok(apart, `${a.item.id} and ${b.item.id} overlap`);
    }
  }
});

test('layoutMosaic folds tiny categories into __other__ so no tile shrinks below 44pt', () => {
  const items = [
    { id: 'housing', value: 7200 },
    { id: 'groceries', value: 2850 },
    { id: 'dining', value: 2160 },
    { id: 'tiny1', value: 80 },
    { id: 'tiny2', value: 60 },
    { id: 'tiny3', value: 40 },
  ];
  const result = layoutMosaic(items, 362, 210, { minSide: 44 });
  assert.ok(result.folded.length > 0);
  assert.ok(result.otherValue > 0);
  const sum = result.rects.reduce((acc, r) => acc + r.item.value, 0);
  assert.equal(
    sum,
    items.reduce((acc, item) => acc + item.value, 0),
  );
  assert.ok(result.rects.every((rect) => rect.width >= 44 && rect.height >= 44));
});
