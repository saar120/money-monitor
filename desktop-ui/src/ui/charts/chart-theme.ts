import { useSyncExternalStore } from 'react';
import { colors, tones, type ColorName, type ToneStep } from '@shared/design/tokens';
import { solid, tone } from '@shared/design/tone';

/** The design tokens for ECharts, which draws on a canvas and cannot read CSS variables. */
export type ChartTheme = Record<ColorName, string> & {
  readonly dark: boolean;
  readonly tileTo: ToneStep;
  readonly fontText: string;
  readonly fontFigure: string;
  readonly shadowPopup: string;
};

function readChartTheme(): ChartTheme {
  const root = document.documentElement;
  const mode = root.dataset.theme === 'dark' ? 'dark' : 'light';
  const style = getComputedStyle(root);
  return {
    ...colors[mode],
    dark: mode === 'dark',
    tileTo: tones[mode].tileTo,
    fontText: style.getPropertyValue('--font-text') || 'system-ui, sans-serif',
    fontFigure: style.getPropertyValue('--font-figure') || 'system-ui, sans-serif',
    shadowPopup: style.getPropertyValue('--depth-popup'),
  };
}

let current: { key: string; theme: ChartTheme } | null = null;

/** The same object until the theme changes, as `useSyncExternalStore` needs. */
function getChartTheme(): ChartTheme {
  const { theme, platform } = document.documentElement.dataset;
  const key = `${theme} ${platform}`;
  if (current?.key !== key) current = { key, theme: readChartTheme() };
  return current.theme;
}

function watchTheme(onChange: () => void): () => void {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributeFilter: ['data-theme', 'data-platform'] });
  return () => observer.disconnect();
}

export function useChartTheme(): ChartTheme {
  return useSyncExternalStore(watchTheme, getChartTheme);
}

const REDUCED_MOTION = '(prefers-reduced-motion: reduce)';

function watchReducedMotion(onChange: () => void): () => void {
  const media = matchMedia(REDUCED_MOTION);
  media.addEventListener('change', onChange);
  return () => media.removeEventListener('change', onChange);
}

export function useReducedMotion(): boolean {
  return useSyncExternalStore(watchReducedMotion, () => matchMedia(REDUCED_MOTION).matches);
}

const HEX = /^#[0-9a-f]{6}$/i;

/** The colour of a category or merchant in a chart. A colour that is not `#rrggbb` stays as it is. */
export function categorySolid(color: string): string {
  return HEX.test(color) ? solid(color) : color;
}

/** The quiet version of it, for columns that are not chosen. */
export function categoryTile(color: string, theme: ChartTheme): string {
  return HEX.test(color) ? tone(color, theme.tileTo) : color;
}

/** `#rrggbb` with an alpha, in the notation that ECharts can read. */
export function withAlpha(color: string, alpha: number): string {
  if (!HEX.test(color)) return color;
  const [r, g, b] = [1, 3, 5].map((at) => parseInt(color.slice(at, at + 2), 16));
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}
