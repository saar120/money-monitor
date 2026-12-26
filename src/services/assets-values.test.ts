import { describe, expect, it, vi } from 'vitest';

import { createTestDb, type TestDb } from '../__tests__/helpers/db.js';
import { insertAsset } from '../__tests__/helpers/fixtures.js';
import { assetMovements, assetSnapshots, holdings } from '../db/schema.js';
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

const { computeHoldingValues, createHolding, createMovement, deleteMovement, getSnapshots } =
  await import('./assets.js');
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

describe('undoing a sale', () => {
  async function buyThenSell(sold: number) {
    const asset = insertAsset(testDb.db, { name: 'Shares', type: 'brokerage' });
    const holding = testDb.db
      .insert(holdings)
      .values({
        assetId: asset.id,
        name: 'Sample share',
        type: 'stock',
        currency: 'ILS',
        quantity: 0,
        costBasis: 0,
      })
      .returning()
      .get();
    const trade = { holdingId: holding.id, currency: 'ILS' };
    await createMovement(asset.id, {
      ...trade,
      type: 'buy',
      date: '2026-09-01',
      quantity: 10,
      pricePerUnit: 80,
    });
    const sale = await createMovement(asset.id, {
      ...trade,
      type: 'sell',
      date: '2026-09-02',
      quantity: -sold,
      pricePerUnit: 100,
    });
    if (!sale.ok) throw new Error(sale.error);
    expect(sale.movement).not.toHaveProperty('removedCostBasis');
    expect(testDb.db.select().from(holdings).get()).toMatchObject({
      quantity: 10 - sold,
      costBasis: 800 - 80 * sold,
    });
    return sale.movement.id;
  }

  it.each([
    { sold: 10, kept: true, costBasis: 800 },
    { sold: 4, kept: true, costBasis: 800 },
    // Sales from before the cost was kept: a partial one is worked out, a whole one is unknown.
    { sold: 4, kept: false, costBasis: 800 },
    { sold: 10, kept: false, costBasis: 0 },
  ])('of $sold out of 10, cost kept: $kept', async ({ sold, kept, costBasis }) => {
    testDb = createTestDb();
    try {
      const saleId = await buyThenSell(sold);
      if (!kept) testDb.db.update(assetMovements).set({ removedCostBasis: null }).run();
      expect(await deleteMovement(saleId)).toEqual({ ok: true });
      expect(testDb.db.select().from(holdings).get()).toMatchObject({ quantity: 10, costBasis });
    } finally {
      testDb.close();
    }
  });
});
