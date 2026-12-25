import { brandMark } from '@shared/brand-marks';
import { categoryPalette } from '@shared/design/tokens';
import { merchantName } from '@/lib/merchant';
import { uncategorized } from '@/lib/category';

/** The same name always gives the same number, on every computer. */
function stableNumber(name: string): number {
  let hash = 7;
  for (const ch of name) hash = (hash * 31 + (ch.codePointAt(0) ?? 0)) >>> 0;
  return hash;
}

/** A category's stored colour, or a steady one of the palette while it has none. */
export function categoryColor(name: string, stored?: string | null): string {
  if (stored) return stored;
  if (name === uncategorized) return '#8a9099';
  return categoryPalette[stableNumber(name) % categoryPalette.length] ?? categoryPalette[0];
}

/** The hue behind the first letter of a merchant without a logo or a category. */
export function merchantHue(name: string): number {
  return stableNumber(name.toLocaleLowerCase()) % 360;
}

/** A merchant's colour for the light of its page. Black and white brands give no light. */
export function merchantColor(description: string, category?: string | null): string {
  const name = merchantName(description);
  const brand = brandMark(name)?.color;
  if (brand && !isNeutral(brand)) return brand;
  return category ?? `oklch(0.68 0.14 ${merchantHue(name)})`;
}

function isNeutral(hex: string): boolean {
  const parts = [1, 3, 5].map((start) => parseInt(hex.slice(start, start + 2), 16));
  return Math.max(...parts) - Math.min(...parts) < 18;
}
