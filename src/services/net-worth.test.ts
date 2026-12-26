import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { createTestDb, type TestDb } from '../__tests__/helpers/db.js';
import { accountBalanceHistory, assetSnapshots } from '../db/schema.js';
import {
  insertAccount,
  insertLiability,
  insertAsset,
  insertHolding,
} from '../__tests__/helpers/fixtures.js';

let testDb: TestDb;

vi.mock('../db/connection.js', () => ({
  get db() {
    return testDb.db;
  },
  get sqlite() {
    return testDb.sqlite;
  },
  isDemoMode: () => false,
  closeAll: () => {},
}));

vi.mock('./exchange-rates.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./exchange-rates.js')>();
  return {
    ...actual,
    getExchangeRates: vi.fn().mockResolvedValue({
      rates: { ILS: 1, USD: 3.6, EUR: 3.9 },
      stale: false,
      fetchedAt: new Date().toISOString(),
    }),
  };
});

const { getNetWorth, getNetWorthChanges, getNetWorthHistory } = await import('./net-worth.js');

describe('net-worth service', () => {
  beforeEach(() => {
    testDb = createTestDb();
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-06-04T12:00:00Z'));
  });

  afterEach(() => {
    vi.useRealTimers();
    testDb.close();
  });

  // ── getNetWorthHistory date points ──

  it('keeps the requested month end', async () => {
    const result = await getNetWorthHistory({ startDate: '2025-08-01', endDate: '2025-09-30' });
    expect('series' in result && result.series.at(-1)?.date).toBe('2025-09-30');
  });
  it('preserves the last known value of $10,000 offline without recording an unknown value', async () => {
    const { getExchangeRates } = await import('./exchange-rates.js');
    const { updateHolding } = await import('./assets.js');
    const asset = insertAsset(testDb.db);
    const holding = insertHolding(testDb.db, asset.id, {
      currency: 'USD',
      quantity: 100,
      lastPrice: 100,
    });
    testDb.db
      .insert(assetSnapshots)
      .values({ assetId: asset.id, date: '2026-06-01', totalValueIls: 36000 })
      .run();
    const offline = { rates: { ILS: 1 }, stale: true, fetchedAt: '' };
    vi.mocked(getExchangeRates)
      .mockResolvedValueOnce(offline)
      .mockResolvedValueOnce(offline)
      .mockResolvedValueOnce(offline)
      .mockResolvedValueOnce(offline);
    await updateHolding(holding.id, { lastPrice: 100 });
    expect.soft(testDb.db.select().from(assetSnapshots).all()).toHaveLength(1);
    expect.soft((await getNetWorth()).total).toBe(36000);
    const history = await getNetWorthHistory({ startDate: '2026-06-01', granularity: 'daily' });
    expect('series' in history && history.series.at(-1)?.total).toBe(36000);
  });
  it('requires a price for another 100 fund units', async () => {
    const { createMovement } = await import('./assets.js');
    const asset = insertAsset(testDb.db);
    const holding = insertHolding(testDb.db, asset.id, {
      type: 'fund_units',
      quantity: 100,
      lastPrice: 50,
      costBasis: 5000,
    });
    expect(
      await createMovement(asset.id, {
        holdingId: holding.id,
        type: 'buy',
        date: '2026-06-04',
        quantity: 100,
        currency: 'ILS',
      }),
    ).toMatchObject({ ok: false, status: 400 });
  });
  describe('getNetWorthHistory', () => {
    it.each([
      [
        'monthly',
        '2026-01-01',
        '2026-04-01',
        ['2026-01-01', '2026-02-01', '2026-03-01', '2026-04-01'],
      ],
      [
        'daily',
        '2026-01-01',
        '2026-01-05',
        ['2026-01-01', '2026-01-02', '2026-01-03', '2026-01-04', '2026-01-05'],
      ],
      [
        'weekly',
        '2026-01-01',
        '2026-01-31',
        ['2026-01-05', '2026-01-12', '2026-01-19', '2026-01-26'],
      ],
      ['monthly', '2026-12-01', '2026-01-01', []],
      ['daily', '2026-01-15', '2026-01-15', ['2026-01-15']],
      [
        'monthly',
        '2025-11-01',
        '2026-02-01',
        ['2025-11-01', '2025-12-01', '2026-01-01', '2026-02-01'],
      ],
    ] as const)(
      'generates %s date points for %s..%s',
      async (granularity, startDate, endDate, expected) => {
        const result = await getNetWorthHistory({ startDate, endDate, granularity });
        expect('error' in result).toBe(false);
        if ('error' in result) return;
        expect(result.series.map((p) => p.date)).toEqual(expected);
      },
    );
  });

  it('reconciles changes and first values across adjacent days through live balances', async () => {
    const dates = ['2026-06-01', '2026-06-02', '2026-06-03', '2026-06-04'];
    const bank = insertAccount(testDb.db, { accountType: 'bank', balance: 101.23 });
    testDb.db
      .insert(accountBalanceHistory)
      .values([
        { accountId: bank.id, date: dates[0], balance: 100 },
        { accountId: bank.id, date: dates[2], balance: 98.99 },
        { accountId: bank.id, date: dates[3], balance: 999 },
      ])
      .run();
    const fund = insertAsset(testDb.db, { name: 'Fund', liquidity: 'locked' });
    const dollars = insertAsset(testDb.db, {
      name: 'Dollars',
      currency: 'USD',
      liquidity: 'liquid',
    });
    insertHolding(testDb.db, fund.id, { type: 'cash', currency: 'ILS', quantity: 43.21 });
    insertHolding(testDb.db, dollars.id, { type: 'cash', currency: 'USD', quantity: 12.37 });
    testDb.db
      .insert(assetSnapshots)
      .values([
        { assetId: fund.id, date: dates[0], totalValueIls: 0 },
        { assetId: fund.id, date: dates[1], totalValueIls: 40.25 },
        { assetId: fund.id, date: dates[2], totalValueIls: 41.01 },
        { assetId: dollars.id, date: dates[0], totalValueIls: 42.01 },
      ])
      .run();
    insertLiability(testDb.db, {
      name: 'Loan',
      startDate: dates[2],
      currentBalance: 10.1,
      currency: 'ILS',
    });
    const history = await getNetWorthHistory({ startDate: '2026-05-01', granularity: 'daily' });
    if ('error' in history) throw new Error(history.error);
    const { series } = history;
    expect(series.map((point) => point.date)).toEqual(dates);
    expect(series[3].total).toBe((await getNetWorth()).total);
    expect(series[3].total).toBe(178.87);
    expect(series.map((point) => point.added)).toEqual([0, 40.25, -10.1, 0]);
    expect(series.map((point) => point.liquidAdded)).toEqual([0, 0, -10.1, 0]);
    const agorot = (amount: number) => Math.round(amount * 100);
    async function stretch(start: number, end: number) {
      const result = await getNetWorthChanges({ from: dates[start], to: dates[end] });
      if ('error' in result) throw new Error(result.error);
      expect(agorot(result.total) + agorot(result.added)).toBe(
        agorot(series[end].total) - agorot(series[start].total),
      );
      return result;
    }
    const whole = await stretch(0, 3);
    expect(whole.items).toContainEqual(
      expect.objectContaining({ name: 'Fund', added: 40.25, change: 2.96 }),
    );
    const parts = [await stretch(0, 1), await stretch(1, 2), await stretch(2, 3)];
    for (const key of ['total', 'added'] as const) {
      expect(parts.reduce((sum, part) => sum + agorot(part[key]), 0)).toBe(agorot(whole[key]));
    }
  });

  it('keeps undated debt throughout history without adding it', async () => {
    insertLiability(testDb.db, {
      name: 'Loan',
      startDate: null,
      currentBalance: 25,
      currency: 'ILS',
    });
    const history = await getNetWorthHistory({ startDate: '2026-05-01' });
    if ('error' in history) throw new Error(history.error);
    expect(history.series.map(({ date, total, added }) => [date, total, added])).toEqual([
      ['2026-05-01', -25, 0],
      ['2026-06-04', -25, 0],
    ]);
    expect(await getNetWorthChanges({ from: '2026-05-01', to: '2026-06-04' })).toMatchObject({
      items: [],
      added: 0,
      total: 0,
    });
  });

  it('ends weekly and monthly history today even for a bank without records', async () => {
    insertAccount(testDb.db, { accountType: 'bank', balance: 32 });
    for (const granularity of ['weekly', 'monthly'] as const) {
      expect(
        await getNetWorthHistory({ startDate: '2026-05-01', endDate: '2026-07-01', granularity }),
      ).toEqual({ series: [expect.objectContaining({ date: '2026-06-04', total: 32, added: 0 })] });
    }
    expect(await getNetWorthHistory({ startDate: '2026-06-05' })).toEqual({ series: [] });
    vi.setSystemTime(new Date('2026-07-01T12:00:00Z'));
    expect(await getNetWorthHistory({ startDate: '2026-07-01' })).toEqual({
      series: [expect.objectContaining({ date: '2026-07-01' })],
    });
  });

  // ── getNetWorth ──

  describe('getNetWorth', () => {
    it('returns zero totals with empty DB', async () => {
      const result = await getNetWorth();
      expect(result.total).toBe(0);
      expect(result.liquidTotal).toBe(0);
      expect(result.banksTotal).toBe(0);
      expect(result.assetsTotal).toBe(0);
      expect(result.liabilitiesTotal).toBe(0);
      expect(result.banks).toHaveLength(0);
      expect(result.assets).toHaveLength(0);
      expect(result.liabilities).toHaveLength(0);
      expect(result.calculatedAt).toBeDefined();
    });

    it('sums bank balances', async () => {
      insertAccount(testDb.db, {
        displayName: 'Bank A',
        accountType: 'bank',
        balance: 10000,
        isActive: true,
      });
      insertAccount(testDb.db, {
        displayName: 'Bank B',
        accountType: 'bank',
        balance: 20000,
        isActive: true,
      });

      const result = await getNetWorth();
      expect(result.banksTotal).toBe(30000);
      expect(result.banks).toHaveLength(2);
      expect(result.total).toBe(30000);
    });

    it('excludes inactive bank accounts', async () => {
      insertAccount(testDb.db, {
        displayName: 'Active Bank',
        accountType: 'bank',
        balance: 10000,
        isActive: true,
      });
      insertAccount(testDb.db, {
        displayName: 'Inactive Bank',
        accountType: 'bank',
        balance: 50000,
        isActive: false,
      });

      const result = await getNetWorth();
      expect(result.banksTotal).toBe(10000);
      expect(result.banks).toHaveLength(1);
    });

    it('excludes credit card accounts from bank totals', async () => {
      insertAccount(testDb.db, {
        displayName: 'Bank',
        accountType: 'bank',
        balance: 10000,
        isActive: true,
      });
      insertAccount(testDb.db, {
        displayName: 'Credit Card',
        accountType: 'credit_card',
        companyId: 'max',
        balance: -5000,
        isActive: true,
      });

      const result = await getNetWorth();
      expect(result.banksTotal).toBe(10000);
      expect(result.banks).toHaveLength(1);
    });

    it('subtracts liabilities from total', async () => {
      insertAccount(testDb.db, {
        displayName: 'Bank',
        accountType: 'bank',
        balance: 100000,
        isActive: true,
      });
      insertLiability(testDb.db, {
        name: 'Mortgage',
        currency: 'ILS',
        currentBalance: 40000,
        isActive: true,
      });

      const result = await getNetWorth();
      expect(result.banksTotal).toBe(100000);
      expect(result.liabilitiesTotal).toBe(40000);
      expect(result.total).toBe(60000); // 100000 - 40000
    });

    it('converts liability currency to ILS', async () => {
      insertLiability(testDb.db, {
        name: 'USD Loan',
        currency: 'USD',
        currentBalance: 1000,
        isActive: true,
      });

      const result = await getNetWorth();
      expect(result.liabilitiesTotal).toBe(3600); // 1000 * 3.6
    });

    it('excludes inactive liabilities', async () => {
      insertLiability(testDb.db, {
        name: 'Active',
        currency: 'ILS',
        currentBalance: 10000,
        isActive: true,
      });
      insertLiability(testDb.db, {
        name: 'Inactive',
        currency: 'ILS',
        currentBalance: 50000,
        isActive: false,
      });

      const result = await getNetWorth();
      expect(result.liabilitiesTotal).toBe(10000);
      expect(result.liabilities).toHaveLength(1);
    });

    it('handles bank with null balance', async () => {
      insertAccount(testDb.db, {
        displayName: 'No Balance',
        accountType: 'bank',
        balance: null,
        isActive: true,
      });

      const result = await getNetWorth();
      expect(result.banksTotal).toBe(0);
      expect(result.banks[0].balance).toBe(0);
    });

    it('excludes inactive assets', async () => {
      insertAsset(testDb.db, { name: 'Active Asset', isActive: true });
      insertAsset(testDb.db, { name: 'Inactive Asset', isActive: false });

      const result = await getNetWorth();
      expect(result.assets).toHaveLength(1);
      expect(result.assets[0].name).toBe('Active Asset');
    });

    it('values legacy property holdings by quantity times price', async () => {
      const property = insertAsset(testDb.db, { name: 'Property', type: 'real_estate' });
      insertHolding(testDb.db, property.id, {
        name: 'Property value',
        type: 'property',
        quantity: 1,
        lastPrice: 1150000,
      });

      const result = await getNetWorth();
      expect(result.assetsTotal).toBe(1150000);
      expect(result.total).toBe(1150000);
    });
  });

  // ── getNetWorthChanges ──

  describe('getNetWorthChanges', () => {
    it('computes deltas, marks items without pre-from history as added, and handles stretch edges', async () => {
      const existingBank = insertAccount(testDb.db, {
        displayName: 'Checking',
        accountType: 'bank',
        isActive: true,
      });
      const addedBank = insertAccount(testDb.db, {
        displayName: 'New Savings',
        accountType: 'bank',
        isActive: true,
      });
      const futureBank = insertAccount(testDb.db, {
        displayName: 'Future Bank',
        accountType: 'bank',
        isActive: true,
      });
      const inactiveBank = insertAccount(testDb.db, {
        displayName: 'Closed Bank',
        accountType: 'bank',
        isActive: false,
      });
      const card = insertAccount(testDb.db, {
        displayName: 'Card',
        accountType: 'credit_card',
        companyId: 'max',
        isActive: true,
      });

      testDb.db
        .insert(accountBalanceHistory)
        .values([
          { accountId: existingBank.id, date: '2026-01-01', balance: 10000.1 },
          { accountId: existingBank.id, date: '2026-03-15', balance: 12500.35 },
          { accountId: existingBank.id, date: '2026-05-01', balance: 99999 },
          { accountId: addedBank.id, date: '2026-02-10', balance: 4000.05 },
          { accountId: futureBank.id, date: '2026-04-02', balance: 3000 },
          { accountId: inactiveBank.id, date: '2026-01-01', balance: 5000 },
          { accountId: inactiveBank.id, date: '2026-03-01', balance: 9000 },
          { accountId: card.id, date: '2026-02-01', balance: -2000 },
        ])
        .run();

      const existingAsset = insertAsset(testDb.db, {
        name: 'Brokerage',
        type: 'brokerage',
        isActive: true,
      });
      const addedAsset = insertAsset(testDb.db, {
        name: 'New Fund',
        type: 'fund',
        isActive: true,
      });
      const futureAsset = insertAsset(testDb.db, {
        name: 'After Stretch Asset',
        type: 'pension',
        isActive: true,
      });
      const hiddenAsset = insertAsset(testDb.db, {
        name: 'Hidden Asset',
        type: 'brokerage',
        isActive: false,
      });

      testDb.db
        .insert(assetSnapshots)
        .values([
          { assetId: existingAsset.id, date: '2025-12-20', totalValueIls: 50000 },
          { assetId: existingAsset.id, date: '2026-04-01', totalValueIls: 55250.55 },
          // Added asset only has a snapshot inside the stretch — must NOT invent a flat past
          { assetId: addedAsset.id, date: '2026-03-01', totalValueIls: 15000 },
          // Future asset only has a snapshot after `to` — must be omitted
          { assetId: futureAsset.id, date: '2026-04-02', totalValueIls: 20000 },
          { assetId: hiddenAsset.id, date: '2026-01-01', totalValueIls: 10000 },
          { assetId: hiddenAsset.id, date: '2026-03-01', totalValueIls: 25000 },
        ])
        .run();

      // Liabilities: only active ones with from < startDate <= to appear
      insertLiability(testDb.db, {
        name: 'Started Before',
        type: 'mortgage',
        currency: 'ILS',
        currentBalance: 100000,
        startDate: '2025-12-31',
      });
      insertLiability(testDb.db, {
        name: 'Started On From',
        type: 'loan',
        currency: 'ILS',
        currentBalance: 50000,
        startDate: '2026-01-01',
      });
      insertLiability(testDb.db, {
        name: 'No Start Date',
        type: 'loan',
        currency: 'ILS',
        currentBalance: 30000,
        startDate: null,
      });
      const newLoan = insertLiability(testDb.db, {
        name: 'USD Car Loan',
        type: 'loan',
        currency: 'USD',
        currentBalance: 1000,
        startDate: '2026-04-01', // on `to` edge: inside (from, to]
      });
      insertLiability(testDb.db, {
        name: 'Future Loan',
        type: 'loan',
        currency: 'ILS',
        currentBalance: 20000,
        startDate: '2026-04-02',
      });
      insertLiability(testDb.db, {
        name: 'Inactive Loan',
        type: 'loan',
        currency: 'ILS',
        currentBalance: 10000,
        startDate: '2026-02-01',
        isActive: false,
      });

      const result = await getNetWorthChanges({ from: '2026-01-01', to: '2026-04-01' });

      // The line on the chart moves by exactly what the rows under it add up to.
      const history = await getNetWorthHistory({ startDate: '2026-01-01', endDate: '2026-04-01' });
      if ('error' in history || 'error' in result) throw new Error('unexpected');
      const totals = history.series.map(({ total }) => total);
      expect(totals[totals.length - 1] - totals[0]).toBeCloseTo(result.total + result.added, 2);
      expect('error' in result).toBe(false);
      if ('error' in result) return;

      expect(result.from).toBe('2026-01-01');
      expect(result.to).toBe('2026-04-01');
      expect(result.items).toEqual([
        {
          kind: 'asset',
          id: addedAsset.id,
          name: 'New Fund',
          type: 'fund',
          change: 0,
          added: 15000,
        },
        {
          kind: 'asset',
          id: existingAsset.id,
          name: 'Brokerage',
          type: 'brokerage',
          change: 5250.55,
          added: 0,
        },
        {
          kind: 'account',
          id: addedBank.id,
          name: 'New Savings',
          type: 'bank',
          change: 0,
          added: 4000.05,
        },
        {
          kind: 'liability',
          id: newLoan.id,
          name: 'USD Car Loan',
          type: 'loan',
          change: 0,
          added: -3600,
        },
        {
          kind: 'account',
          id: existingBank.id,
          name: 'Checking',
          type: 'bank',
          change: 2500.25,
          added: 0,
        },
      ]);

      const sumOfItems =
        Math.round(result.items.reduce((sum, item) => sum + item.change, 0) * 100) / 100;
      expect(result.total).toBe(sumOfItems);
      expect(result.total).toBe(7750.8);
      expect(result.added).toBe(15400.05);
    });

    it('rejects from after to', async () => {
      const result = await getNetWorthChanges({ from: '2026-04-01', to: '2026-01-01' });
      expect('error' in result).toBe(true);
    });
  });
});
