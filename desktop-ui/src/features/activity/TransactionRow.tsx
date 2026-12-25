import { StickyNote } from 'lucide-react';
import { memo } from 'react';
import { editTransaction, type Transaction } from '@/api/transactions';
import { useCategoryOptions, uncategorized } from '@/domain/categories';
import { MerchantMark } from '@/domain/MerchantMark';
import { useFormat } from '@/i18n/format';
import { useText } from '@/i18n/text';
import { cn } from '@/lib/cn';
import { merchantName } from '@/lib/merchant';
import { Select } from '@/ui/Select';
import { activityTexts } from './texts';

interface TransactionRowProps {
  transaction: Transaction;
  showYear: boolean;
  open: boolean;
  selected: boolean;
  onToggle: (id: number) => void;
  onOpen: (id: number) => void;
}

export const TransactionRow = memo(function TransactionRow(props: TransactionRowProps) {
  const { transaction, showYear, open, selected, onToggle, onOpen } = props;
  const text = useText(activityTexts);
  const format = useFormat();
  const categories = useCategoryOptions();
  const name = merchantName(transaction.description);
  const { id, note, category, chargedAmount: amount } = transaction;

  return (
    <li
      data-transaction={id}
      className={cn(
        // Rows far outside the window cost nothing to lay out or paint.
        'flex h-11 items-center gap-3 border-b border-line px-6 [contain-intrinsic-size:auto_44px] [content-visibility:auto]',
        open && 'bg-panel',
      )}
    >
      <input
        type="checkbox"
        aria-label={text.select(name)}
        checked={selected}
        onChange={() => onToggle(id)}
      />
      <button
        type="button"
        title={transaction.description}
        aria-current={open || undefined}
        onClick={() => onOpen(id)}
        className="flex h-full min-w-0 grow items-center gap-3 text-start"
      >
        <span className="w-20 shrink-0 text-muted">
          {format.date(transaction.reportingDate, { year: showYear })}
        </span>
        <MerchantMark description={transaction.description} />
        <bdi className="truncate font-medium">{name}</bdi>
        {transaction.needsReview && (
          <span
            role="img"
            aria-label={text.needsReview}
            className="size-1.5 shrink-0 rounded-full bg-accent"
          />
        )}
        {note && <StickyNote size={13} aria-label={text.hasNote} className="shrink-0 text-muted" />}
      </button>
      <Select
        label={text.categoryOf(name)}
        value={category ?? uncategorized}
        options={categories}
        onChange={(next) =>
          editTransaction(transaction, { category: next === uncategorized ? null : next })
        }
        className="w-40 border-transparent"
      />
      <span
        dir="ltr"
        className={cn('w-28 text-end tabular-nums select-text', amount > 0 && 'text-positive')}
      >
        {format.signedAmount(amount, transaction.chargedCurrency)}
      </span>
    </li>
  );
});
