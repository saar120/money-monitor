import { useSuspenseQuery } from '@tanstack/react-query';
import { X } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { accountQueries } from '@/api/accounts';
import {
  editTransaction,
  transactionQueries,
  useTransactionEdits,
  withEdit,
  type TransactionPatch,
} from '@/api/transactions';
import { useCategoryOptions } from '@/domain/categories';
import { uncategorized } from '@/lib/category';
import { useOwnerOptions } from '@/domain/owners';
import { useFormat } from '@/i18n/format';
import { useText } from '@/i18n/text';
import { merchantName } from '@/lib/merchant';
import { ownerKey, parseOwner } from '@/lib/owner';
import { Button } from '@/ui/Button';
import { IconButton } from '@/ui/IconButton';
import { DraftInput, DraftTextarea } from '@/ui/DraftInput';
import { Field } from '@/ui/Field';
import { Select } from '@/ui/Select';
import { Switch } from '@/ui/Switch';
import { activityTexts } from './texts';

/** Everything about one transaction. Each field saves by itself, as soon as it is finished. */
export function TransactionDetails({ id, onClose }: { id: number; onClose: () => void }) {
  const text = useText(activityTexts);
  const format = useFormat();
  const saved = useSuspenseQuery(transactionQueries.detail(id)).data;
  const edits = useTransactionEdits();
  const transaction = withEdit(saved, edits);
  const accounts = useSuspenseQuery(accountQueries.all()).data;
  const owner = ownerKey(transaction.expenseOwnerType, transaction.expenseOwnerMemberId);
  const categories = useCategoryOptions();
  const owners = useOwnerOptions(owner);
  const { chargedAmount, chargedCurrency, originalAmount, originalCurrency } = transaction;

  const edit = (patch: TransactionPatch) => editTransaction(transaction, patch);

  return (
    <div className="grid grid-cols-1 gap-4 p-5">
      <header className="flex items-start gap-2">
        <div className="min-w-0 grow">
          <h2 className="text-title font-semibold select-text">
            <bdi>{merchantName(transaction.description)}</bdi>
          </h2>
          <p
            dir="ltr"
            className="text-figure-sm font-semibold tabular-nums select-text rtl:text-end"
          >
            {format.signedAmount(chargedAmount, chargedCurrency)}
          </p>
        </div>
        <IconButton label={text.close} onClick={onClose}>
          <X size={16} />
        </IconButton>
      </header>

      {transaction.needsReview && (
        <div className="grid gap-2 rounded-control bg-fill p-3">
          <p>{transaction.reviewReason ?? text.needsReview}</p>
          <Button
            variant="primary"
            disabled={!transaction.category || transaction.category === uncategorized}
            onClick={() => edit({ reviewed: true })}
          >
            {text.confirmReview}
          </Button>
        </div>
      )}

      <Field label={text.category}>
        <Select
          label={text.category}
          value={transaction.category ?? uncategorized}
          options={categories}
          onChange={(category) => edit({ category: category === uncategorized ? null : category })}
        />
      </Field>
      <Field label={text.owner}>
        <Select
          label={text.owner}
          value={owner}
          options={owners}
          onChange={(next) => edit({ owner: parseOwner(next) })}
        />
      </Field>
      <Field label={text.note}>
        <DraftTextarea
          rows={3}
          maxLength={500}
          placeholder={text.addNote}
          value={transaction.note ?? ''}
          onCommit={(note) => edit({ note })}
        />
      </Field>
      <Field label={text.effectiveDate}>
        <DraftInput
          type="date"
          min="2000-01-01"
          value={transaction.effectiveDate ?? ''}
          onCommit={(effectiveDate) => edit({ effectiveDate: effectiveDate || null })}
        />
      </Field>
      {transaction.effectiveDate && (
        <Button variant="quiet" onClick={() => edit({ effectiveDate: null })}>
          {text.useBankDate}
        </Button>
      )}
      <Field label={text.includeInReports}>
        <Switch
          label={text.includeInReports}
          checked={!transaction.ignored}
          onChange={(included) => edit({ ignored: !included })}
        />
      </Field>

      <dl className="grid gap-2 select-text">
        <Fact label={text.bankDate}>{format.date(transaction.date, { year: true })}</Fact>
        <Fact label={text.account}>
          {accounts.find((account) => account.id === transaction.accountId)?.displayName}
        </Fact>
        {transaction.status === 'pending' && <Fact label={text.status}>{text.pending}</Fact>}
        {transaction.installmentNumber && transaction.installmentTotal && (
          <Fact label={text.installment}>
            {text.installmentOf(transaction.installmentNumber, transaction.installmentTotal)}
          </Fact>
        )}
        {originalCurrency !== chargedCurrency && (
          <Fact label={text.originalAmount}>
            <bdi dir="ltr">{format.signedAmount(originalAmount, originalCurrency)}</bdi>
          </Fact>
        )}
        {transaction.memo && <Fact label={text.bankMemo}>{transaction.memo}</Fact>}
        <Fact label={text.description}>{transaction.description}</Fact>
      </dl>

      <SaveStatus edit={edits.get(id)} />
    </div>
  );
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <dt className="text-muted">{label}</dt>
      <dd>
        <bdi>{children}</bdi>
      </dd>
    </div>
  );
}

/** Says so once an edit made here reached the server. Failures show above the list. */
function SaveStatus({ edit }: { edit: { failure: unknown } | undefined }) {
  const text = useText(activityTexts);
  const [state, setState] = useState<'untouched' | 'saving' | 'failed' | 'saved'>('untouched');
  // An edit that goes away after it failed was discarded, not saved.
  const next = edit
    ? edit.failure
      ? 'failed'
      : 'saving'
    : state === 'saving'
      ? 'saved'
      : state === 'failed'
        ? 'untouched'
        : state;
  if (next !== state) setState(next);
  return (
    <p role="status" className="h-5 text-muted">
      {state === 'saved' && text.saved}
    </p>
  );
}
