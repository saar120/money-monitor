import type { DemoToggleResponse } from '@shared/api/demo';
import type { Transaction, TransactionCommandResponse } from '@shared/api/transactions';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/platform/bridge', () => ({ bridge: null }));
vi.mock('./http', () => ({ http: { get: vi.fn(), post: vi.fn() } }));

import { toggleDemoMode } from './demo';
import { ApiError } from './errors';
import { http } from './http';
import { clearTransactionEdits, editTransaction, hasPendingTransactionEdits } from './transactions';

const tx: Transaction = {
  id: 1,
  accountId: 1,
  identifier: null,
  date: '2026-01-10',
  effectiveDate: null,
  reportingDate: '2026-01-10',
  processedDate: '2026-01-10',
  originalAmount: -45,
  originalCurrency: 'ILS',
  chargedAmount: -45,
  chargedCurrency: 'ILS',
  description: 'Cafe',
  memo: null,
  note: null,
  type: 'normal',
  status: 'completed',
  installmentNumber: null,
  installmentTotal: null,
  category: 'food',
  categorySuggestions: null,
  categorySource: 'manual',
  expenseOwnerType: 'unassigned',
  expenseOwnerMemberId: null,
  ownerSource: 'unassigned',
  ownerConfidence: null,
  ownerReviewReason: null,
  meta: null,
  ignored: false,
  inclusionSource: 'category',
  resourceVersion: 1,
  needsReview: false,
  reviewReason: null,
  confidence: null,
  hash: 'hash-1',
  createdAt: '2026-01-10T10:00:00Z',
  scrapeSessionId: null,
};

function runToggle(enabled: boolean) {
  return toggleDemoMode.mutationFn!(enabled, {} as never);
}

describe('toggleDemoMode', () => {
  afterEach(() => {
    clearTransactionEdits();
    vi.clearAllMocks();
  });

  it('waits for an in-flight transaction edit to finish before switching and clears cached versions', async () => {
    const saveAnswer = Promise.withResolvers<TransactionCommandResponse>();
    const calls: string[] = [];
    vi.mocked(http.post).mockImplementation((path) => {
      calls.push(path);
      if (path === '/transactions/1/commands') return saveAnswer.promise;
      return Promise.resolve({ success: true, demoMode: true } satisfies DemoToggleResponse);
    });

    editTransaction(tx, { category: 'dining' });
    const switching = runToggle(true);
    await Promise.resolve();
    expect(calls).toEqual(['/transactions/1/commands']);

    saveAnswer.resolve({
      transaction: { ...tx, resourceVersion: 5, category: 'dining' },
      commandId: 'cmd-1',
    });
    await expect(switching).resolves.toEqual({ success: true, demoMode: true });
    expect(calls).toEqual(['/transactions/1/commands', '/demo/toggle']);
    expect(hasPendingTransactionEdits()).toBe(false);

    // Next edit on id 1 in the swapped database starts from the new record's resourceVersion, not 5.
    const nextSave = Promise.withResolvers<TransactionCommandResponse>();
    vi.mocked(http.post).mockReturnValueOnce(nextSave.promise);
    editTransaction({ ...tx, resourceVersion: 1 }, { note: 'demo note' });
    expect(vi.mocked(http.post).mock.lastCall?.[1]).toMatchObject({ expectedVersion: 1 });
  });

  it('refuses to switch while a failed transaction edit is unsent', async () => {
    vi.mocked(http.post).mockRejectedValueOnce(new ApiError(400, { error: 'Invalid category' }));

    editTransaction(tx, { category: 'bad' });
    await expect(runToggle(false)).rejects.toThrow(/unsaved transaction edits/i);
    expect(vi.mocked(http.post)).toHaveBeenCalledTimes(1);
    expect(hasPendingTransactionEdits()).toBe(true);
  });
});
