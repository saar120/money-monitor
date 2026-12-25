import { useSuspenseInfiniteQuery } from '@tanstack/react-query';
import { ArrowDown, ArrowUp } from 'lucide-react';
import { useId, useState } from 'react';
import {
  editTransaction,
  transactionQueries,
  useTransactionEdits,
  withEdit,
  type TransactionFilters,
} from '@/api/transactions';
import { useCategoryOptions } from '@/domain/categories';
import { uncategorized } from '@/lib/category';
import { useText } from '@/i18n/text';
import { Button } from '@/ui/Button';
import { SelectMenu } from '@/ui/Select';
import { FailedEdits } from './FailedEdits';
import { noFilters, type ActivitySearch } from './search';
import { SelectionBar } from './SelectionBar';
import { activityTexts } from './texts';
import { Totals } from './Totals';
import { TransactionRow } from './TransactionRow';

interface LedgerProps {
  filters: TransactionFilters;
  search: ActivitySearch;
  selection: ReadonlySet<number>;
  onSelect: (selection: ReadonlySet<number>) => void;
  onFind: (changes: Partial<ActivitySearch>) => void;
  onOpen: (id: number) => void;
}

/** The matching transactions with their totals, and what can be done to several at once. */
export function Ledger({ filters, search, selection, onSelect, onFind, onOpen }: LedgerProps) {
  const text = useText(activityTexts);
  const list = useSuspenseInfiniteQuery(transactionQueries.list(filters));
  const edits = useTransactionEdits();
  const categories = useCategoryOptions();
  const categoryLabels = new Map(categories.map(({ value, label }) => [value, label]));
  const categoryMenuId = useId();
  const [categoryMenu, setCategoryMenu] = useState<{
    id: number;
    anchor: HTMLButtonElement;
    open: boolean;
  } | null>(null);
  const [lastChecked, setLastChecked] = useState<number | null>(null);
  const { pages } = list.data;
  // The newest page knows the current totals: they cover every match, not only its own rows.
  const { totals, pagination, contextToken } = pages.at(-1)!;
  const transactions = pages.flatMap((page) => page.transactions);
  const selected = transactions.filter(({ id }) => selection.has(id));
  const anchor = selection.size > 0 ? lastChecked : null;
  const showYear = Boolean(search.search || search.startDate || search.endDate);
  const categoryRow = categoryMenu
    ? transactions.find(({ id }) => id === categoryMenu.id)
    : undefined;
  const activeTransaction = categoryRow ? withEdit(categoryRow, edits) : undefined;

  function toggle(id: number, range: boolean) {
    const next = new Set(selection);
    const shouldCheck = !next.has(id);
    if (range && anchor !== null) {
      const start = transactions.findIndex((item) => item.id === anchor);
      const end = transactions.findIndex((item) => item.id === id);
      if (start !== -1 && end !== -1) {
        const [from, to] = start < end ? [start, end] : [end, start];
        for (let index = from; index <= to; index++) {
          const rowId = transactions[index]!.id;
          if (shouldCheck) next.add(rowId);
          else next.delete(rowId);
        }
        setLastChecked(id);
        onSelect(next);
        return;
      }
    }
    if (shouldCheck) next.add(id);
    else next.delete(id);
    setLastChecked(id);
    onSelect(next);
  }

  function openCategory(id: number, anchor: HTMLButtonElement) {
    setCategoryMenu({ id, anchor, open: true });
  }

  if (transactions.length === 0)
    return (
      <>
        <FailedEdits />
        <div className="grid justify-items-center gap-3 p-16">
          <p>{text.empty}</p>
          <Button onClick={() => onFind({ ...noFilters, search: '' })}>{text.clear}</Button>
        </div>
      </>
    );

  return (
    <>
      <FailedEdits />
      <Totals totals={totals} />
      <div className="sticky top-0 z-1 flex h-9 items-center gap-3 border-b border-line bg-canvas px-6">
        <input
          type="checkbox"
          aria-label={text.selectAll}
          checked={selected.length === transactions.length}
          ref={(box) => {
            if (box)
              box.indeterminate = selected.length > 0 && selected.length < transactions.length;
          }}
          onChange={(event) => {
            setLastChecked(null);
            onSelect(new Set(event.target.checked ? transactions.map(({ id }) => id) : []));
          }}
        />
        {selected.length > 0 ? (
          <SelectionBar
            selected={selected}
            contextToken={contextToken}
            onSelect={(next) => {
              setLastChecked(null);
              onSelect(next);
            }}
          />
        ) : (
          (['date', 'description', 'amount'] as const).map((column) => (
            <SortButton key={column} column={column} search={search} onFind={onFind} />
          ))
        )}
      </div>
      <ul>
        {transactions.map((transaction) => {
          const current = withEdit(transaction, edits);
          const category = current.category ?? uncategorized;
          return (
            <TransactionRow
              key={transaction.id}
              transaction={current}
              categoryLabel={categoryLabels.get(category) ?? category}
              showYear={showYear}
              open={transaction.id === search.transactionId}
              selected={selection.has(transaction.id)}
              categoryOpen={Boolean(categoryMenu?.open && categoryMenu.id === transaction.id)}
              categoryListId={`${categoryMenuId}-list`}
              onToggle={toggle}
              onOpen={onOpen}
              onOpenCategory={openCategory}
            />
          );
        })}
      </ul>
      <SelectMenu
        id={categoryMenuId}
        open={Boolean(categoryMenu?.open && activeTransaction)}
        anchor={categoryMenu?.anchor ?? null}
        value={activeTransaction ? (activeTransaction.category ?? uncategorized) : null}
        options={categories}
        onChange={(next) => {
          if (activeTransaction)
            editTransaction(activeTransaction, {
              category: next === uncategorized ? null : next,
            });
        }}
        onClose={() => setCategoryMenu((current) => (current ? { ...current, open: false } : null))}
      />
      <footer className="flex items-center gap-4 px-6 py-4 text-muted">
        <span>{text.count(transactions.length, pagination.total)}</span>
        {list.hasNextPage && (
          <Button disabled={list.isFetchingNextPage} onClick={() => void list.fetchNextPage()}>
            {text.loadMore}
          </Button>
        )}
      </footer>
    </>
  );
}

interface SortButtonProps {
  column: 'date' | 'description' | 'amount';
  search: ActivitySearch;
  onFind: (changes: Partial<ActivitySearch>) => void;
}

/** A new column starts descending. The same one again turns it around. */
function SortButton({ column, search: { sort = 'date', order }, onFind }: SortButtonProps) {
  const text = useText(activityTexts);
  const active = column === sort;
  const Arrow = order === 'asc' ? ArrowUp : ArrowDown;
  return (
    <button
      type="button"
      aria-label={
        active
          ? `${text[column]}, ${order === 'asc' ? text.ascending : text.descending}`
          : text[column]
      }
      aria-pressed={active}
      onClick={() => {
        onFind({
          sort: column,
          order: active && order !== 'asc' ? 'asc' : undefined,
        });
      }}
      className={
        column === 'date' ? 'flex w-20 items-center gap-1' : 'flex items-center gap-1 last:ms-auto'
      }
    >
      {text[column]}
      {active && <Arrow size={12} aria-hidden />}
    </button>
  );
}
