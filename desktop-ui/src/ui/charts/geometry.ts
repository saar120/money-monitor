export interface StepPointInput {
  readonly at: number;
  readonly value: number;
}

export interface StepGeometry {
  readonly path: string;
  readonly points: ReadonlyArray<{ readonly x: number; readonly y: number }>;
}

const STEP_PAD_X = 8;
const STEP_PAD_TOP = 18;
const STEP_PAD_BOTTOM = 16;

/** Pure SVG step-path geometry: flat between records, nothing before first or after last. */
export function buildStepGeometry(
  records: readonly StepPointInput[],
  width: number,
  height: number,
  domain?: readonly [number, number],
): StepGeometry | null {
  if (records.length < 2 || width <= STEP_PAD_X * 2 || height <= STEP_PAD_TOP + STEP_PAD_BOTTOM) {
    return null;
  }

  const first = records[0]!;
  const last = records[records.length - 1]!;
  const startAt = domain ? Math.min(domain[0], first.at) : first.at;
  const endAt = domain ? Math.max(domain[1], last.at) : last.at;
  const timeSpan = endAt - startAt || 1;

  let minVal = Infinity;
  let maxVal = -Infinity;
  for (const r of records) {
    if (r.value < minVal) minVal = r.value;
    if (r.value > maxVal) maxVal = r.value;
  }
  const valSpan = maxVal - minVal;
  const plotW = width - STEP_PAD_X * 2;
  const plotH = height - STEP_PAD_TOP - STEP_PAD_BOTTOM;

  const points = records.map((r) => {
    const x = STEP_PAD_X + ((r.at - startAt) / timeSpan) * plotW;
    const y =
      valSpan === 0
        ? STEP_PAD_TOP + plotH / 2
        : STEP_PAD_TOP + (1 - (r.value - minVal) / valSpan) * plotH;
    return { x, y };
  });

  const parts: string[] = [`M${points[0]!.x.toFixed(1)},${points[0]!.y.toFixed(1)}`];
  for (let i = 1; i < points.length; i++) {
    const pt = points[i]!;
    parts.push(`H${pt.x.toFixed(1)}`, `V${pt.y.toFixed(1)}`);
  }

  return { path: parts.join(' '), points };
}

/** Builds an SVG path string for a sparkline, breaking cleanly on `null` gaps. */
export function buildSparklinePath(
  values: readonly (number | null)[],
  width: number,
  height: number,
  pad = 2,
): string | null {
  let min = Infinity;
  let max = -Infinity;
  let finiteCount = 0;

  for (const v of values) {
    if (v !== null && Number.isFinite(v)) {
      finiteCount++;
      if (v < min) min = v;
      if (v > max) max = v;
    }
  }
  if (finiteCount < 2 || values.length < 2) return null;

  const innerW = Math.max(1, width - pad * 2);
  const innerH = Math.max(1, height - pad * 2);
  const span = max - min;

  const segments: string[] = [];
  let penDown = false;

  for (let i = 0; i < values.length; i++) {
    const v = values[i];
    if (v === null || v === undefined || !Number.isFinite(v)) {
      penDown = false;
      continue;
    }
    const x = pad + (i / (values.length - 1)) * innerW;
    const y = span === 0 ? pad + innerH / 2 : pad + (1 - (v - min) / span) * innerH;
    segments.push(`${penDown ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`);
    penDown = true;
  }

  return segments.length > 0 ? segments.join(' ') : null;
}
