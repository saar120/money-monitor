import { describe, expect, it } from 'vitest';
import { layoutMosaic, squarify } from '@shared/design/squarify';

describe('squarify', () => {
  it('returns empty for empty, non-positive, or zero-area inputs', () => {
    expect(squarify([], 400, 300)).toEqual([]);
    expect(squarify([{ id: 'a', value: 0 }], 400, 300)).toEqual([]);
    expect(squarify([{ id: 'a', value: 100 }], 0, 300)).toEqual([]);
  });

  it('fills the exact box for a single item with no stray gap', () => {
    const [rect] = squarify([{ id: 'housing', value: 5400 }], 500, 300);
    expect(rect).toEqual({
      item: { id: 'housing', value: 5400 },
      x: 0,
      y: 0,
      width: 500,
      height: 300,
    });
  });

  it('produces non-overlapping tiles proportional to value inside bounds', () => {
    const items = [
      { id: 'housing', value: 5400 },
      { id: 'kids', value: 2350 },
      { id: 'groceries', value: 1342 },
      { id: 'shopping', value: 1180 },
      { id: 'utilities', value: 585 },
      { id: 'health', value: 568 },
    ];
    const rects = squarify(items, 600, 300, { gap: 0 });
    expect(rects).toHaveLength(items.length);

    const totalArea = rects.reduce((sum, r) => sum + r.width * r.height, 0);
    expect(totalArea).toBeCloseTo(600 * 300, 3);

    for (const r of rects) {
      expect(r.x).toBeGreaterThanOrEqual(-0.001);
      expect(r.y).toBeGreaterThanOrEqual(-0.001);
      expect(r.x + r.width).toBeLessThanOrEqual(600.001);
      expect(r.y + r.height).toBeLessThanOrEqual(300.001);
    }

    // Check pairwise non-overlap
    for (let i = 0; i < rects.length; i++) {
      for (let j = i + 1; j < rects.length; j++) {
        const a = rects[i]!;
        const b = rects[j]!;
        const overlapX = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
        const overlapY = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
        expect(overlapX <= 0.01 || overlapY <= 0.01).toBe(true);
      }
    }
  });

  it('mirrors horizontally in RTL', () => {
    const items = [
      { id: 'a', value: 60 },
      { id: 'b', value: 25 },
      { id: 'c', value: 15 },
    ];
    const ltr = squarify(items, 500, 300, { gap: 6, direction: 'ltr' });
    const rtl = squarify(items, 500, 300, { gap: 6, direction: 'rtl' });
    for (let i = 0; i < items.length; i++) {
      expect(rtl[i]!.x + rtl[i]!.width + ltr[i]!.x).toBeCloseTo(500, 4);
      expect(rtl[i]!.y).toBeCloseTo(ltr[i]!.y, 4);
      expect(rtl[i]!.width).toBeCloseTo(ltr[i]!.width, 4);
      expect(rtl[i]!.height).toBeCloseTo(ltr[i]!.height, 4);
    }
  });
});

describe('layoutMosaic', () => {
  it('folds items past maxVisible and tiles under 44px into Other', () => {
    const many = Array.from({ length: 20 }, (_, i) => ({
      id: `cat-${i}`,
      value: Math.max(10, 1000 - i * 50),
    }));
    const result = layoutMosaic(many, 520, 260, { maxVisible: 8, minSide: 44 });
    expect(result.folded.length).toBeGreaterThanOrEqual(12);
    expect(result.otherValue).toBeGreaterThan(0);
    expect(result.rects.some((r) => r.item.id === '__other__')).toBe(true);
    for (const rect of result.rects) {
      expect(rect.width).toBeGreaterThanOrEqual(44);
      expect(rect.height).toBeGreaterThanOrEqual(44);
    }
  });

  it('folds tiny tail categories into Other until every tile fits minSide', () => {
    const skewed = [
      { id: 'housing', value: 5400 },
      { id: 'groceries', value: 1340 },
      { id: 'dining', value: 240 },
      { id: 'fuel', value: 180 },
      { id: 'cafe', value: 150 },
    ];
    const result = layoutMosaic(skewed, 480, 240, { minSide: 44 });
    expect(result.folded.length).toBeGreaterThan(0);
    for (const rect of result.rects) {
      expect(rect.width).toBeGreaterThanOrEqual(44);
      expect(rect.height).toBeGreaterThanOrEqual(44);
    }
  });

  it('keeps the dominant category and folds all tail items when one category is over 90%', () => {
    const dominant = [
      { id: 'housing', value: 11600 },
      { id: 'groceries', value: 420 },
      { id: 'dining', value: 240 },
      { id: 'fuel', value: 180 },
      { id: 'cafe', value: 150 },
    ];
    const result = layoutMosaic(dominant, 480, 240, { minSide: 44 });
    expect(result.folded).toHaveLength(4);
    expect(result.rects.map((r) => r.item.id)).toEqual(['housing', '__other__']);
  });
});
