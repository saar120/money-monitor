import type { HeroMode, HomeDayMark, PaceSeriesPoint } from './model';

export interface PaceGeometryInput {
  readonly width: number;
  readonly height: number;
  readonly daysTotal: number;
  readonly heroMode: HeroMode;
  readonly planned: number;
  readonly series: readonly PaceSeriesPoint[];
  readonly forecast?: readonly PaceSeriesPoint[];
  readonly prevSeries: readonly PaceSeriesPoint[];
  readonly marks: readonly HomeDayMark[];
}

export interface PlacedPaceMark {
  readonly day: number;
  readonly x: number;
  readonly y: number;
  /** `sticker` (32px spent / 26px upcoming), `dot` (8px), or `hidden` (dot under a sticker). */
  readonly role: 'sticker' | 'dot' | 'hidden';
  /** Target pixel diameter in Pace view. */
  readonly targetSize: number;
}

export interface PaceGeometry {
  readonly plotLeft: number;
  readonly plotRight: number;
  readonly plotTop: number;
  readonly plotBottom: number;
  /** Y coordinate of the zero base line (stays visible even when `left` drops below 0). */
  readonly zeroY: number;
  readonly projected?: { value: number; y: number };
  readonly linePath: string;
  readonly areaPath: string;
  readonly dottedPath: string;
  readonly prevPath: string;
  readonly endPoint: {
    readonly day: number;
    readonly x: number;
    readonly y: number;
    readonly value: number;
  } | null;
  readonly prevEndPoint: { readonly x: number; readonly y: number } | null;
  readonly startPoint: { readonly x: number; readonly y: number; readonly value: number } | null;
  readonly xTicks: readonly { readonly day: number; readonly x: number }[];
  readonly marks: ReadonlyMap<number, PlacedPaceMark>;
  readonly xForDay: (day: number) => number;
  readonly yForValue: (value: number) => number;
  readonly dayForX: (x: number) => number;
}

const PAD_X = 30;
const PAD_TOP = 64;
const PAD_BOTTOM = 44;
const MAX_BIG_STICKERS = 5;
const MIN_STICKER_DISTANCE = 42;
const ENDPOINT_CLEARANCE = 32;
const DOT_HIDE_DISTANCE = 24;

function smoothCubicPath(points: readonly { readonly x: number; readonly y: number }[]): string {
  if (points.length === 0) return '';
  const first = points[0]!;
  let d = `M${first.x.toFixed(1)},${first.y.toFixed(1)}`;
  for (let i = 1; i < points.length; i++) {
    const prev = points[i - 1]!;
    const curr = points[i]!;
    const midX = (prev.x + curr.x) / 2;
    d += ` C${midX.toFixed(1)},${prev.y.toFixed(1)} ${midX.toFixed(1)},${curr.y.toFixed(1)} ${curr.x.toFixed(1)},${curr.y.toFixed(1)}`;
  }
  return d;
}

/**
 * Pure SVG path and mark placement for Home's Pace view.
 * No chart library: marks use these exact `(x, y)` coordinates as `--px --py` CSS variables so
 * switching between Calendar and Pace flies them smoothly in one frame.
 */
export function buildPaceGeometry(input: PaceGeometryInput): PaceGeometry {
  const { width, height, daysTotal, heroMode, planned, series, prevSeries, marks } = input;
  const plotLeft = PAD_X;
  const plotRight = Math.max(plotLeft + 1, width - PAD_X);
  const plotTop = PAD_TOP;
  const plotBottom = Math.max(plotTop + 1, height - PAD_BOTTOM);
  const plotWidth = plotRight - plotLeft;
  const plotHeight = plotBottom - plotTop;
  const denomDays = Math.max(1, daysTotal);

  const activeValues: number[] = [0];
  if (heroMode === 'left' && planned > 0) activeValues.push(planned);
  for (const pt of series) activeValues.push(pt.value);
  // Include previous month in Y bounds only for Spent mode; in Left mode the active budget range owns the scale.
  if (heroMode === 'spent') {
    for (const pt of prevSeries) activeValues.push(pt.value);
  }

  for (const pt of input.forecast ?? []) activeValues.push(pt.value);
  const rawMax = Math.max(...activeValues);
  const rawMin = Math.min(...activeValues);

  const yMax = rawMax > 0 ? (heroMode === 'left' ? Math.max(planned, rawMax) : rawMax * 1.06) : 100;
  // When over budget (`rawMin < 0`), give room below the zero base line so the curve clearly dips under it.
  const yMin = rawMin < 0 ? rawMin * 1.15 : 0;
  const ySpan = Math.max(1, yMax - yMin);

  const xForDay = (day: number): number => plotLeft + (day / denomDays) * plotWidth;
  const yForValue = (value: number): number => plotBottom - ((value - yMin) / ySpan) * plotHeight;
  const dayForX = (x: number): number => {
    const ratio = (x - plotLeft) / plotWidth;
    return Math.max(1, Math.min(daysTotal, Math.round(ratio * denomDays)));
  };

  const zeroY = yForValue(0);

  const mainCoords = series.map((pt) => ({
    day: pt.day,
    value: pt.value,
    x: xForDay(pt.day),
    y: yForValue(pt.value),
  }));

  const linePath = smoothCubicPath(mainCoords);
  const last = mainCoords[mainCoords.length - 1] ?? null;
  const first = mainCoords[0] ?? null;

  const areaPath =
    mainCoords.length >= 2 && last && first
      ? `${linePath} L${last.x.toFixed(1)},${zeroY.toFixed(1)} L${first.x.toFixed(1)},${zeroY.toFixed(1)} Z`
      : '';

  // Dotted horizontal continuation after today in Left mode (or when upcoming charges exist).
  const hasUpcoming = marks.some((mark) => mark.kind === 'upcoming');
  const dottedPath = input.forecast
    ? input.forecast
        .map((pt, i) =>
          i === 0
            ? 'M' + String(xForDay(pt.day)) + ',' + String(yForValue(pt.value))
            : ' H' + String(xForDay(pt.day)) + ' V' + String(yForValue(pt.value)),
        )
        .join('')
    : last && last.day < daysTotal && (heroMode === 'left' || hasUpcoming)
      ? `M${last.x.toFixed(1)},${last.y.toFixed(1)} H${xForDay(daysTotal).toFixed(1)}`
      : '';

  const prevCoords = prevSeries
    .filter((pt) => pt.day <= daysTotal)
    .map((pt) => ({ x: xForDay(pt.day), y: yForValue(pt.value) }));
  const prevPath = smoothCubicPath(prevCoords);
  const prevEndPoint = prevCoords.length >= 2 ? prevCoords[prevCoords.length - 1]! : null;

  // x labels: 1, 8, 15, 22, last day of month.
  const tickDays = [1, 8, 15, 22, daysTotal].filter(
    (day, index, list) => day <= daysTotal && list.indexOf(day) === index,
  );
  const xTicks = tickDays.map((day) => ({ day, x: xForDay(day) }));

  // Pick up to 5 largest spent days as 32px stickers, at most one in 34px, larger purchases first.
  const spentMarks = marks
    .filter((mark) => mark.kind === 'spent')
    .map((mark) => ({
      mark,
      x: xForDay(mark.day),
      y: yForValue(mark.paceValue),
    }))
    .sort((a, b) => b.mark.amount - a.mark.amount || a.mark.day - b.mark.day);

  const stickers: Array<{ x: number; y: number }> = [];
  const placed = new Map<number, PlacedPaceMark>();

  const tooClose = (x: number, y: number, minDist: number) =>
    stickers.some((other) => Math.hypot(x - other.x, y - other.y) < minDist);

  const bigDays = new Set<number>();
  for (const entry of spentMarks) {
    if (input.forecast && (entry.mark.day <= 2 || entry.mark.day >= (last?.day ?? 0) - 1)) continue;
    if (bigDays.size >= MAX_BIG_STICKERS) break;
    if (tooClose(entry.x, entry.y, MIN_STICKER_DISTANCE)) continue;
    bigDays.add(entry.mark.day);
    stickers.push({ x: entry.x, y: entry.y });
    placed.set(entry.mark.day, {
      day: entry.mark.day,
      x: entry.x,
      y: entry.y,
      role: 'sticker',
      targetSize: 32,
    });
  }

  // Upcoming charges on the flat dotted line: keep at 26px unless colliding within 34px.
  const upcomingMarks = marks
    .filter((mark) => mark.kind === 'upcoming')
    .map((mark) => ({
      mark,
      x: xForDay(mark.day),
      y: yForValue(mark.paceValue),
    }))
    .sort((a, b) => b.mark.amount - a.mark.amount || a.mark.day - b.mark.day);

  for (const entry of upcomingMarks) {
    const nearEnd =
      last !== null && Math.hypot(entry.x - last.x, entry.y - last.y) < ENDPOINT_CLEARANCE;
    if (nearEnd || tooClose(entry.x, entry.y, MIN_STICKER_DISTANCE)) {
      placed.set(entry.mark.day, {
        day: entry.mark.day,
        x: entry.x,
        y: entry.y,
        role: 'hidden',
        targetSize: 8,
      });
    } else {
      stickers.push({ x: entry.x, y: entry.y });
      placed.set(entry.mark.day, {
        day: entry.mark.day,
        x: entry.x,
        y: entry.y,
        role: 'sticker',
        targetSize: 26,
      });
    }
  }

  // Remaining spent days shrink to 8px dots; any dot lying under a sticker hides.
  for (const entry of spentMarks) {
    if (bigDays.has(entry.mark.day)) continue;
    const hidden = tooClose(entry.x, entry.y, DOT_HIDE_DISTANCE);
    placed.set(entry.mark.day, {
      day: entry.mark.day,
      x: entry.x,
      y: entry.y,
      role: hidden ? 'hidden' : 'dot',
      targetSize: 8,
    });
  }

  const end = input.forecast?.at(-1);
  return {
    projected: end ? { value: end.value, y: yForValue(end.value) } : undefined,
    plotLeft,
    plotRight,
    plotTop,
    plotBottom,
    zeroY,
    linePath,
    areaPath,
    dottedPath,
    prevPath,
    endPoint: last,
    prevEndPoint,
    startPoint: first,
    xTicks,
    marks: placed,
    xForDay,
    yForValue,
    dayForX,
  };
}
