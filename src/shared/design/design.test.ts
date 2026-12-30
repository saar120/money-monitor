import { describe, expect, it } from 'vitest';
import { colors, phoneColors, tones, type ColorName, type Theme } from './tokens.js';
import { tone } from './tone.js';

type Rgb = [number, number, number];
const themes: Theme[] = ['light', 'dark'];

function rgb(color: string): Rgb {
  return [1, 3, 5].map((at) => parseInt(color.slice(at, at + 2), 16)) as Rgb;
}

/** Lays `rgba(…)` over a solid colour. */
function over(layer: string, below: Rgb): Rgb {
  const [r, g, b, alpha] = layer.match(/[\d.]+/g)!.map(Number) as [number, number, number, number];
  return [r, g, b].map((value, i) => value * alpha + below[i]! * (1 - alpha)) as Rgb;
}

function contrast(a: Rgb, b: Rgb): number {
  const [low, high] = [a, b]
    .map((color) => {
      const [r, g, blue] = color.map((value) => {
        const part = value / 255;
        return part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4;
      }) as Rgb;
      return 0.2126 * r + 0.7152 * g + 0.0722 * blue;
    })
    .sort((x, y) => x - y) as [number, number];
  return (high + 0.05) / (low + 0.05);
}

/** Colours people picked, the extremes included. */
const stored = [
  '#22c55e',
  '#f59e0b',
  '#ffff00',
  '#00ffff',
  '#e879f9',
  '#0000ff',
  '#ff0000',
  '#94a3b8',
  '#000000',
  '#ffffff',
];

describe('text contrast (WCAG AA)', () => {
  const text: ColorName[] = ['ink', 'muted', 'faint', 'positive', 'warning', 'critical'];

  it.each(themes)('holds on every %s surface', (theme) => {
    for (const palette of [colors[theme], phoneColors[theme]]) {
      const solid = [palette.canvas, palette.raised].map(rgb);
      const surfaces = [...solid, ...solid.map((color) => over(palette.selected, color))];
      for (const name of text)
        for (const surface of surfaces)
          expect(contrast(rgb(palette[name]), surface), `${name} on ${surface}`).toBeGreaterThan(
            4.5,
          );
      // The sidebar carries only plain text.
      const frame = rgb(palette.frame);
      for (const name of ['ink', 'muted', 'faint'] as const)
        expect(contrast(rgb(palette[name]), frame), `${name} on frame`).toBeGreaterThan(4.5);
    }
  });

  // The header carries ink only. Muted text starts under it, where less than half the light is left.
  it.each(themes)('holds over the %s page light of any colour', (theme) => {
    const canvas = rgb(colors[theme].canvas);
    for (const color of stored)
      for (const place of ['auraStart', 'auraEnd'] as const) {
        const light = rgb(tone(color, tones[theme][place]));
        const half = light.map((value, i) => (value + canvas[i]!) / 2) as Rgb;
        const name = `${place} of ${color}`;
        expect(contrast(rgb(colors[theme].ink), light), name).toBeGreaterThan(4.5);
        expect(contrast(rgb(colors[theme].muted), half), name).toBeGreaterThan(4.5);
      }
  });

  it.each(themes)('holds on a %s tile of any colour', (theme) => {
    for (const color of stored)
      for (const place of ['tileFrom', 'tileTo'] as const)
        expect(
          contrast(rgb(tone(color, tones[theme].tileInk)), rgb(tone(color, tones[theme][place]))),
          `${place} of ${color}`,
        ).toBeGreaterThan(4.5);
  });
});
