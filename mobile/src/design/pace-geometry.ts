export type PaceHeroMode = 'left' | 'spent';

export interface PaceSeriesPoint {
  readonly day: number;
  readonly value: number;
}

export interface PaceDayMarkInput {
  readonly day: number;
  readonly kind: 'spent' | 'upcoming';
  readonly amount: number;
  readonly paceValue: number;
}

export interface PhonePaceGeometryInput {
  readonly width: number;
  readonly height: number;
  readonly daysTotal: number;
  readonly heroMode: PaceHeroMode;
  readonly planned: number;
  readonly series: readonly PaceSeriesPoint[];
  readonly forecast?: readonly PaceSeriesPoint[];
  readonly prevSeries: readonly PaceSeriesPoint[];
  readonly marks: readonly PaceDayMarkInput[];
}

export interface PlacedPhonePaceMark {
  readonly day: number;
  readonly x: number;
  readonly y: number;
  /** On iPhone Pace view: `sticker` (34pt spent / 28pt upcoming) or `hidden` (no dots). */
  readonly role: 'sticker' | 'hidden';
  readonly targetSize: number;
}

export interface PhonePaceGeometry {
  readonly plotLeft: number;
  readonly plotRight: number;
  readonly plotTop: number;
  readonly plotBottom: number;
  readonly zeroY: number;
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
  readonly startPoint: {
    readonly x: number;
    readonly y: number;
    readonly value: number;
  } | null;
  readonly xTicks: readonly { readonly day: number; readonly x: number }[];
  readonly marks: ReadonlyMap<number, PlacedPhonePaceMark>;
  readonly xForDay: (day: number) => number;
  readonly yForValue: (value: number) => number;
  readonly dayForX: (x: number) => number;
}

/** Matches `phone2.html`: `line(24, 92, PW - 48, PH - 138, min = 36, s = 34)`. */
const PAD_X = 24;
const PAD_TOP = 92;
const PAD_BOTTOM = 46;
const MAX_BIG_STICKERS = 5;
const MIN_STICKER_DISTANCE = 46;
const ENDPOINT_CLEARANCE = 28;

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
 * Pure SVG/Skia path and mark placement for iPhone Home's Pace view.
 * Time always runs left-to-right (even in Hebrew), per `1-foundation.md`.
 * Up to 5 largest spent days stay as 34pt stickers (at most one per 36pt); remaining spent days
 * fade out (no dots on iPhone, per `6-iphone.md`); upcoming charges sit at 28pt on the dotted line.
 */
export function buildPhonePaceGeometry(input: PhonePaceGeometryInput): PhonePaceGeometry {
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
  if (heroMode === 'spent') {
    for (const pt of prevSeries) activeValues.push(pt.value);
  }

  for (const pt of input.forecast ?? []) activeValues.push(pt.value);
  const rawMax = Math.max(...activeValues);
  const rawMin = Math.min(...activeValues);

  const yMax = rawMax > 0 ? (heroMode === 'left' ? Math.max(planned, rawMax) : rawMax * 1.06) : 100;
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

  const hasUpcoming = marks.some((mark) => mark.kind === 'upcoming');
  const dottedPath = input.forecast
    ? input.forecast
        .map((pt, i) =>
          i === 0
            ? 'M' + xForDay(pt.day) + ',' + yForValue(pt.value)
            : ' H' + xForDay(pt.day) + ' V' + yForValue(pt.value),
        )
        .join('')
    : last && last.day < daysTotal && (heroMode === 'left' || hasUpcoming)
      ? `M${last.x.toFixed(1)},${last.y.toFixed(1)} L${xForDay(daysTotal).toFixed(1)},${last.y.toFixed(1)}`
      : '';

  const prevCoords = prevSeries
    .filter((pt) => pt.day <= daysTotal)
    .map((pt) => ({ x: xForDay(pt.day), y: yForValue(pt.value) }));
  const prevPath = smoothCubicPath(prevCoords);

  const tickDays = [1, 8, 15, 22, daysTotal].filter(
    (day, index, list) => day <= daysTotal && list.indexOf(day) === index,
  );
  const xTicks = tickDays.map((day) => ({ day, x: xForDay(day) }));

  const spentMarks = marks
    .filter((mark) => mark.kind === 'spent')
    .map((mark) => ({
      mark,
      x: xForDay(mark.day),
      y: yForValue(mark.paceValue),
    }))
    .sort((a, b) => b.mark.amount - a.mark.amount || a.mark.day - b.mark.day);

  const stickers: Array<{ x: number; y: number }> = [];
  const placed = new Map<number, PlacedPhonePaceMark>();

  const tooClose = (x: number, y: number, minDist: number) =>
    stickers.some((other) => Math.hypot(x - other.x, y - other.y) < minDist);

  const keptSpent = new Set<number>();
  for (const entry of spentMarks) {
    if (input.forecast && (entry.mark.day <= 2 || entry.mark.day === last?.day)) continue;
    if (keptSpent.size >= MAX_BIG_STICKERS) break;
    if (tooClose(entry.x, entry.y, MIN_STICKER_DISTANCE)) continue;
    keptSpent.add(entry.mark.day);
    stickers.push({ x: entry.x, y: entry.y });
    placed.set(entry.mark.day, {
      day: entry.mark.day,
      x: entry.x,
      y: entry.y,
      role: 'sticker',
      targetSize: 34,
    });
  }

  for (const entry of spentMarks) {
    if (keptSpent.has(entry.mark.day)) continue;
    placed.set(entry.mark.day, {
      day: entry.mark.day,
      x: entry.x,
      y: entry.y,
      role: 'hidden',
      targetSize: 12,
    });
  }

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
        targetSize: 12,
      });
    } else {
      stickers.push({ x: entry.x, y: entry.y });
      placed.set(entry.mark.day, {
        day: entry.mark.day,
        x: entry.x,
        y: entry.y,
        role: 'sticker',
        targetSize: 28,
      });
    }
  }

  return {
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
    startPoint: first,
    xTicks,
    marks: placed,
    xForDay,
    yForValue,
    dayForX,
  };
}
