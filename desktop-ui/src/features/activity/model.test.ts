import type { Transaction } from '@/api/transactions';
import { describe, expect, it } from 'vitest';
import {
  activityMerchantKey,
  groupTransactionsByDay,
  merchantHistoryRange,
  summarizeMerchantHistory,
  sumSelectedByCurrency,
} from './model';

function tx(overrides: Partial<Transaction> = {}): Transaction {
  return {
    id: 1,
    accountId: 1,
    identifier: 1001,
    hash: 'hash-1',
    date: '2026-12-16T10:00:00Z',
    processedDate: '2026-12-16T10:00:00Z',
    effectiveDate: null,
    reportingDate: '2026-12-16',
    originalAmount: -100,
    originalCurrency: 'ILS',
    chargedAmount: -100,
    chargedCurrency: 'ILS',
    description: 'Wolt',
    memo: null,
    type: 'normal',
    status: 'completed',
    installmentNumber: null,
    installmentTotal: null,
    category: 'dining',
    categorySource: 'manual',
    categorySuggestions: null,
    confidence: 1,
    needsReview: false,
    reviewReason: null,
    note: null,
    ignored: false,
    inclusionSource: 'category',
    expenseOwnerType: 'shared',
    expenseOwnerMemberId: null,
    ownerSource: 'account',
    ownerConfidence: null,
    ownerReviewReason: null,
    meta: null,
    scrapeSessionId: null,
    resourceVersion: 1,
    createdAt: '2026-12-16T10:00:00Z',
    ...overrides,
  };
}

describe('groupTransactionsByDay', () => {
  it('labels Today, Yesterday, and older dates while summing counted rows per currency', () => {
    const groups = groupTransactionsByDay(
      [
        tx({ id: 1, reportingDate: '2026-12-16', chargedAmount: -412.6, description: 'Shufersal' }),
        tx({ id: 2, reportingDate: '2026-12-16', chargedAmount: -23.9, description: 'Spotify' }),
        tx({
          id: 3,
          reportingDate: '2026-12-15',
          chargedAmount: -148.5,
          description: 'Wolt',
        }),
        tx({
          id: 4,
          reportingDate: '2026-12-12',
          chargedAmount: -276,
          description: 'Tabo',
        }),
      ],
      '2026-12-16',
    );

    expect(groups.map((g) => ({ date: g.date, kind: g.kind, sums: g.sums }))).toEqual([
      { date: '2026-12-16', kind: 'today', sums: [{ currency: 'ILS', amount: -436.5 }] },
      { date: '2026-12-15', kind: 'yesterday', sums: [{ currency: 'ILS', amount: -148.5 }] },
      { date: '2026-12-12', kind: 'date', sums: [{ currency: 'ILS', amount: -276 }] },
    ]);
  });

  it('excludes left-out rows, nets refunds, and separates dollar charges on the same day', () => {
    const groups = groupTransactionsByDay(
      [
        tx({ id: 1, reportingDate: '2026-12-16', chargedAmount: -200, chargedCurrency: 'ILS' }),
        // Refund in shekels: offsets the day's ILS sum
        tx({ id: 2, reportingDate: '2026-12-16', chargedAmount: 45.5, chargedCurrency: 'ILS' }),
        // Left out of reports: stays in the group, must not enter the sum
        tx({
          id: 3,
          reportingDate: '2026-12-16',
          chargedAmount: -500,
          chargedCurrency: 'ILS',
          ignored: true,
        }),
        // Pending charge: stays in the group, must not enter the sum
        tx({
          id: 4,
          reportingDate: '2026-12-16',
          chargedAmount: -86,
          chargedCurrency: 'ILS',
          status: 'pending',
        }),
        // Dollar charge: kept in its own currency sum, never added to shekels
        tx({
          id: 5,
          reportingDate: '2026-12-16',
          chargedAmount: -61.4,
          chargedCurrency: 'USD',
          description: 'Amazon',
        }),
      ],
      '2026-12-16',
    );

    expect(groups).toHaveLength(1);
    expect(groups[0]!.transactions).toHaveLength(5);
    expect(groups[0]!.sums).toEqual([
      { currency: 'ILS', amount: -154.5 },
      { currency: 'USD', amount: -61.4 },
    ]);
  });

  it('omits currency sums on days where every transaction is excluded or pending', () => {
    const groups = groupTransactionsByDay(
      [
        tx({ id: 1, reportingDate: '2026-12-16', ignored: true }),
        tx({ id: 2, reportingDate: '2026-12-16', status: 'pending' }),
      ],
      '2026-12-16',
    );

    expect(groups).toHaveLength(1);
    expect(groups[0]!.sums).toEqual([]);
  });
});

describe('sumSelectedByCurrency', () => {
  it('sums selected rows per currency with ILS first', () => {
    expect(
      sumSelectedByCurrency([
        tx({ id: 1, chargedAmount: -20, chargedCurrency: 'USD' }),
        tx({ id: 2, chargedAmount: -148.5, chargedCurrency: 'ILS' }),
        tx({ id: 3, chargedAmount: -50.25, chargedCurrency: '₪' }),
        tx({ ignored: true }),
        tx({ status: 'pending' }),
      ]),
    ).toEqual([
      { currency: 'ILS', amount: -198.75 },
      { currency: 'USD', amount: -20 },
    ]);
  });
});

describe('summarizeMerchantHistory', () => {
  it('shows net spending when opened from a refund', () => {
    const refund = tx({ chargedAmount: 20 });
    const history = summarizeMerchantHistory(
      [refund, tx({ chargedAmount: -100, chargedCurrency: '₪' })],
      refund,
    );
    expect(history.maxAmount).toBe(80);
  });

  it('computes a 6-month range ending at the reporting month', () => {
    expect(merchantHistoryRange('2026-12-16')).toEqual({
      months: ['2026-07', '2026-08', '2026-09', '2026-10', '2026-11', '2026-12'],
      startDate: '2026-07-01',
      endDate: '2026-12-31',
    });
  });

  it('matches by normalized merchant key, ignores excluded rows and other currencies', () => {
    expect(activityMerchantKey('WOLT 16/12 #987654')).toBe(activityMerchantKey('wolt'));

    const target = tx({
      id: 10,
      description: 'Wolt 16/12',
      reportingDate: '2026-12-16',
      chargedAmount: -148.5,
      chargedCurrency: 'ILS',
    });
    const summary = summarizeMerchantHistory(
      [
        target,
        tx({
          id: 11,
          description: 'WOLT #123456',
          reportingDate: '2026-12-03',
          chargedAmount: -80,
        }),
        tx({ id: 12, description: 'Wolt', reportingDate: '2026-11-10', chargedAmount: -190 }),
        tx({ id: 13, description: 'Wolt', reportingDate: '2026-09-20', chargedAmount: -310 }),
        // Refund at Wolt in Sep reduces Sep net spend
        tx({ id: 14, description: 'Wolt', reportingDate: '2026-09-22', chargedAmount: 60 }),
        // Excluded row does not count
        tx({
          id: 15,
          description: 'Wolt',
          reportingDate: '2026-10-05',
          chargedAmount: -400,
          ignored: true,
        }),
        // Different merchant that matched search by substring does not count
        tx({
          id: 16,
          description: 'Wolt Market',
          reportingDate: '2026-10-05',
          chargedAmount: -220,
        }),
        // Different currency does not mix
        tx({
          id: 17,
          description: 'Wolt',
          reportingDate: '2026-08-05',
          chargedAmount: -30,
          chargedCurrency: 'USD',
        }),
      ],
      target,
    );

    expect(summary.totalCount).toBe(5);
    expect(summary.maxAmount).toBe(250);
    expect(summary.months).toEqual([
      { month: '2026-07', amount: 0, count: 0, current: false },
      { month: '2026-08', amount: 0, count: 0, current: false },
      { month: '2026-09', amount: 250, count: 2, current: false },
      { month: '2026-10', amount: 0, count: 0, current: false },
      { month: '2026-11', amount: 190, count: 1, current: false },
      { month: '2026-12', amount: 228.5, count: 2, current: true },
    ]);
  });
});
