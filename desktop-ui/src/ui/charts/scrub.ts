/** Finds the index whose pixel X is closest to `localX`. Returns -1 when empty. */
export function nearestIndex(localX: number, xs: readonly number[]): number {
  if (xs.length === 0) return -1;
  let best = 0;
  let bestDistance = Math.abs(localX - xs[0]!);
  for (let i = 1; i < xs.length; i++) {
    const distance = Math.abs(localX - xs[i]!);
    if (distance < bestDistance) {
      bestDistance = distance;
      best = i;
    }
  }
  return best;
}

/**
 * Keyboard step for a horizontal left-to-right axis slider.
 * Returns `undefined` when the key is not handled, `null` to clear scrubbing,
 * or a clamped index in `[0, count - 1]`.
 */
export function stepScrubIndex(
  current: number | null,
  key: string,
  count: number,
  step = 1,
): number | null | undefined {
  if (count <= 0) return undefined;
  const last = count - 1;
  switch (key) {
    case 'ArrowLeft':
      return current === null ? last : Math.max(0, current - step);
    case 'ArrowRight':
      return current === null ? 0 : Math.min(last, current + step);
    case 'Home':
      return 0;
    case 'End':
      return last;
    case 'Escape':
      return null;
    default:
      return undefined;
  }
}

/** Normalises two drag indices into an ordered `[from, to]` stretch, or `null` if equal. */
export function normalizeStretch(
  anchor: number,
  current: number,
  count: number,
): readonly [number, number] | null {
  if (count < 2) return null;
  const a = Math.min(Math.max(anchor, 0), count - 1);
  const b = Math.min(Math.max(current, 0), count - 1);
  if (a === b) return null;
  return a < b ? [a, b] : [b, a];
}

/**
 * Moves one end of an active stretch by `delta`, keeping `from < to` within `[0, count - 1]`.
 */
export function moveStretchHandle(
  stretch: readonly [number, number],
  end: 'start' | 'end',
  next: number,
  count: number,
): readonly [number, number] {
  const [from, to] = stretch;
  if (end === 'start') {
    const clamped = Math.min(Math.max(next, 0), to - 1);
    return [clamped, to];
  }
  const clamped = Math.min(Math.max(next, from + 1), count - 1);
  return [from, clamped];
}
