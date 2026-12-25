import type { UiName } from '../drivers/index.ts';

export type Unit = 'kB' | 'ms';

export interface Budget {
  readonly limit: number;
  readonly unit: Unit;
  readonly reason: string;
}

/**
 * Speed ceilings for both UIs. Never raise a budget to hide a regression;
 * investigate the cause and report it.
 */
export const BUDGETS = {
  // Initial JS parse/compile on a modest laptop must stay small enough to leave room for data and render.
  firstJsKb: { limit: 170, unit: 'kB', reason: 'Keep initial JS parse fast on modest hardware' },
  // Controls, marks and the page frame: loaded once, before the first page can be used.
  sharedJsKb: { limit: 90, unit: 'kB', reason: 'Keep the parts all pages wait for light' },
  // What one page adds to that, without charts, so its first visit stays snappy.
  largestPageKb: { limit: 40, unit: 'kB', reason: 'Keep every page light on its own' },
  // A small stylesheet keeps render-blocking CSS and style recalculation negligible.
  cssKb: { limit: 20, unit: 'kB', reason: 'Keep render-blocking CSS and style work small' },
  // Opening the app on a developer laptop should feel immediate before attention drifts.
  coldStartMs: { limit: 500, unit: 'ms', reason: 'First usable Activity view feels immediate' },
  // Same cold start on a 4x slower CPU representing a modest Windows laptop.
  coldStartSlowMs: {
    limit: 1500,
    unit: 'ms',
    reason: 'Cold start stays responsive on 4x slower CPU',
  },
  // 100 ms is the classic threshold where clicking between views feels instantaneous.
  pageChangeMs: { limit: 100, unit: 'ms', reason: 'Route switches feel instantaneous on click' },
  // Keeps navigation crisp under 4x CPU throttling without a visible stall.
  pageChangeSlowMs: {
    limit: 250,
    unit: 'ms',
    reason: 'Route switches stay snappy on 4x slower CPU',
  },
  // 50 ms RAIL response ceiling keeps clicks and typing feeling clicky.
  inputMs: {
    limit: 50,
    unit: 'ms',
    reason: 'Direct interactions stay inside the 50 ms response window',
  },
  // 200 ms Core Web Vitals "good" INP ceiling on a 4x slower laptop.
  inputSlowMs: {
    limit: 200,
    unit: 'ms',
    reason: 'Interactions stay within the 200 ms INP ceiling at 4x CPU',
  },
  // Full Electron + SQLite + Fastify + first-window boot should feel like a native desktop app.
  desktopStartMs: {
    limit: 2000,
    unit: 'ms',
    reason: 'Cold desktop app launch reaches usable UI within 2 s',
  },
} as const satisfies Record<string, Budget>;

export type BudgetKey = keyof typeof BUDGETS;

export interface MeasureResult {
  id: string;
  label: string;
  unit: Unit;
  /** Checked against `budget`: exact size for bundle measures, median for timed measures. */
  result: number;
  /** Maximum observed sample for timed measures; omitted for deterministic bundle measures. */
  worst?: number;
  samples?: number[];
  budget: number;
  ok: boolean;
  detail?: string;
}

export interface PerfReport {
  ui: UiName;
  recordedAt: string;
  loadAvg: [number, number, number];
  passed: boolean;
  measures: MeasureResult[];
}

export function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

export function median(values: readonly number[]): number {
  if (values.length === 0) throw new Error('Cannot compute median of empty sample set');
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

export function worst(values: readonly number[]): number {
  if (values.length === 0) throw new Error('Cannot compute worst of empty sample set');
  return Math.max(...values);
}

export function checkTimed(
  id: string,
  label: string,
  samples: readonly number[],
  budgetKey: BudgetKey,
  detail?: string,
): MeasureResult {
  const budget = BUDGETS[budgetKey];
  const rounded = samples.map(round1);
  const med = round1(median(rounded));
  const max = round1(worst(rounded));
  return {
    id,
    label,
    unit: budget.unit,
    result: med,
    worst: max,
    samples: rounded,
    budget: budget.limit,
    ok: med <= budget.limit,
    ...(detail ? { detail } : {}),
  };
}

export function checkFixed(
  id: string,
  label: string,
  value: number,
  budgetKey: BudgetKey,
  detail?: string,
): MeasureResult {
  const budget = BUDGETS[budgetKey];
  const result = round1(value);
  return {
    id,
    label,
    unit: budget.unit,
    result,
    budget: budget.limit,
    ok: result <= budget.limit,
    ...(detail ? { detail } : {}),
  };
}
