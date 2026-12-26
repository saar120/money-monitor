import { expect, it } from 'vitest';
import { changeRows, cents } from './model';

it('accounts for every agora across stretches, including new accounts, foreign assets and loans', () => {
  const balances = [
    [100, 0, 12.37 * 3.6, 0, 1, 1, 1, 1, 1, 1, 1],
    [101.12, 40.25, 13.01 * 3.6, -10.1, 2, 2, 2, 2, 2, 2, 2],
    [98, 40.35, 8.17 * 3.6, -10.1, 3, 3, 3, 3, 3, 3, 3],
  ].map((row) => row.map(cents));
  for (const [i, start] of balances.entries())
    for (const end of balances.slice(i + 1)) {
      const items = end.map((amount, id) => ({
        id,
        kind:
          id === 1 ? ('account' as const) : id === 3 ? ('liability' as const) : ('asset' as const),
        type: 'fund',
        name: String(id),
        added: start[id] === 0,
        change: (amount - (start[id] ?? 0)) / 100,
      }));
      for (const excluded of [new Set<number>(), new Set([2])]) {
        const sum = (row: number[]) => row.reduce((s, v, id) => s + (excluded.has(id) ? 0 : v), 0);
        const { visible, other, total } = changeRows(items, excluded, false);
        expect(visible.find((row) => row.id === 1)?.added).toBe(i === 0);
        expect(visible.reduce((s, r) => s + cents(r.change), cents(other))).toBe(
          sum(end) - sum(start),
        );
        expect(cents(total)).toBe(sum(end) - sum(start));
      }
    }
});
