import { useNavigate } from '@tanstack/react-router';
import { usePinEntry } from '@/domain/pins-entry';
import { useText } from '@/i18n/text';
import { uncategorized } from '@/lib/category';
import type { Month } from '@/lib/month';
import type { ContextMenuEntry } from '@/platform/context-menu';
import { categoryActivity } from '../activity-link';
import { exploreTexts } from './texts';

/** The right-click entries of a category, on its tile and on its row. */
export function useCategoryMenu(month: Month, owner: string | undefined) {
  const text = useText(exploreTexts);
  const navigate = useNavigate();
  const pinEntry = usePinEntry();
  return (id: string, label: string): ContextMenuEntry[] => {
    const entries: ContextMenuEntry[] = [
      {
        label: text.open,
        run: () =>
          void navigate({
            to: '/explore/category/$name',
            params: { name: id },
            search: { month, owner },
          }),
      },
      {
        label: text.showTransactions,
        run: () =>
          void navigate({ to: '/transactions', search: categoryActivity(id, month, owner) }),
      },
    ];
    // "Uncategorized" is not a category of its own: nothing to pin or edit.
    if (id === uncategorized) return entries;
    entries.push(
      pinEntry({ kind: 'category', id, label }),
      'separator',
      // The address of Categories cannot name one category.
      { label: text.editCategory, run: () => void navigate({ to: '/categories' }) },
    );
    return entries;
  };
}
