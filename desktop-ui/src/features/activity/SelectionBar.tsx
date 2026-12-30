import { useMutation } from '@tanstack/react-query';
import { Sparkles } from 'lucide-react';
import { ApiError } from '@/api/errors';
import { categorizeWithAi, editTransaction, type Transaction } from '@/api/transactions';
import { useCategoryOptions } from '@/domain/categories';
import { useFormat } from '@/i18n/format';
import { useText } from '@/i18n/text';
import { uncategorized } from '@/lib/category';
import { InkBar, InkBarButton } from '@/ui/InkBar';
import { Select } from '@/ui/Select';
import { toasts } from '@/ui/toast';
import { sumSelectedByCurrency } from './model';
import { activityTexts } from './texts';

interface SelectionBarProps {
  selected: Transaction[];
  totalLoaded: number;
  contextToken: string;
  onSelect: (selection: ReadonlySet<number>) => void;
  onSelectAll: () => void;
}

/** The most the server takes at once. */
const batchSize = 200;

/** Floating ink pill at the bottom centre of the ledger while one or more rows are selected. */
export function SelectionBar({
  selected,
  totalLoaded,
  contextToken,
  onSelect,
  onSelectAll,
}: SelectionBarProps) {
  const text = useText(activityTexts);
  const format = useFormat();
  const categories = useCategoryOptions();
  const categorize = useMutation(categorizeWithAi);

  const open = selected.length > 0;
  const sums = sumSelectedByCurrency(selected);
  const allSelected = selected.length === totalLoaded && totalLoaded > 0;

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
    } catch (error) {
      const reasons = [
        done > 0 ? text.categorized(done) : '',
        error instanceof ApiError ? error.message : '',
      ].filter(Boolean);
      toasts.add({
        title: text.categorizeFailed,
        ...(reasons.length > 0 && { description: reasons.join('. ') }),
        priority: 'high',
      });
    }
  }

  return (
    <InkBar
      open={open}
      placement="sticky"
      closeLabel={text.clearSelection}
      onClose={categorize.isPending ? undefined : () => onSelect(new Set())}
      className="mt-4"
      label={
        <span className="inline-flex items-center gap-2.5">
          <span>{text.selected(selected.length)}</span>
          {sums.length > 0 && (
            <span
              dir="ltr"
              className="inline-flex items-center gap-2 text-small font-normal text-on-ink/70 tabular-nums"
            >
              {sums.map(({ currency, amount }) => (
                <span key={currency}>{format.signedAmount(amount, currency)}</span>
              ))}
            </span>
          )}
        </span>
      }
    >
      {!allSelected && (
        <InkBarButton disabled={categorize.isPending} onClick={onSelectAll}>
          {text.selectAllShort}
        </InkBarButton>
      )}
      {open && (
        <Select
          label={text.setCategory}
          placeholder={text.setCategory}
          look="bare"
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
          className="h-7 rounded-full px-3 text-small font-medium text-on-ink hover:bg-on-ink/14 hover:text-on-ink [&_span]:text-on-ink/90 [&_svg]:text-on-ink/75"
        />
      )}
      <InkBarButton
        variant="primary"
        disabled={categorize.isPending}
        onClick={() => void categorizeAll()}
      >
        <Sparkles size={13} aria-hidden />
        <span>{categorize.isPending ? text.categorizing : text.categorizeWithAi}</span>
      </InkBarButton>
    </InkBar>
  );
}
