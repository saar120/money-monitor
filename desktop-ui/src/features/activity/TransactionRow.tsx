import { Check, EyeOff, StickyNote } from 'lucide-react';
import { memo } from 'react';
import type { Transaction } from '@/api/transactions';
import { MerchantMark } from '@/domain/MerchantMark';
import { useFormat } from '@/i18n/format';
import { useText } from '@/i18n/text';
import { cn } from '@/lib/cn';
import { merchantName } from '@/lib/merchant';
import { Amount } from '@/ui/Amount';
import { Name } from '@/ui/Name';
import { SelectButton } from '@/ui/Select';
import { activityTexts } from './texts';

export interface TransactionRowProps {
  transaction: Transaction;
  categoryLabel: string;
  categoryColor?: string | null;
  ownerLabel: string;
  showDate: boolean;
  showYear: boolean;
  open: boolean;
  selected: boolean;
  categoryOpen: boolean;
  menuOpen: boolean;
  categoryListId: string;
  onToggle: (id: number, range: boolean) => void;
  onOpen: (id: number, instant: boolean) => void;
  onOpenCategory: (id: number, anchor: HTMLButtonElement) => void;
  onOpenMenu: (id: number, anchor: HTMLButtonElement) => void;
}

export const TransactionRow = memo(function TransactionRow(props: TransactionRowProps) {
  const {
    transaction,
    categoryLabel,
    categoryColor,
    ownerLabel,
    showDate,
    showYear,
    open,
    selected,
    categoryOpen,
    menuOpen,
    categoryListId,
    onToggle,
    onOpen,
    onOpenCategory,
    onOpenMenu,
  } = props;
  const text = useText(activityTexts);
  const format = useFormat();
  const name = merchantName(transaction.description);
  const { id, note, chargedAmount: amount, ignored } = transaction;
  const hasInstallment =
    transaction.installmentNumber !== null && transaction.installmentTotal !== null;

  return (
    <li
      data-transaction={id}
      data-open={open || undefined}
      data-selected={selected || undefined}
      data-ignored={ignored || undefined}
      className={cn(
        // Rows far outside the window cost nothing to lay out or paint.
        'group/row -mx-3 flex min-h-11 items-center gap-3 rounded-control px-3 [contain-intrinsic-size:auto_44px] [content-visibility:auto]',
        open ? 'bg-selected' : selected ? 'bg-selected/60' : 'row-hover',
        ignored && 'opacity-55',
      )}
    >
      {/* Checkbox sits over the 28px flat mark: appears on hover, checkbox focus, or whenever any row is checked. */}
      <div className="relative grid size-7 shrink-0 place-items-center">
        <div
          className={cn(
            'transition-opacity duration-110 ease-out motion-reduce:transition-none',
            selected
              ? 'opacity-0'
              : 'group-data-[selecting]/list:opacity-0 group-hover/row:opacity-0 group-has-[input:focus-visible]/row:opacity-0',
          )}
        >
          <MerchantMark
            description={transaction.description}
            category={transaction.category}
            categoryColor={categoryColor}
            size={28}
          />
        </div>
        <label
          className={cn(
            'absolute inset-0 grid place-items-center transition-opacity duration-110 ease-out motion-reduce:transition-none',
            selected
              ? 'opacity-100'
              : 'opacity-0 group-data-[selecting]/list:opacity-100 group-hover/row:opacity-100 group-has-[input:focus-visible]/row:opacity-100',
          )}
        >
          <input
            type="checkbox"
            aria-label={text.select(name)}
            checked={selected}
            onClick={(event) => onToggle(id, event.shiftKey)}
            onChange={() => {}}
            className="peer absolute inset-0 m-0 size-full opacity-0"
          />
          <span
            aria-hidden
            className={cn(
              'pointer-events-none grid size-4 place-items-center rounded-small bg-fill shadow-[inset_0_0_0_1px_var(--line)] transition-colors duration-100',
              'peer-checked:bg-accent peer-checked:text-on-accent peer-checked:shadow-none',
              'peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-accent',
            )}
          >
            {selected && <Check size={11} strokeWidth={2.75} />}
          </span>
        </label>
      </div>

      {/* Main click target: opens details. Holds date (non-date sorts), name, inline signs, and narrow category. */}
      <button
        type="button"
        data-row-open=""
        title={note ? `${transaction.description}\n${note}` : transaction.description}
        aria-current={open || undefined}
        onMouseDown={(event) => {
          // Blurring the date can remove its row and move this button before mouseup.
          if (
            event.button === 0 &&
            document.activeElement?.matches('[data-transaction-details] input[type=date]')
          ) {
            event.preventDefault();
          }
        }}
        onClick={(event) => {
          event.currentTarget.focus({ preventScroll: true });
          onOpen(id, event.detail === 0);
        }}
        className="flex min-h-11 min-w-0 grow items-center gap-2.5 rounded-small py-1.5 text-start focus-ring-inset"
      >
        {showDate && (
          <span className="w-[72px] shrink-0 text-small text-muted tabular-nums">
            {format.date(transaction.reportingDate, { year: showYear })}
          </span>
        )}
        <span className="min-w-0 grow">
          <span className="flex min-w-0 items-center gap-2">
            <Name className="font-medium text-ink">{name}</Name>
            {transaction.needsReview && (
              <span
                role="img"
                aria-label={text.needsReview}
                className="size-1.5 shrink-0 rounded-full bg-warning"
              />
            )}
            {transaction.status === 'pending' && (
              <span className="shrink-0 text-small text-faint">{text.pending}</span>
            )}
            {hasInstallment && (
              <span className="shrink-0 text-small text-faint tabular-nums">
                {text.installmentOf(transaction.installmentNumber!, transaction.installmentTotal!)}
              </span>
            )}
            {note && (
              <StickyNote size={13} aria-label={text.hasNote} className="shrink-0 text-muted" />
            )}
            {ignored && (
              <EyeOff size={13} aria-label={text.leftOut} className="shrink-0 text-muted" />
            )}
          </span>
          {/* Under 460 wide, the category moves under the name. */}
          <span className="mt-0.5 hidden truncate text-small text-muted @max-[460px]:block">
            {categoryLabel}
          </span>
        </span>
      </button>

      {/* Category column, turns into the shared SelectMenu on click. */}
      <div className="w-[136px] shrink-0 @max-[460px]:hidden">
        <SelectButton
          label={text.categoryOf(name)}
          valueLabel={categoryLabel}
          open={categoryOpen}
          listId={categoryListId}
          onOpen={(anchor) => onOpenCategory(id, anchor)}
          className={cn(
            'w-full justify-between px-2 text-body text-muted hover:text-ink',
            !categoryOpen &&
              '[&>span:last-child]:opacity-0 group-hover/row:[&>span:last-child]:opacity-100 focus-visible:[&>span:last-child]:opacity-100',
          )}
        />
      </div>

      {/* Owner column, hides when the list is narrow. */}
      <span className="w-[88px] shrink-0 truncate text-body text-muted @max-[600px]:hidden">
        <bdi>{ownerLabel}</bdi>
      </span>

      {/* Amount column: 116px, aligned across currencies. */}
      <span data-row-amount="" className="flex w-[116px] shrink-0 justify-end">
        <Amount
          value={amount}
          currency={transaction.chargedCurrency}
          size="body"
          sign="always"
          tone={amount > 0 ? 'positive' : 'default'}
        />
      </span>

      {/* Floating row menu button: shared Menu in Ledger, zero popup root per row. */}
      <div className="flex w-7 shrink-0 justify-end">
        <button
          type="button"
          data-row-menu=""
          aria-label={text.moreActions(name)}
          aria-haspopup="menu"
          aria-expanded={menuOpen}
          onClick={(event) => {
            event.stopPropagation();
            onOpenMenu(id, event.currentTarget);
          }}
          className={cn(
            'grid size-7 place-items-center rounded-small text-muted row-hover hover:text-ink focus-ring',
            menuOpen
              ? 'bg-selected text-ink opacity-100'
              : 'opacity-0 group-hover/row:opacity-100 focus-visible:opacity-100',
          )}
        >
          <span aria-hidden className="text-[16px] leading-none tracking-tight">
            ⋯
          </span>
        </button>
      </div>
    </li>
  );
});
