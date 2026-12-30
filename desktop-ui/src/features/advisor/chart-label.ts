import { month } from '@/lib/search-params';

export function chartLabel(
  label: string,
  categories: ReadonlyMap<string, string>,
  formatMonth: (value: string) => string,
) {
  const date = month.parse(label);
  return date ? formatMonth(date) : (categories.get(label) ?? label);
}
