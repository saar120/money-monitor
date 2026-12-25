import type { ToneStep } from './tokens.js';

/**
 * The colour a category or merchant takes in a place, as `#rrggbb`: `tone(color, tones.dark.tileTo)`.
 * The stored colour only gives the hue, so text on the result is readable whatever was stored.
 * The desktop does the same in CSS with `oklch(from …)`; React Native cannot.
 */
export function tone(color: string, [lightness, strongest]: ToneStep): string {
  const { chroma, hue } = toOklch(color);
  return toHex(lightness, Math.min(chroma, strongest), hue);
}

/**
 * The colour itself as an object on the page: a mark, a bar, a line in a chart. Very dark and very
 * pale colours move into the range that shows on both themes; `.mark` in CSS uses the same range.
 */
export function solid(color: string): string {
  const { lightness, chroma, hue } = toOklch(color);
  return toHex(Math.min(Math.max(lightness, 0.58), 0.8), chroma, hue);
}

function toOklch(color: string) {
  const [r, g, b] = [1, 3, 5].map((at) => {
    const value = parseInt(color.slice(at, at + 2), 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const x = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const y = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  const lightness = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
  return { lightness, chroma: Math.hypot(x, y), hue: Math.atan2(y, x) };
}

function toLinearRgb(lightness: number, chroma: number, hue: number): number[] {
  const x = chroma * Math.cos(hue);
  const y = chroma * Math.sin(hue);
  const l = (lightness + 0.3963377774 * x + 0.2158037573 * y) ** 3;
  const m = (lightness - 0.1055613458 * x - 0.0638541728 * y) ** 3;
  const s = (lightness - 0.0894841775 * x - 1.291485548 * y) ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
}

function toHex(lightness: number, chroma: number, hue: number): string {
  // Some hues have no such strong colour on a screen: weaken it until it fits.
  let strength = chroma;
  const fits = () =>
    toLinearRgb(lightness, strength, hue).every((value) => value > -0.001 && value < 1.001);
  while (strength > 0.001 && !fits()) strength -= 0.002;
  return `#${toLinearRgb(lightness, Math.max(strength, 0), hue)
    .map((value) => {
      const clamped = Math.min(Math.max(value, 0), 1);
      const encoded = clamped <= 0.0031308 ? clamped * 12.92 : 1.055 * clamped ** (1 / 2.4) - 0.055;
      return Math.round(encoded * 255)
        .toString(16)
        .padStart(2, '0');
    })
    .join('')}`;
}
