import { merchantInitial } from '@shared/brand-marks';
import { Tag } from 'lucide-react';
import { createElement } from 'react';
import { Mark, type MarkProps } from '@/ui/Mark';
import { categoryPictogram } from './category-icons';
import { categoryColor } from './colors';

export interface CategoryMarkProps extends Omit<
  MarkProps,
  'color' | 'glyph' | 'brandPath' | 'icon' | 'letter' | 'hue'
> {
  /** Category slug (e.g. 'groceries'). */
  category: string;
  /** Its name, for the pictogram or the first letter when the slug says nothing. */
  label?: string;
  /** Its stored colour. */
  color?: string | null;
}

export function CategoryMark({ category, label, color, ...props }: CategoryMarkProps) {
  const icon = categoryPictogram(category, label);
  const look = icon ? { icon } : { letter: merchantInitial(label ?? category) };
  return <Mark color={categoryColor(category, color)} {...look} {...props} />;
}

/** The pictogram alone, for a tile that already has the category's colour. */
export function CategoryGlyph({ category, label }: Pick<CategoryMarkProps, 'category' | 'label'>) {
  return createElement(categoryPictogram(category, label) ?? Tag, {
    size: 16,
    strokeWidth: 1.85,
    'aria-hidden': true,
  });
}
