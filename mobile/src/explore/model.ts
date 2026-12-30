export type SpendingRow = {
  kind: 'category' | 'refunded' | 'received';
  name: string;
  value: number;
  color: string;
};

/**
 * The rows under "Spent in <month>": categories, then what was refunded, which together add up to
 * the figure. Categories that got back more than they spent follow and stay out of the sum.
 */
export function spendingRows(
  categories: readonly { name: string; spent: number; color: string }[],
  refunded: number,
  refundedColor: string,
): SpendingRow[] {
  const rows = (kind: 'category' | 'received', sign: 1 | -1) =>
    categories
      .filter((category) => category.spent * sign > 0)
      .map(({ name, spent, color }) => ({ kind, name, value: spent, color }))
      .sort((a, b) => (b.value - a.value) * sign);
  return [
    ...rows('category', 1),
    ...(refunded > 0
      ? [{ kind: 'refunded' as const, name: 'refunded', value: refunded, color: refundedColor }]
      : []),
    ...rows('received', -1),
  ];
}
