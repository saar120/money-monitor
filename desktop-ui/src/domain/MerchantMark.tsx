import { brandMark, merchantInitial } from '@shared/brand-marks';
import { merchantName } from '@/lib/merchant';
import { Mark, type MarkProps } from '@/ui/Mark';
import { uncategorized } from '@/lib/category';
import { categoryPictogram } from './category-icons';
import { CategoryMark } from './CategoryMark';
import { merchantHue } from './colors';

export interface MerchantMarkProps extends Omit<
  MarkProps,
  'color' | 'glyph' | 'brandPath' | 'icon' | 'letter' | 'hue'
> {
  description: string;
  /** Slug of its category when known: the picture of a merchant without a bundled logo. */
  category?: string | null;
  categoryColor?: string | null;
}

/**
 * Bundled brand logo, else category pictogram on the category colour, else first letter on a
 * stable pastel. Never fetched: that would reveal where the person shops.
 */
export function MerchantMark({
  description,
  category,
  categoryColor,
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

  if (category && category !== uncategorized && categoryPictogram(category)) {
    return <CategoryMark size={size} category={category} color={categoryColor} {...props} />;
  }

  return <Mark size={size} letter={merchantInitial(name)} hue={merchantHue(name)} {...props} />;
}
