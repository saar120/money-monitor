import { expect, it } from 'vitest';
import { changeRows, cents, stretchChange } from './model';

it('accounts for every agora across stretches, including new accounts, foreign assets and loans', () => {
  const balances = [
    [100, 0, 12.37 * 3.6, 0, 1, 1, 1, 1, 1, 1, 1],
    [101.12, 40.25, 13.01 * 3.6, -10.1, 2, 2, 2, 2, 2, 2, 2],
    [98, 40.35, 8.17 * 3.6, -10.1, 3, 3, 3, 3, 3, 3, 3],
  ].map((row) => row.map(cents));
  for (const [i, start] of balances.entries())
    for (const end of balances.slice(i + 1)) {
      const items = end.map((amount, id) => {
        const first = start[id] === 0 ? (balances[1]?.[id] ?? 0) : 0;
        return {
          id,
          kind:
            id === 1
              ? ('account' as const)
              : id === 3
                ? ('liability' as const)
                : ('asset' as const),
          type: 'fund',
          name: String(id),
          added: first / 100,
          change: (amount - first - (start[id] ?? 0)) / 100,
        };
      });
      for (const excluded of [new Set<number>(), new Set([2])]) {
        const sum = (row: number[]) => row.reduce((s, v, id) => s + (excluded.has(id) ? 0 : v), 0);
        const { visible, other, total, added, addedTotal } = changeRows(items, excluded, false);
        expect(added.map((row) => row.added)).toEqual(i === 0 ? [40.25, -10.1] : []);
        expect(visible.every((row) => row.change !== 0)).toBe(true);
        expect(visible.reduce((s, r) => s + cents(r.change), cents(other))).toBe(cents(total));
        expect(cents(total) + cents(addedTotal)).toBe(sum(end) - sum(start));
      }
    }
});

it('separates first asset and loan values and adds adjacent stretches exactly', () => {
  const points = [
    { date: '2026-01-01', value: 100, added: 100 },
    { date: '2026-02-01', value: 140.28, added: 40.25 },
    { date: '2026-03-01', value: 130.17, added: -10.1 },
  ];
  const first = stretchChange(points, 0, 1);
  const second = stretchChange(points, 1, 2);
  expect(first).toBe(0.03);
  expect(second).toBe(-0.01);
  expect(cents(stretchChange(points, 0, 2))).toBe(cents(first) + cents(second));
  expect(stretchChange(points.slice(0, 1), 0, 0)).toBe(0);
});

it('keeps additions without changes and excludes only matching assets', () => {
  const asset = { kind: 'asset' as const, id: 1, name: 'Fund', type: 'fund', added: 80, change: 2 };
  const loan = { ...asset, kind: 'liability' as const, added: -100, change: 0 };
  const rows = changeRows([asset, loan], new Set([1]), false);
  expect(rows.visible).toEqual([]);
  expect(rows.total).toBe(0);
  expect(rows.added).toEqual([loan]);
  expect(rows.addedTotal).toBe(-100);
});
