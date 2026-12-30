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
  expenseOwnerMemberId: number | null;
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

/** Connects an account as if it was added earlier; the password picks the fake bank's outcome. */
export async function connectAccount(
  backend: Backend,
  companyId: 'leumi' | 'oneZero',
  displayName: string,
  password: 'right' | 'wrong' | 'slow' = 'right',
): Promise<number> {
  const signIn = companyId === 'leumi' ? { username: 'e2e' } : { email: 'e2e@example.com' };
  const { account } = await backend.send<{ account: { id: number } }>('POST', '/accounts', {
    companyId,
    displayName,
    memberId: 1,
    credentials: { ...signIn, password },
  });
  return account.id;
}

/** Everything that counts in reports between two dates, both included, newest first. */
export async function reportedTransactions(
  backend: Backend,
  startDate: string,
  endDate: string,
): Promise<SavedTransaction[]> {
  const query = new URLSearchParams({ startDate, endDate, ignored: 'false', limit: '500' });
  const { transactions, pagination } = await backend.get<{
    transactions: SavedTransaction[];
    pagination: { hasMore: boolean };
  }>(`/transactions?${query}`);
  if (pagination.hasMore) throw new Error('Choose a shorter period: not everything fits one page');
  return transactions;
}
