import type { ReviewDecision, Transaction } from '@shared/api/transactions';
import { reviewState } from '@shared/transaction-review';
import { ownerKey, parseOwner } from '@/lib/owner';
import { uncategorized } from '@/lib/category';

export function remaining<T extends { id: number }>(rows: T[], skipped: ReadonlySet<number>) {
  return rows.filter((row) => !skipped.has(row.id));
}
export function successor(rows: { id: number }[], id: number) {
  const index = rows.findIndex((row) => row.id === id);
  return rows[index + 1]?.id ?? rows[index - 1]?.id;
}
export function initial(row: Transaction) {
  return {
    row,
    category: row.category ?? uncategorized,
    owner: ownerKey(row.expenseOwnerType, row.expenseOwnerMemberId),
    date: row.effectiveDate ?? '',
    included: !row.ignored,
    touched: false,
  };
}
export type Draft = ReturnType<typeof initial>;
export function categorize(draft: Draft, category: string, ignored = false) {
  return {
    ...draft,
    category,
    included: draft.touched || draft.row.inclusionSource === 'manual' ? draft.included : !ignored,
  };
}
export function valid(date: string) {
  if (!date) return true;
  const parsed = new Date(`${date}T00:00:00Z`);
  return (
    date >= '2000-01-01' &&
    Number.isFinite(parsed.getTime()) &&
    parsed.toISOString().slice(0, 10) === date
  );
}
export function decision({
  row,
  category,
  date,
  included,
  touched,
  owner,
}: Draft): (Omit<ReviewDecision, 'commandId'> & { id: number }) | null {
  if (!row.resourceVersion || !category || category === uncategorized || !valid(date)) return null;
  const person = parseOwner(owner);
  return {
    id: row.id,
    expectedVersion: row.resourceVersion,
    expected: reviewState(row),
    category,
    ownerType: person.type,
    ownerMemberId: person.memberId ?? null,
    ...(touched && { included }),
    ...(date !== (row.effectiveDate ?? '') && { effectiveDate: date || null }),
  };
}
