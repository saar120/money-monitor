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

/** A steady colour of the palette for a name that has none of its own. */
export function stableColor(name: string): string {
  return categoryPalette[stableNumber(name) % categoryPalette.length] ?? categoryPalette[0];
}

/** What belongs to no category. */
export const neutralColor = '#8a9099';

/** A category's stored colour, or a steady one of the palette while it has none. */
export function categoryColor(name: string, stored?: string | null): string {
  if (stored) return stored;
  if (name === uncategorized) return neutralColor;
  return stableColor(name);
}

/** A merchant's colour for the light of its page. Black and white brands give no light. */
export function merchantColor(description: string, category?: string | null): string {
  const brand = brandMark(merchantName(description))?.color;
  if (brand && !isNeutral(brand)) return brand;
  return category ?? neutralColor;
}

function isNeutral(hex: string): boolean {
  const parts = [1, 3, 5].map((start) => parseInt(hex.slice(start, start + 2), 16));
  return Math.max(...parts) - Math.min(...parts) < 18;
}
