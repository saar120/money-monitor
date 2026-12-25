import { useMutation } from '@tanstack/react-query';
import { X } from 'lucide-react';
import { categorizeWithAi, editTransaction, type Transaction } from '@/api/transactions';
import { useCategoryOptions } from '@/domain/categories';
import { uncategorized } from '@/lib/category';
import { useText } from '@/i18n/text';
import { Button } from '@/ui/Button';
import { IconButton } from '@/ui/IconButton';
import { Select } from '@/ui/Select';
import { toasts } from '@/ui/toast';
import { activityTexts } from './texts';

interface SelectionBarProps {
  selected: Transaction[];
  contextToken: string;
  onSelect: (selection: ReadonlySet<number>) => void;
}

/** The most the server takes at once. */
const batchSize = 200;

export function SelectionBar({ selected, contextToken, onSelect }: SelectionBarProps) {
  const text = useText(activityTexts);
  const categories = useCategoryOptions();
  const categorize = useMutation(categorizeWithAi);

  async function categorizeAll() {
    const waiting = selected.map(({ id }) => id);
    let done = 0;
    try {
      while (waiting.length > 0) {
        const ids = waiting.slice(0, batchSize);
        done += (await categorize.mutateAsync({ ids, contextToken })).categorized;
        // Whatever fails later stays selected, ready for another try.
        waiting.splice(0, ids.length);
        onSelect(new Set(waiting));
      }
      toasts.add({ title: text.categorized(done) });
    } catch {
      toasts.add({
        title: text.categorizeFailed,
        ...(done > 0 && { description: text.categorized(done) }),
        priority: 'high',
      });
    }
  }

  return (
    <>
      <strong className="grow">{text.selected(selected.length)}</strong>
      <Button disabled={categorize.isPending} onClick={() => void categorizeAll()}>
        {categorize.isPending ? text.categorizing : text.categorizeWithAi}
      </Button>
      <Select
        label={text.setCategory}
        placeholder={text.setCategory}
        value={null}
        disabled={categorize.isPending}
        options={categories}
        onChange={(category) => {
          for (const transaction of selected)
            editTransaction(transaction, {
              category: category === uncategorized ? null : category,
            });
          onSelect(new Set());
        }}
        className="w-40"
      />
      <IconButton
        label={text.clearSelection}
        disabled={categorize.isPending}
        onClick={() => onSelect(new Set())}
      >
        <X size={16} />
      </IconButton>
    </>
  );
}
