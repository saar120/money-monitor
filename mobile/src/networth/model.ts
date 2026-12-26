/** Room around the line so that its dot is never clipped. */
const SIDE = 8;
const TOP = 16;
const BOTTOM = 10;

export type Point = { x: number; y: number };

/** Points spread evenly from left to right, scaled between the lowest and highest total. */
export function linePoints(totals: readonly number[], width: number, height: number): Point[] {
  const low = Math.min(...totals);
  const span = Math.max(...totals) - low;
  const step = (width - SIDE * 2) / Math.max(1, totals.length - 1);
  return totals.map((total, index) => ({
    x: SIDE + index * step,
    y: TOP + (span ? 1 - (total - low) / span : 0.5) * (height - TOP - BOTTOM),
  }));
}

/** The point nearest to a horizontal position. */
export function indexAt(x: number, points: readonly Point[]): number {
  'worklet';
  if (points.length < 2) return 0;
  const step = points[1]!.x - points[0]!.x;
  return Math.max(0, Math.min(points.length - 1, Math.round((x - points[0]!.x) / step)));
}

/** The assets tile's share of the row: by proportion, neither tile under 30%. */
export function assetsShare(assets: number, debts: number): number {
  const total = assets + debts;
  return total > 0 ? Math.max(0.3, Math.min(0.7, assets / total)) : 0.5;
}
