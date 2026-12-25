import { useSuspenseQuery } from '@tanstack/react-query';
import { categoryQueries } from '@/api/categories';
import { defineText, useText } from '@/i18n/text';
import { uncategorized } from '@/lib/category';
import type { Option } from '@/ui/Select';

const texts = defineText({
  en: { uncategorized: 'Uncategorized' },
  he: { uncategorized: 'ללא קטגוריה' },
});

export function useCategoryOptions(): Option<string>[] {
  const text = useText(texts);
  const { data: categories } = useSuspenseQuery(categoryQueries.all());
  return [
    { value: uncategorized, label: text.uncategorized },
    ...categories
      .filter(({ name }) => name !== uncategorized)
      .map(({ name, label }) => ({ value: name, label })),
  ];
}
