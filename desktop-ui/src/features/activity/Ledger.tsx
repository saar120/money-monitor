import { useSuspenseInfiniteQuery } from '@tanstack/react-query';
import { ArrowDown, ArrowUp } from 'lucide-react';
import {
  transactionQueries,
  useTransactionEdits,
  withEdit,
  type TransactionFilters,
} from '@/api/transactions';
import { useText } from '@/i18n/text';
import { Button } from '@/ui/Button';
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
  const { pages } = list.data;
  // The newest page knows the current totals: they cover every match, not only its own rows.
  const { totals, pagination, contextToken } = pages.at(-1)!;
  const transactions = pages.flatMap((page) => page.transactions);
  const selected = transactions.filter(({ id }) => selection.has(id));
  const showYear = Boolean(search.search || search.startDate || search.endDate);

  function toggle(id: number) {
    const next = new Set(selection);
    if (!next.delete(id)) next.add(id);
    onSelect(next);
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
          onChange={(event) =>
            onSelect(new Set(event.target.checked ? transactions.map(({ id }) => id) : []))
          }
        />
        {selected.length > 0 ? (
          <SelectionBar selected={selected} contextToken={contextToken} onSelect={onSelect} />
        ) : (
          (['date', 'description', 'amount'] as const).map((column) => (
            <SortButton key={column} column={column} search={search} onFind={onFind} />
          ))
        )}
      </div>
      <ul>
        {transactions.map((transaction) => (
          <TransactionRow
            key={transaction.id}
            transaction={withEdit(transaction, edits)}
            showYear={showYear}
            open={transaction.id === search.transactionId}
            selected={selection.has(transaction.id)}
            onToggle={toggle}
            onOpen={onOpen}
          />
        ))}
      </ul>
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
