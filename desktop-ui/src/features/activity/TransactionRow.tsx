import { StickyNote } from 'lucide-react';
import { memo } from 'react';
import type { Transaction } from '@/api/transactions';
import { MerchantMark } from '@/domain/MerchantMark';
import { useFormat } from '@/i18n/format';
import { useText } from '@/i18n/text';
import { cn } from '@/lib/cn';
import { merchantName } from '@/lib/merchant';
import { SelectButton } from '@/ui/Select';
import { activityTexts } from './texts';

interface TransactionRowProps {
  transaction: Transaction;
  categoryLabel: string;
  showYear: boolean;
  open: boolean;
  selected: boolean;
  categoryOpen: boolean;
  categoryListId: string;
  onToggle: (id: number, range: boolean) => void;
  onOpen: (id: number) => void;
  onOpenCategory: (id: number, anchor: HTMLButtonElement) => void;
}

export const TransactionRow = memo(function TransactionRow(props: TransactionRowProps) {
  const {
    transaction,
    categoryLabel,
    showYear,
    open,
    selected,
    categoryOpen,
    categoryListId,
    onToggle,
    onOpen,
    onOpenCategory,
  } = props;
  const text = useText(activityTexts);
  const format = useFormat();
  const name = merchantName(transaction.description);
  const { id, note, chargedAmount: amount } = transaction;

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
        onClick={(event) => onToggle(id, event.shiftKey)}
        onChange={() => {}}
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
      <SelectButton
        label={text.categoryOf(name)}
        valueLabel={categoryLabel}
        open={categoryOpen}
        listId={categoryListId}
        onOpen={(anchor) => onOpenCategory(id, anchor)}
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
