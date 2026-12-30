import type { Rectangle } from 'electron';
import { describe, expect, it } from 'vitest';
import { restoreWindow } from './window-state.js';

const laptop: Rectangle = { x: 0, y: 25, width: 1440, height: 875 };
const external: Rectangle = { x: 1440, y: 0, width: 2560, height: 1415 };
const saved = (bounds: Rectangle, maximized = false) => ({ bounds, maximized });

describe('restoreWindow', () => {
  it('returns saved bounds and the maximised state unchanged, also on a second display', () => {
    const bounds = { x: 1700, y: 100, width: 1500, height: 1000 };
    expect(restoreWindow(saved(bounds, true), [laptop, external])).toEqual({
      bounds,
      maximized: true,
    });
  });

  it('centres on the primary display when the saved one is gone, and fits its size', () => {
    const bounds = { x: 1700, y: 100, width: 2000, height: 1300 };
    expect(restoreWindow(saved(bounds), [laptop]).bounds).toEqual({ width: 1440, height: 875 });
  });

  it.each([
    ['its title bar is above the screen', { x: 100, y: -400, width: 1000, height: 700 }],
    ['only a sliver is visible', { x: 1400, y: 100, width: 1000, height: 700 }],
    ['its title bar is below the screen', { x: 100, y: 890, width: 1000, height: 700 }],
  ])('drops the position when %s', (_reason, bounds) => {
    expect(restoreWindow(saved(bounds), [laptop]).bounds).toEqual({ width: 1000, height: 700 });
  });

  it('keeps a window that hangs partly off the side', () => {
    const bounds = { x: -300, y: 100, width: 1000, height: 700 };
    expect(restoreWindow(saved(bounds), [laptop]).bounds).toEqual(bounds);
  });

  it.each([null, {}, { bounds: { x: 'a' } }, saved({ x: 0, y: NaN, width: 1, height: 1 })])(
    'opens at the default size for damaged state %j',
    (state) => {
      expect(restoreWindow(state, [laptop])).toEqual({
        bounds: { width: 1200, height: 800 },
        maximized: false,
      });
    },
  );

  it('fits the default size to a small Windows laptop', () => {
    const small = { x: 0, y: 0, width: 1366, height: 728 };
    expect(restoreWindow(null, [small]).bounds).toEqual({ width: 1200, height: 728 });
  });
});
