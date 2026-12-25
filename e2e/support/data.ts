import type { Backend } from './backend.ts';

/** The saved transaction fields that specs check. */
export interface SavedTransaction {
  id: number;
  description: string;
  chargedAmount: number;
  category: string | null;
  note: string | null;
  date: string;
  effectiveDate: string | null;
  ignored: boolean;
  needsReview: boolean;
  resourceVersion: number;
  expenseOwnerType: string;
}

/** Every saved transaction with this description, newest first. */
export async function savedTransactions(
  backend: Backend,
  description: string,
): Promise<SavedTransaction[]> {
  const query = new URLSearchParams({ search: description, limit: '100' });
  const { transactions } = await backend.get<{ transactions: SavedTransaction[] }>(
    `/transactions?${query}`,
  );
  return transactions.filter((transaction) => transaction.description === description);
}

export async function savedTransaction(backend: Backend, description: string) {
  const [transaction] = await savedTransactions(backend, description);
  if (!transaction) throw new Error(`No saved transaction is called "${description}"`);
  return transaction;
}

/** Edits a transaction as another device would. */
export async function editElsewhere(
  backend: Backend,
  description: string,
  patch: Record<string, unknown>,
) {
  const { id, resourceVersion } = await savedTransaction(backend, description);
  await backend.send('POST', `/transactions/${id}/commands`, {
    commandId: crypto.randomUUID(),
    expectedVersion: resourceVersion,
    patch,
  });
}
