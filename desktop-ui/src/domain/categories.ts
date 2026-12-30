import { useSuspenseQuery } from '@tanstack/react-query';
import { categoryQueries } from '@/api/categories';
import { useLanguage } from '@/i18n/language';
import { defineText, useText } from '@/i18n/text';
import { uncategorized } from '@/lib/category';
import type { Option } from '@/ui/Select';

const hebrewDemoCategories: Record<string, string> = {
  Dining: 'מסעדות',
  Groceries: 'מצרכים',
  Housing: 'דיור',
  Transport: 'תחבורה',
  Travel: 'נסיעות',
  Shopping: 'קניות',
  Health: 'בריאות',
  Subscriptions: 'מנויים',
  Utilities: 'חשבונות',
  Entertainment: 'בידור',
  Education: 'חינוך',
  Personal: 'אישי',
  Gifts: 'מתנות',
  Insurance: 'ביטוח',
  Taxes: 'מסים',
  Pets: 'חיות מחמד',
  Fees: 'עמלות',
  Transfer: 'העברות',
  Income: 'הכנסות',
  Other: 'אחר',
  Clothing: 'לבוש',
};

const texts = defineText({
  en: { uncategorized: 'Uncategorized' },
  he: { uncategorized: 'ללא קטגוריה' },
});

export function useCategoryOptions(): Option<string>[] {
  const hebrew = useLanguage() === 'he';
  const text = useText(texts);
  const { data: categories } = useSuspenseQuery(categoryQueries.all());
  return [
    { value: uncategorized, label: text.uncategorized },
    ...categories
      .filter(({ name }) => name !== uncategorized)
      .map(({ name, label }) => ({
        value: name,
        label:
          hebrew && Object.hasOwn(hebrewDemoCategories, label)
            ? (hebrewDemoCategories[label] ?? label)
            : label,
      })),
  ];
}
