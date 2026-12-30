import { categoryPalette } from '@shared/design/tokens';
import type { Category } from '@/api/categories';
import { categoryColor } from '@/domain/colors';
import { ownerKey } from '@/lib/owner';
export function fields(category?: Category) {
  return {
    label: category?.label ?? '',
    name: category?.name ?? '',
    rules: category?.rules ?? '',
    color: category ? categoryColor(category.name, category.color) : categoryPalette[0],
    owner: category
      ? ownerKey(category.defaultOwnerType, category.defaultOwnerMemberId)
      : 'unassigned',
    ignored: category?.ignoredFromStats ?? false,
  };
}
export type Fields = ReturnType<typeof fields>;
export function draft(category?: Category) {
  return { category, value: fields(category) };
}
export type Draft = ReturnType<typeof draft>;
export function identifier(name: string) {
  return name.trim().toLowerCase().replace(/\s+/g, '-');
}
export function validColor(color: string) {
  return /^#[0-9a-f]{6}$/i.test(color);
}
