export interface SquarifyInput {
  id: string;
  value: number;
}

export interface SquarifyRect<T extends SquarifyInput = SquarifyInput> {
  item: T;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface SquarifyOptions {
  gap?: number;
  direction?: 'ltr' | 'rtl';
}

function worstAspect(areas: readonly number[], shortSide: number): number {
  let sum = 0;
  for (const area of areas) sum += area;
  if (sum <= 0 || shortSide <= 0) return Infinity;
  const sideSq = shortSide * shortSide;
  const sumSq = sum * sum;
  let worst = 0;
  for (const area of areas) {
    const ratio = Math.max((sideSq * area) / sumSq, sumSq / (sideSq * area));
    if (ratio > worst) worst = ratio;
  }
  return worst;
}

/**
 * Bruls-Huizing-van Wijk squarified treemap layout.
 * Expects positive values; returns rectangles in pixels with optional gap and RTL mirroring.
 */
export function squarify<T extends SquarifyInput>(
  items: readonly T[],
  width: number,
  height: number,
  options?: SquarifyOptions,
): SquarifyRect<T>[] {
  if (width <= 0 || height <= 0 || items.length === 0) return [];
  const positive = items.filter((item) => item.value > 0);
  if (positive.length === 0) return [];

  const gap = options?.gap ?? 6;
  const rtl = options?.direction === 'rtl';

  let total = 0;
  for (const item of positive) total += item.value;
  if (total <= 0) return [];

  const totalArea = width * height;
  let remaining = positive.map((item) => ({ item, area: (item.value / total) * totalArea }));
  let x = 0;
  let y = 0;
  let w = width;
  let h = height;
  const raw: { item: T; x: number; y: number; width: number; height: number }[] = [];

  while (remaining.length > 0) {
    const shortSide = Math.min(w, h);
    const row = [remaining[0]!];
    const rowAreas = [remaining[0]!.area];
    let count = 1;

    while (count < remaining.length) {
      const candidate = remaining[count]!;
      const nextAreas = [...rowAreas, candidate.area];
      if (worstAspect(nextAreas, shortSide) <= worstAspect(rowAreas, shortSide)) {
        row.push(candidate);
        rowAreas.push(candidate.area);
        count++;
      } else {
        break;
      }
    }

    let rowSum = 0;
    for (const area of rowAreas) rowSum += area;
    const thickness = shortSide > 0 ? rowSum / shortSide : 0;
    let offset = 0;

    for (const entry of row) {
      const length = thickness > 0 ? entry.area / thickness : 0;
      if (w >= h) {
        raw.push({ item: entry.item, x, y: y + offset, width: thickness, height: length });
      } else {
        raw.push({ item: entry.item, x: x + offset, y, width: length, height: thickness });
      }
      offset += length;
    }

    if (w >= h) {
      x += thickness;
      w = Math.max(0, w - thickness);
    } else {
      y += thickness;
      h = Math.max(0, h - thickness);
    }
    remaining = remaining.slice(count);
  }

  const halfGap = gap / 2;
  return raw.map((rect) => {
    const padLeft = rect.x > 0.5 ? halfGap : 0;
    const padRight = rect.x + rect.width < width - 0.5 ? halfGap : 0;
    const padTop = rect.y > 0.5 ? halfGap : 0;
    const padBottom = rect.y + rect.height < height - 0.5 ? halfGap : 0;
    const rx = rect.x + padLeft;
    const ry = rect.y + padTop;
    const rw = Math.max(0, rect.width - padLeft - padRight);
    const rh = Math.max(0, rect.height - padTop - padBottom);
    return {
      item: rect.item,
      x: rtl ? width - (rx + rw) : rx,
      y: ry,
      width: rw,
      height: rh,
    };
  });
}

export interface FoldedMosaicResult<T extends SquarifyInput> {
  rects: SquarifyRect<T | { id: '__other__'; value: number }>[];
  folded: T[];
  otherValue: number;
}

/**
 * Sorts items largest-first, caps visible tiles to `maxVisible` (default 8) and folds the
 * smallest items into `"__other__"` until every tile is at least `minSide` (default 44) on a side.
 */
export function layoutMosaic<T extends SquarifyInput>(
  items: readonly T[],
  width: number,
  height: number,
  options?: SquarifyOptions & { maxVisible?: number; minSide?: number },
): FoldedMosaicResult<T> {
  const positive = items.filter((item) => item.value > 0).sort((a, b) => b.value - a.value);
  if (positive.length === 0 || width <= 0 || height <= 0) {
    return { rects: [], folded: [], otherValue: 0 };
  }

  const maxVisible = options?.maxVisible ?? 8;
  const minSide = options?.minSide ?? 44;

  const kept = [...positive];
  const folded: T[] = [];
  let otherValue = 0;

  while (kept.length > maxVisible) {
    const removed = kept.pop()!;
    folded.unshift(removed);
    otherValue += removed.value;
  }

  for (;;) {
    const combined: (T | { id: '__other__'; value: number })[] =
      otherValue > 0 ? [...kept, { id: '__other__', value: otherValue }] : [...kept];
    combined.sort((a, b) => b.value - a.value);

    const rects = squarify(combined, width, height, options);
    if (kept.length < 2 || rects.every((rect) => rect.width >= minSide && rect.height >= minSide)) {
      return { rects, folded, otherValue };
    }
    const removed = kept.pop()!;
    folded.unshift(removed);
    otherValue += removed.value;
  }
}
