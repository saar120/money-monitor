import { useMemo } from 'react';
import { useMoneyData } from '@/MoneyData';
import { categoryColorFor } from '@/design/home-model';
import { NEUTRAL_MARK_BG } from '@/design/tokens';

export function useCategoryColor() {
  const { home } = useMoneyData();
  return useMemo(() => {
    const colors = new Map(home?.categories.map((c) => [c.name.toLowerCase(), c.color]));
    return (category: string) => categoryColorFor(category, colors) ?? NEUTRAL_MARK_BG;
  }, [home?.categories]);
}
