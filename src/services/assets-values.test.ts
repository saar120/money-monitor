import { describe, expect, it, vi } from 'vitest';

import { createTestDb, type TestDb } from '../__tests__/helpers/db.js';
import { insertAsset } from '../__tests__/helpers/fixtures.js';
import { assetSnapshots, holdings } from '../db/schema.js';
import { todayInIsrael } from '../shared/dates.js';

let testDb: TestDb;
vi.mock('../db/connection.js', () => ({
  get db() {
    return testDb.db;
  },
  get sqlite() {
    return testDb.sqlite;
  },
}));
vi.mock('./exchange-rates.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./exchange-rates.js')>()),
  getExchangeRates: async () => ({ rates: { ILS: 1 } }),
}));

const { computeHoldingValues, createHolding, getSnapshots } = await import('./assets.js');
import type { HoldingRow } from './assets.js';

const coin: HoldingRow = {
  id: 1,
  resourceVersion: 1,
  assetId: 1,
  name: 'Sample coin',
  type: 'crypto',
  currency: 'BTC',
  quantity: 0.15,
  costBasis: 18_000,
  lastPrice: 220_000,
  lastPriceDate: '2026-10-01',
  notes: null,
  updatedAt: '2026-10-01',
};

describe('holding return currencies', () => {
  it('compares a coin value in ILS with its ILS cost basis when an exchange rate exists', () => {
    const holding = computeHoldingValues(coin, { ILS: 1, BTC: 220_000 });
    expect(holding.currentValueIls).toBe(33_000);
    expect(holding.gainLoss).toBe(15_000);
    expect(holding.gainLossPercent).toBeCloseTo(83.3333);
  });

  it('uses the manual ILS coin price when its ticker has no exchange rate', () => {
    const holding = computeHoldingValues({ ...coin, currency: 'SAMPLE' }, { ILS: 1 });
    expect(holding.currentValueIls).toBe(33_000);
    expect(holding.gainLoss).toBe(15_000);
  });

  it('keeps brokerage returns in the holding currency', () => {
    const holding = computeHoldingValues(
      { ...coin, type: 'stock', currency: 'USD', quantity: 10, costBasis: 800, lastPrice: 100 },
      { ILS: 1, USD: 3.5 },
    );
    expect(holding.currentValueIls).toBe(3_500);
    expect(holding.gainLoss).toBe(200);
    expect(holding.gainLossPercent).toBe(25);
  });
});

it('stores a manual coin price and replaces today’s snapshot with its live value', async () => {
  testDb = createTestDb();
  try {
    const asset = insertAsset(testDb.db, { name: 'Coins', type: 'crypto' });
    await createHolding(asset.id, {
      name: coin.name,
      type: 'crypto',
      currency: 'SAMPLE',
      quantity: 0.15,
      lastPrice: 220000,
    });
    expect(testDb.db.select().from(assetSnapshots).get()).toMatchObject({ totalValueIls: 33000 });
    testDb.db.update(holdings).set({ lastPrice: 240000 }).run();
    expect(await getSnapshots(asset.id)).toEqual([
      { date: todayInIsrael(), totalValue: 36000, totalValueIls: 36000 },
    ]);
  } finally {
    testDb.close();
  }
});
