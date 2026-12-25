import { brandMark, merchantInitial } from '@shared/brand-marks';
import { categoryIcon as resolveCategoryIcon, type CategoryIcon } from '@shared/category-icons';
import { merchantName } from '@/lib/merchant';
import { Mark, type MarkProps } from '@/ui/Mark';
import { uncategorized } from './categories';
import { CategoryMark } from './CategoryMark';

function stableHue(name: string): number {
  let hash = 7;
  for (const ch of name) {
    hash = (hash * 31 + (ch.codePointAt(0) ?? 0)) >>> 0;
  }
  return hash % 360;
}

export interface MerchantMarkProps extends Omit<
  MarkProps,
  'color' | 'glyph' | 'brandPath' | 'icon' | 'letter' | 'hue'
> {
  description: string;
  /** Category name/slug when known; used for the pictogram fallback. */
  category?: string | null;
  /** Category display colour when known. */
  categoryColor?: string | null;
  /** Explicit category icon id when already known. */
  categoryIcon?: CategoryIcon;
}

/**
 * Bundled brand logo, else category pictogram on the category colour, else first letter on a
 * stable pastel. Never fetched: that would reveal where the person shops.
 */
export function MerchantMark({
  description,
  category,
  categoryColor,
  categoryIcon,
  size = 28,
  ...props
}: MerchantMarkProps) {
  const name = merchantName(description);
  const brand = brandMark(name);
  if (brand) {
    return (
      <Mark size={size} color={brand.color} glyph={brand.glyph} brandPath={brand.path} {...props} />
    );
  }

  const hasCategory = Boolean(category && category !== uncategorized);
  const resolvedIcon =
    categoryIcon ?? (hasCategory && category ? resolveCategoryIcon(category) : undefined);

  if (resolvedIcon && (categoryColor || hasCategory)) {
    return (
      <CategoryMark
        size={size}
        category={category ?? resolvedIcon}
        color={categoryColor ?? undefined}
        icon={resolvedIcon}
        {...props}
      />
    );
  }

  return (
    <Mark
      size={size}
      letter={merchantInitial(name)}
      hue={stableHue(name.toLocaleLowerCase())}
      {...props}
    />
  );
}
