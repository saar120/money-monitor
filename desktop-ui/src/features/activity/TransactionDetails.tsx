import { LOW_CONFIDENCE_REASON, NO_CATEGORY_REASON } from '@shared/transaction-review';
import { useSuspenseQuery } from '@tanstack/react-query';
import { ChevronDown, ChevronUp, Sparkles, X } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { accountQueries } from '@/api/accounts';
import { categoryQueries } from '@/api/categories';
import {
  editTransaction,
  transactionQueries,
  useTransactionEdits,
  withEdit,
  type Transaction,
  type TransactionPatch,
} from '@/api/transactions';
import { useCategoryOptions } from '@/domain/categories';
import { categoryColor, merchantColor } from '@/domain/colors';
import { MerchantMark } from '@/domain/MerchantMark';
import { useOwnerOptions } from '@/domain/owners';
import { useFormat } from '@/i18n/format';
import { useText } from '@/i18n/text';
import { uncategorized } from '@/lib/category';
import { cn } from '@/lib/cn';
import { merchantName } from '@/lib/merchant';
import { ownerKey, parseOwner } from '@/lib/owner';
import { Amount } from '@/ui/Amount';
import { Button } from '@/ui/Button';
import { changeDetails, enterDetails, leaveDetails } from '@/ui/details-motion';
import { DraftInput, DraftTextarea } from '@/ui/DraftInput';
import { IconButton } from '@/ui/IconButton';
import { PageLight } from '@/ui/PageLight';
import { SavedMark } from '@/ui/SavedMark';
import { Select } from '@/ui/Select';
import { Skeleton } from '@/ui/Skeleton';
import { Strip } from '@/ui/Strip';
import { Switch } from '@/ui/Switch';
import { MerchantHistory } from './MerchantHistory';
import { activityTexts } from './texts';

type SavedField = 'category' | 'owner' | 'note' | 'effectiveDate' | 'ignored' | 'reviewed';

export interface TransactionDetailsProps {
  id: number;
  mode: 'rail' | 'drawer';
  /** True when opened or switched via keyboard: changes happen without motion. */
  instant: boolean;
  hasPrevious: boolean;
  hasNext: boolean;
  onPrevious: (instant: boolean) => void;
  onNext: (instant: boolean) => void;
  onClose: () => void;
  onReviewed: (id: number) => void;
  onFocusNote?: () => void;
}

/** Everything about one transaction, styled as the details object washed in its category's colour. */
export function TransactionDetails({
  id,
  mode,
  instant,
  hasPrevious,
  hasNext,
  onPrevious,
  onNext,
  onClose,
  onReviewed,
  onFocusNote,
}: TransactionDetailsProps) {
  const text = useText(activityTexts);
  const format = useFormat();
  const saved = useSuspenseQuery(transactionQueries.detail(id)).data;
  const edits = useTransactionEdits();
  const transaction = withEdit(saved, edits);
  const accounts = useSuspenseQuery(accountQueries.all()).data;
  const categoriesList = useSuspenseQuery(categoryQueries.all()).data;
  const owner = ownerKey(transaction.expenseOwnerType, transaction.expenseOwnerMemberId);
  const categories = useCategoryOptions();
  const owners = useOwnerOptions(owner);

  const cardRef = useRef<HTMLDivElement>(null);
  const markRef = useRef<HTMLDivElement>(null);
  const previousIdRef = useRef<number | null>(null);
  const closingRef = useRef(false);

  // Track which fields were edited so each row can show its own SavedMark upon confirmation.
  const [savedForId, setSavedForId] = useState(id);
  const [savePhase, setSavePhase] = useState<'idle' | 'saving' | 'failed'>('idle');
  const [savedMarks, setSavedMarks] = useState<Partial<Record<SavedField, number>>>({});
  const [touchedFields, setTouchedFields] = useState<readonly SavedField[]>([]);

  if (savedForId !== id) {
    setSavedForId(id);
    setSavePhase('idle');
    setSavedMarks({});
    setTouchedFields([]);
  }

  const currentEdit = edits.get(id);
  const nextPhase = currentEdit ? (currentEdit.failure ? 'failed' : 'saving') : 'idle';
  if (nextPhase !== savePhase) {
    if (savePhase === 'saving' && nextPhase === 'idle' && touchedFields.length > 0) {
      const nextMarks: Partial<Record<SavedField, number>> = { ...savedMarks };
      for (const field of touchedFields) {
        nextMarks[field] = (nextMarks[field] ?? 0) + 1;
      }
      setTouchedFields([]);
      setSavedMarks(nextMarks);
    } else if (nextPhase === 'idle' && savePhase === 'failed') {
      // Discarded after failure: never claim saved.
      setTouchedFields([]);
    }
    setSavePhase(nextPhase);
  }

  const categoryMap = new Map(categoriesList.map((cat) => [cat.name, cat]));
  const catRecord = transaction.category ? categoryMap.get(transaction.category) : undefined;
  const catColor =
    transaction.category && transaction.category !== uncategorized
      ? categoryColor(transaction.category, catRecord?.color)
      : null;
  const accent = catColor ?? merchantColor(transaction.description, null);

  const categoryOptionsWithDots = categories.map((option) => {
    if (option.value === uncategorized) return option;
    const color = categoryColor(option.value, categoryMap.get(option.value)?.color);
    return {
      ...option,
      icon: (
        <span
          aria-hidden
          className="inline-block size-2 rounded-full"
          style={{ backgroundColor: color }}
        />
      ),
    };
  });

  useLayoutEffect(() => {
    const previous = previousIdRef.current;
    previousIdRef.current = id;
    closingRef.current = false;
    if (previous === null) {
      if (mode === 'rail' && !instant) enterDetails(cardRef.current, markRef.current);
    } else if (previous !== id) {
      changeDetails(cardRef.current, instant ? null : markRef.current);
    }
  }, [id, mode, instant]);

  async function handleClose(fromKeyboard: boolean) {
    if (closingRef.current) return;
    closingRef.current = true;
    if (fromKeyboard || (await leaveDetails(cardRef.current))) onClose();
  }

  function edit(patch: TransactionPatch) {
    const added: SavedField[] = [];
    if (patch.category !== undefined) added.push('category');
    if (patch.owner !== undefined) added.push('owner');
    if (patch.note !== undefined) added.push('note');
    if (patch.effectiveDate !== undefined) added.push('effectiveDate');
    if (patch.ignored !== undefined) added.push('ignored');
    if (patch.reviewed) added.push('reviewed');
    if (added.length > 0) {
      setTouchedFields((prev) => [...new Set([...prev, ...added])]);
    }
    editTransaction(transaction, patch);
    if (patch.reviewed) onReviewed(transaction.id);
  }

  const name = merchantName(transaction.description);
  const { chargedAmount, chargedCurrency, originalAmount, originalCurrency } = transaction;
  const account = accounts.find((item) => item.id === transaction.accountId);
  const accountDigits = account?.accountNumber?.replace(/\D/g, '') ?? '';
  const accountLastFour = accountDigits.length >= 4 ? accountDigits.slice(-4) : null;
  const reason = transaction.reviewReason ?? transaction.ownerReviewReason ?? text.needsReview;
  const reviewReason =
    reason === LOW_CONFIDENCE_REASON
      ? text.checkCategory
      : reason === NO_CATEGORY_REASON
        ? text.chooseCategory
        : reason;

  const content = (
    <>
      {/* Top action bar inside the object */}
      <div className="relative z-1 flex shrink-0 items-center justify-between px-4 pt-2.5 pb-0.5">
        <div className="flex items-center gap-0.5">
          <IconButton
            label={text.previousTransaction}
            tooltip={false}
            disabled={!hasPrevious}
            onClick={(event) => onPrevious(event.detail === 0)}
            className="size-7 text-muted hover:text-ink"
          >
            <ChevronUp size={15} aria-hidden />
          </IconButton>
          <IconButton
            label={text.nextTransaction}
            tooltip={false}
            disabled={!hasNext}
            onClick={(event) => onNext(event.detail === 0)}
            className="size-7 text-muted hover:text-ink"
          >
            <ChevronDown size={15} aria-hidden />
          </IconButton>
        </div>
        <div className="flex items-center gap-1.5">
          <SavedMark shown={Boolean(savedMarks.reviewed)} version={savedMarks.reviewed} />
          {mode === 'rail' && (
            <IconButton
              label={text.close}
              tooltip={false}
              onClick={(event) => void handleClose(event.detail === 0)}
              className="size-7 text-muted hover:text-ink"
            >
              <X size={15} aria-hidden />
            </IconButton>
          )}
        </div>
      </div>

      {/* Scrollable details body */}
      <div className="relative z-1 flex min-h-0 grow flex-col gap-3 overflow-y-auto overscroll-contain px-5 pt-1 pb-3.5">
        <header className="grid grid-cols-1 gap-1.5">
          <div ref={markRef} className="w-fit">
            <MerchantMark
              description={transaction.description}
              category={transaction.category}
              categoryColor={catColor}
              size={52}
              sticker
              surface="raised"
            />
          </div>
          <div data-detail-amount="" className="pt-0.5">
            <Amount
              value={chargedAmount}
              currency={chargedCurrency}
              size="lg"
              sign="always"
              tone={chargedAmount > 0 ? 'positive' : 'default'}
            />
          </div>
          <div className="grid grid-cols-1 gap-0.5">
            <h2 className="text-title font-semibold text-ink select-text">
              <bdi>{name}</bdi>
            </h2>
            <p className="text-small text-muted">{format.weekdayDate(transaction.reportingDate)}</p>
          </div>
        </header>

        {transaction.needsReview && (
          <Strip
            tone="warning"
            icon={<Sparkles size={14} aria-hidden className="shrink-0" />}
            className="min-h-10 rounded-control px-3 py-2 text-small font-[550]"
          >
            <span>{reviewReason}</span>
          </Strip>
        )}

        {/* Editable 38px rows */}
        <DetailsFields
          key={transaction.id}
          transaction={transaction}
          owner={owner}
          categories={categoryOptionsWithDots}
          owners={owners}
          savedMarks={savedMarks}
          onFocusNote={onFocusNote}
          onEdit={edit}
        />

        {/* Bank facts under a hairline */}
        <dl className="grid grid-cols-1 gap-1.5 border-t border-line pt-3 text-body select-text">
          {account && (
            <FactRow label={text.account}>
              <span className="inline-flex items-baseline gap-2">
                <bdi className="font-[550] text-ink">{account.displayName}</bdi>
                {accountLastFour && (
                  <span dir="ltr" className="text-small text-muted tabular-nums">
                    •••• {accountLastFour}
                  </span>
                )}
              </span>
            </FactRow>
          )}
          <FactRow label={text.bankDate}>{format.date(transaction.date, { year: true })}</FactRow>
          {transaction.status === 'pending' && (
            <FactRow label={text.status}>{text.pending}</FactRow>
          )}
          {originalCurrency !== chargedCurrency && (
            <FactRow label={text.originalAmount}>
              <bdi dir="ltr" className="tabular-nums">
                {format.signedAmount(originalAmount, originalCurrency)}
              </bdi>
            </FactRow>
          )}
          {transaction.installmentNumber !== null && transaction.installmentTotal !== null && (
            <FactRow label={text.installment}>
              {text.installmentOf(transaction.installmentNumber, transaction.installmentTotal)}
            </FactRow>
          )}
          {transaction.memo && <FactBlock label={text.bankMemo}>{transaction.memo}</FactBlock>}
          {transaction.description.trim() !== name ? (
            <FactBlock label={text.description}>{transaction.description}</FactBlock>
          ) : (
            <FactRow label={text.description}>{transaction.description}</FactRow>
          )}
        </dl>

        {/* Merchant over 6 months (silent if query fails) */}
        <MerchantHistory transaction={transaction} accent={accent} />
      </div>

      {/* Pinned footer for review confirmation */}
      {transaction.needsReview && (
        <div className="relative z-1 shrink-0 border-t border-line bg-raised px-5 py-3">
          <Button
            variant="primary"
            size="lg"
            disabled={!transaction.category || transaction.category === uncategorized}
            onClick={() => edit({ reviewed: true })}
            className="w-full"
          >
            {text.looksRight}
          </Button>
        </div>
      )}
    </>
  );

  if (mode === 'drawer') {
    return (
      <div
        data-transaction-details={id}
        className="relative -mx-5 -my-4 flex min-h-full flex-col overflow-hidden"
      >
        <PageLight first={accent} className="h-[180px]" />
        {content}
      </div>
    );
  }

  return (
    <div
      ref={cardRef}
      data-transaction-details={id}
      className="relative flex min-h-0 grow flex-col overflow-hidden rounded-object bg-raised shadow-object"
    >
      <PageLight first={accent} className="h-[190px]" />
      {content}
    </div>
  );
}

interface DetailsFieldsProps {
  transaction: Transaction;
  owner: ReturnType<typeof ownerKey>;
  categories: { value: string; label: string; icon?: ReactNode }[];
  owners: { value: ReturnType<typeof ownerKey>; label: string }[];
  savedMarks: Partial<Record<SavedField, number>>;
  onFocusNote?: () => void;
  onEdit: (patch: TransactionPatch) => void;
}

/** Keyed by `transaction.id` so switching rows cleanly commits any unfinished note or date draft. */
function DetailsFields({
  transaction,
  owner,
  categories,
  owners,
  savedMarks,
  onFocusNote,
  onEdit,
}: DetailsFieldsProps) {
  const text = useText(activityTexts);
  const format = useFormat();
  const noteContainerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!onFocusNote) return;
    noteContainerRef.current?.querySelector<HTMLTextAreaElement>('textarea')?.focus();
    onFocusNote();
  }, [onFocusNote]);

  return (
    <div className="grid grid-cols-1 gap-0.5">
      <div className="flex items-center gap-1.5">
        <Select
          look="row"
          rowLabel={text.category}
          label={text.category}
          value={transaction.category ?? uncategorized}
          options={categories}
          searchable={false}
          onChange={(category) =>
            onEdit({ category: category === uncategorized ? null : category })
          }
          className="-mx-2.5 h-[38px] grow"
        />
        <SavedMark shown={Boolean(savedMarks.category)} version={savedMarks.category} />
      </div>

      <div className="flex items-center gap-1.5">
        <Select
          look="row"
          rowLabel={text.owner}
          label={text.owner}
          value={owner}
          options={owners}
          searchable={false}
          onChange={(next) => onEdit({ owner: parseOwner(next) })}
          className="-mx-2.5 h-[38px] grow"
        />
        <SavedMark shown={Boolean(savedMarks.owner)} version={savedMarks.owner} />
      </div>

      <div className="grid grid-cols-1">
        <div className="-mx-2.5 flex min-h-[38px] items-center justify-between gap-3 rounded-control px-2.5 row-hover">
          <label
            htmlFor={`tx-effective-${transaction.id}`}
            className="shrink-0 text-body text-muted"
          >
            {text.reportedIn}
          </label>
          <div className="group/date relative flex items-center gap-1.5">
            {/* Without a date of its own it counts in the bank's month, which says more than dd/mm/yyyy. */}
            {!transaction.effectiveDate && (
              <span
                aria-hidden
                className="pointer-events-none absolute end-7 text-body font-[550] text-ink group-focus-within/date:hidden rtl:end-1.5"
              >
                {format.monthParts(transaction.date.slice(0, 7)).month}
              </span>
            )}
            <DraftInput
              id={`tx-effective-${transaction.id}`}
              type="date"
              min="2000-01-01"
              aria-label={text.effectiveDate}
              value={transaction.effectiveDate ?? ''}
              onCommit={(effectiveDate) => {
                // A year before 2000 is one still being typed.
                if (effectiveDate && effectiveDate < '2000-01-01') return;
                onEdit({ effectiveDate: effectiveDate || null });
              }}
              className={cn(
                'h-7 w-[132px] bg-transparent px-1.5 text-end text-body font-[550] text-ink tabular-nums hover:bg-transparent focus:bg-canvas',
                !transaction.effectiveDate && 'not-focus:text-transparent',
              )}
            />
            <SavedMark
              shown={Boolean(savedMarks.effectiveDate)}
              version={savedMarks.effectiveDate}
            />
          </div>
        </div>
        {transaction.effectiveDate && (
          <div className="flex justify-end pb-1">
            <button
              type="button"
              onClick={() => onEdit({ effectiveDate: null })}
              className="rounded-small px-1.5 py-0.5 text-small font-medium text-muted row-hover hover:text-ink focus-ring"
            >
              {text.useBankDate}
            </button>
          </div>
        )}
      </div>

      <div className="-mx-2.5 flex h-[38px] items-center justify-between gap-3 rounded-control px-2.5">
        <span className="shrink-0 text-body text-muted">{text.inReports}</span>
        <div className="flex items-center gap-2">
          <span className="text-body font-[550] text-ink">
            {transaction.ignored ? text.excluded : text.included}
          </span>
          <Switch
            label={text.includeInReports}
            checked={!transaction.ignored}
            onChange={(included) => onEdit({ ignored: !included })}
          />
          <SavedMark shown={Boolean(savedMarks.ignored)} version={savedMarks.ignored} />
        </div>
      </div>

      <div
        ref={noteContainerRef}
        className="-mx-2.5 flex min-h-[38px] items-start justify-between gap-3 rounded-control px-2.5 py-1.5 row-hover"
      >
        <label htmlFor={`tx-note-${transaction.id}`} className="shrink-0 pt-1 text-body text-muted">
          {text.note}
        </label>
        <div className="flex min-w-0 grow items-start justify-end gap-1.5">
          <DraftTextarea
            id={`tx-note-${transaction.id}`}
            rows={1}
            maxLength={500}
            placeholder={text.addNote}
            value={transaction.note ?? ''}
            onCommit={(note) => onEdit({ note })}
            className="min-h-[28px] w-full resize-none bg-transparent px-1.5 py-1 text-end text-body hover:bg-transparent focus:bg-canvas focus:text-start"
          />
          <div className="pt-1.5">
            <SavedMark shown={Boolean(savedMarks.note)} version={savedMarks.note} />
          </div>
        </div>
      </div>
    </div>
  );
}

function FactRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className="shrink-0 text-small text-muted">{label}</dt>
      <dd className="min-w-0 truncate text-end text-small font-medium text-ink">
        <bdi>{children}</bdi>
      </dd>
    </div>
  );
}

function FactBlock({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-1 gap-0.5">
      <dt className="text-small text-muted">{label}</dt>
      <dd className="break-words text-small text-ink">
        <bdi>{children}</bdi>
      </dd>
    </div>
  );
}

export function TransactionDetailsSkeleton() {
  return (
    <div className="flex min-h-0 grow flex-col gap-4 rounded-object bg-raised p-5 shadow-object">
      <div className="flex justify-between">
        <Skeleton rounded="small" className="h-6 w-14" />
        <Skeleton rounded="small" className="size-6" />
      </div>
      <Skeleton rounded="control" className="size-[52px]" />
      <Skeleton rounded="small" className="h-10 w-36" />
      <div className="grid gap-1.5">
        <Skeleton rounded="small" className="h-4 w-32" />
        <Skeleton rounded="small" className="h-3.5 w-40" />
      </div>
      <div className="grid gap-2.5 pt-2">
        <Skeleton rounded="small" className="h-8 w-full" />
        <Skeleton rounded="small" className="h-8 w-full" />
        <Skeleton rounded="small" className="h-8 w-full" />
        <Skeleton rounded="small" className="h-8 w-full" />
      </div>
    </div>
  );
}
