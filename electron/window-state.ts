import type { BrowserWindow, Rectangle } from 'electron';
import { readFileSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import { z } from 'zod';

const DEFAULT_SIZE = { width: 1200, height: 800 };
export const MIN_SIZE = { width: 800, height: 520 };

/** The part of the top edge that must stay on a screen for the window to be draggable. */
const GRAB_AREA = { width: 120, height: 32 };
const SAVE_DELAY_MS = 500;

const windowState = z.object({
  bounds: z.object({ x: z.int(), y: z.int(), width: z.int(), height: z.int() }),
  maximized: z.boolean(),
});

export interface RestoredWindow {
  /** Without `x` and `y`, Electron centres the window on the primary display. */
  bounds: { x?: number; y?: number; width: number; height: number };
  maximized: boolean;
}

function overlap(startA: number, lengthA: number, startB: number, lengthB: number): number {
  return Math.min(startA + lengthA, startB + lengthB) - Math.max(startA, startB);
}

function isReachable(bounds: Rectangle, area: Rectangle): boolean {
  return (
    overlap(bounds.x, bounds.width, area.x, area.width) >= GRAB_AREA.width &&
    overlap(bounds.y, GRAB_AREA.height, area.y, area.height) >= GRAB_AREA.height
  );
}

function fitSize(size: { width: number; height: number }, area: Rectangle) {
  return {
    width: Math.max(MIN_SIZE.width, Math.min(size.width, area.width)),
    height: Math.max(MIN_SIZE.height, Math.min(size.height, area.height)),
  };
}

/** Checks saved state against the connected displays. `workAreas` starts with the primary one. */
export function restoreWindow(saved: unknown, workAreas: [Rectangle, ...Rectangle[]]) {
  const parsed = windowState.safeParse(saved);
  if (!parsed.success) {
    return {
      bounds: fitSize(DEFAULT_SIZE, workAreas[0]),
      maximized: false,
    } satisfies RestoredWindow;
  }
  const { bounds, maximized } = parsed.data;
  const area = workAreas.find((candidate) => isReachable(bounds, candidate));
  return {
    bounds: area
      ? { x: bounds.x, y: bounds.y, ...fitSize(bounds, area) }
      : fitSize(bounds, workAreas[0]),
    maximized,
  } satisfies RestoredWindow;
}

/** A missing or damaged file means default bounds. */
export function readWindowState(file: string): unknown {
  try {
    return JSON.parse(readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
}

/** Saves after the window settles and when it closes. The returned promise covers pending writes. */
export function trackWindowState(window: BrowserWindow, file: string): () => Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let saved = '';
  let writes: Promise<void> = Promise.resolve();

  const save = () => {
    clearTimeout(timer);
    const next = JSON.stringify({
      bounds: window.getNormalBounds(),
      maximized: window.isMaximized() && !window.isFullScreen(),
    });
    if (next === saved) return;
    saved = next;
    writes = writes
      .then(() => writeFile(file, next, { mode: 0o600 }))
      .catch((error) => console.warn('[Electron] Could not save the window position:', error));
  };
  const saveSoon = () => {
    clearTimeout(timer);
    timer = setTimeout(save, SAVE_DELAY_MS);
  };

  window.on('resize', saveSoon);
  window.on('move', saveSoon);
  window.on('close', save);
  window.on('closed', () => clearTimeout(timer));
  return () => writes;
}
