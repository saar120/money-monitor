export const LAYER = 50;
/** A closed layer while another one is open. */
export const LAYER_CLOSED = 43;
export const LAYER_HEAD = 54;
const LAST_ABOVE_BAR = 60;
const SCROLLS_FROM = 9;

/** Least spent lies on top, most spent at the bottom. */
export function bySpent<T extends { spent: number }>(budgets: readonly T[]): T[] {
  return [...budgets].sort((a, b) => a.spent - b.spent);
}

/** What one layer says: the amount left or over, or that it is used up. */
export function layerState({ remaining }: { remaining: number }) {
  if (Math.abs(remaining) < 0.5) return { kind: 'used' as const, amount: 0 };
  return {
    kind: remaining < 0 ? ('over' as const) : ('left' as const),
    amount: Math.abs(remaining),
  };
}

/**
 * Visible height of every closed layer, by what was spent. Together they fill `area` (down to the
 * screen's end); the last one also reaches under the tab bar (`inset`).
 */
export function closedHeights(
  spent: readonly number[],
  { area, inset, min, fixed }: { area: number; inset: number; min: number; fixed: boolean },
): number[] {
  const mins = spent.map((_, i) =>
    i === spent.length - 1 ? Math.max(min, LAST_ABOVE_BAR) + inset : min,
  );
  if (fixed || spent.length >= SCROLLS_FROM) return mins;
  // Share the space by spending; whoever would fall under its minimum keeps the minimum.
  const held = new Set<number>();
  for (;;) {
    let room = area;
    let total = 0;
    spent.forEach((value, i) => {
      if (held.has(i)) room -= mins[i]!;
      else total += Math.max(value, 0);
    });
    const free = spent.length - held.size;
    const heights = spent.map((value, i) => {
      if (held.has(i)) return mins[i]!;
      return total > 0 ? (room * Math.max(value, 0)) / total : room / free;
    });
    const short = heights.flatMap((height, i) => (!held.has(i) && height < mins[i]! ? [i] : []));
    if (!short.length) return heights;
    short.forEach((i) => held.add(i));
  }
}

export function openHeights(
  count: number,
  open: number,
  { openHeight, inset, min }: { openHeight: number; inset: number; min: number },
): number[] {
  return Array.from({ length: count }, (_, i) => {
    const height = i === open ? openHeight : min;
    return i === count - 1 ? height + inset : height;
  });
}
