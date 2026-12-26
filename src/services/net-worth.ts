import { eq, and, lt } from 'drizzle-orm';
import { db } from '../db/connection.js';
import {
  accounts,
  assets,
  holdings,
  liabilities,
  accountBalanceHistory,
  assetSnapshots,
} from '../db/schema.js';
import { getExchangeRates, convertToIls } from './exchange-rates.js';
import { computeHoldingValues, assetValueWithFallback } from './assets.js';
import type {
  NetWorth,
  NetWorthChangeItem,
  NetWorthChanges,
  NetWorthHistory,
} from '../shared/api/net-worth.js';
import { todayInIsrael } from '../shared/dates.js';

function round2(n: number): number {
  const rounded = Math.round(n * 100) / 100;
  return Object.is(rounded, -0) ? 0 : rounded;
}

// ── Date Points ──

function generateDatePoints(startDate: string, endDate: string, granularity: string): string[] {
  const dates: string[] = [];
  const start = new Date(startDate + 'T00:00:00');
  const end = new Date(endDate + 'T00:00:00');

  if (granularity === 'monthly') {
    const cursor = new Date(start.getFullYear(), start.getMonth(), 1);
    while (cursor <= end) {
      const y = cursor.getFullYear();
      const m = String(cursor.getMonth() + 1).padStart(2, '0');
      dates.push(`${y}-${m}-01`);
      cursor.setMonth(cursor.getMonth() + 1);
    }
  } else if (granularity === 'weekly') {
    const cursor = new Date(start);
    const dayOfWeek = cursor.getDay();
    const daysToMonday = dayOfWeek === 0 ? 1 : dayOfWeek === 1 ? 0 : 8 - dayOfWeek;
    cursor.setDate(cursor.getDate() + daysToMonday);
    while (cursor <= end) {
      const y = cursor.getFullYear();
      const m = String(cursor.getMonth() + 1).padStart(2, '0');
      const d = String(cursor.getDate()).padStart(2, '0');
      dates.push(`${y}-${m}-${d}`);
      cursor.setDate(cursor.getDate() + 7);
    }
  } else {
    const cursor = new Date(start);
    while (cursor <= end) {
      const y = cursor.getFullYear();
      const m = String(cursor.getMonth() + 1).padStart(2, '0');
      const d = String(cursor.getDate()).padStart(2, '0');
      dates.push(`${y}-${m}-${d}`);
      cursor.setDate(cursor.getDate() + 1);
    }
  }

  return dates;
}

// ── Current Net Worth ──

export async function getNetWorth(): Promise<NetWorth> {
  const { rates, stale: ratesStale } = await getExchangeRates();

  // 1. Bank accounts
  const bankRows = db
    .select()
    .from(accounts)
    .where(and(eq(accounts.accountType, 'bank'), eq(accounts.isActive, true)))
    .all();

  const banks = bankRows.map((b) => ({
    id: b.id,
    name: b.displayName,
    balance: b.balance ?? 0,
    balanceIls: round2(b.balance ?? 0),
  }));
  const banksTotal = round2(banks.reduce((sum, b) => sum + b.balanceIls, 0));

  // 2. Assets with holdings
  const assetRows = db.select().from(assets).where(eq(assets.isActive, true)).all();

  const assetsResult: {
    id: number;
    name: string;
    type: string;
    currency: string;
    liquidity: string;
    totalValueIls: number;
    holdings: { name: string; currency: string; valueIls: number }[];
  }[] = [];

  let assetsTotal = 0;
  let liquidAssetsTotal = 0;

  for (const asset of assetRows) {
    const holdingRows = db.select().from(holdings).where(eq(holdings.assetId, asset.id)).all();
    const holdingResults: { name: string; currency: string; valueIls: number }[] = [];
    let assetValueIls = 0;

    for (const h of holdingRows) {
      const computed = computeHoldingValues(h, rates);
      assetValueIls += computed.currentValueIls;
      holdingResults.push({
        name: h.name,
        currency: h.currency,
        valueIls: computed.currentValueIls,
      });
    }

    assetValueIls = round2(assetValueWithFallback(asset.id, holdingRows, rates, assetValueIls));
    assetsResult.push({
      id: asset.id,
      name: asset.name,
      type: asset.type,
      currency: asset.currency,
      liquidity: asset.liquidity,
      totalValueIls: assetValueIls,
      holdings: holdingResults,
    });

    assetsTotal += assetValueIls;
    if (asset.liquidity === 'liquid') liquidAssetsTotal += assetValueIls;
  }

  assetsTotal = round2(assetsTotal);

  // 3. Liabilities
  const liabilityRows = db.select().from(liabilities).where(eq(liabilities.isActive, true)).all();
  const liabilitiesResult = liabilityRows.map((l) => ({
    id: l.id,
    name: l.name,
    currentBalanceIls: round2(convertToIls(l.currentBalance, l.currency, rates)),
  }));
  const liabilitiesTotal = round2(
    liabilitiesResult.reduce((sum, l) => sum + l.currentBalanceIls, 0),
  );

  const total = round2(banksTotal + assetsTotal - liabilitiesTotal);
  const liquidTotal = round2(banksTotal + liquidAssetsTotal - liabilitiesTotal);

  return {
    total,
    liquidTotal,
    banks,
    banksTotal,
    assets: assetsResult,
    assetsTotal,
    liabilities: liabilitiesResult,
    liabilitiesTotal,
    exchangeRates: rates,
    ratesStale,
    calculatedAt: new Date().toISOString(),
  };
}

interface NetWorthItem extends Pick<NetWorthChangeItem, 'kind' | 'id' | 'name' | 'type'> {
  liquid: boolean;
  start: string | null;
  valueOn(date: string): number;
}

async function netWorthItems(today: string): Promise<NetWorthItem[]> {
  const live = await getNetWorth();
  const items: NetWorthItem[] = [];
  type RecordValue = { date: string; value: number };
  function append(
    item: Omit<NetWorthItem, 'start' | 'valueOn'>,
    records: RecordValue[],
    value: number,
  ) {
    records.push({ date: today, value });
    items.push({
      ...item,
      start: records.find((record) => record.value !== 0)?.date ?? null,
      valueOn: (date) => records.findLast((record) => record.date <= date)?.value ?? 0,
    });
  }

  const balances = db
    .select({
      id: accountBalanceHistory.accountId,
      date: accountBalanceHistory.date,
      value: accountBalanceHistory.balance,
    })
    .from(accountBalanceHistory)
    .where(lt(accountBalanceHistory.date, today))
    .orderBy(accountBalanceHistory.date)
    .all();
  const snapshots = db
    .select({
      id: assetSnapshots.assetId,
      date: assetSnapshots.date,
      value: assetSnapshots.totalValueIls,
    })
    .from(assetSnapshots)
    .where(lt(assetSnapshots.date, today))
    .orderBy(assetSnapshots.date)
    .all();

  function group(rows: { id: number; date: string; value: number | null }[]) {
    const byId = new Map<number, RecordValue[]>();
    for (const { id, date, value } of rows) {
      const records = byId.get(id) ?? [];
      records.push({ date, value: round2(value ?? 0) });
      byId.set(id, records);
    }
    return byId;
  }
  const bankRecords = group(balances);
  const assetRecords = group(snapshots);
  for (const { id, name, balanceIls } of live.banks) {
    append(
      { kind: 'account', id, name, type: 'bank', liquid: true },
      bankRecords.get(id) ?? [],
      balanceIls,
    );
  }
  for (const { id, name, type, liquidity, totalValueIls } of live.assets) {
    append(
      { kind: 'asset', id, name, type, liquid: liquidity === 'liquid' },
      assetRecords.get(id) ?? [],
      totalValueIls,
    );
  }
  const loans = db
    .select({ id: liabilities.id, type: liabilities.type, startDate: liabilities.startDate })
    .from(liabilities)
    .where(eq(liabilities.isActive, true))
    .all();
  for (const { id, name, currentBalanceIls } of live.liabilities) {
    const loan = loans.find((row) => row.id === id);
    if (!loan) continue;
    const date = loan.startDate ?? '';
    const value = round2(-currentBalanceIls);
    append(
      { kind: 'liability', id, name, type: loan.type, liquid: true },
      date < today ? [{ date, value }] : [],
      value,
    );
  }
  return items;
}

function added(item: NetWorthItem, from: string, to: string) {
  return item.start !== null && item.start > from && item.start <= to
    ? item.valueOn(item.start)
    : 0;
}

export async function getNetWorthHistory(opts: {
  startDate?: string;
  endDate?: string;
  granularity?: 'daily' | 'weekly' | 'monthly';
}): Promise<NetWorthHistory | { error: string }> {
  const today = todayInIsrael();
  const endDate = opts.endDate && opts.endDate < today ? opts.endDate : today;
  const startDate =
    opts.startDate ??
    (() => {
      const d = new Date();
      d.setFullYear(d.getFullYear() - 1);
      return d.toLocaleDateString('en-CA', { timeZone: 'Asia/Jerusalem' });
    })();

  if (startDate > endDate) return { series: [] };
  const granularity = opts.granularity ?? 'monthly';
  const datePoints = generateDatePoints(startDate, endDate, granularity);
  if (endDate === today) {
    if (granularity === 'monthly') datePoints.splice(-1, 1, today);
    if (granularity === 'weekly' && datePoints.at(-1) !== today) datePoints.push(today);
  }

  if (granularity === 'monthly' && datePoints.at(-1) !== endDate) datePoints.push(endDate);
  if (datePoints.length > 1000) {
    return { error: 'Date range too large for selected granularity (max 1000 points)' };
  }
  if (datePoints.length === 0) return { series: [] };
  const items = await netWorthItems(today);
  const earliest = items
    .flatMap((item) => (item.kind !== 'liability' && item.start ? [item.start] : []))
    .sort()[0];
  const dates = datePoints.filter((date) => !earliest || date >= earliest);
  const series = dates.map((date, index) => {
    const previous = dates[index - 1] ?? date;
    const values = { account: 0, asset: 0, liability: 0 };
    let liquidTotal = 0;
    let totalAdded = 0;
    let liquidAdded = 0;
    for (const item of items) {
      const value = item.valueOn(date);
      const initial = added(item, previous, date);
      values[item.kind] += value;
      totalAdded += initial;
      if (item.liquid) {
        liquidTotal += value;
        liquidAdded += initial;
      }
    }
    return {
      date,
      banks: round2(values.account),
      assets: round2(values.asset),
      liabilities: round2(-values.liability),
      total: round2(values.account + values.asset + values.liability),
      liquidTotal: round2(liquidTotal),
      added: round2(totalAdded),
      liquidAdded: round2(liquidAdded),
    };
  });
  return { series };
}

// ── Net Worth Changes ──

export async function getNetWorthChanges(opts: {
  from: string;
  to: string;
}): Promise<NetWorthChanges | { error: string }> {
  const { from, to } = opts;
  if (from > to) {
    return { error: 'from must be on or before to' };
  }

  const items: NetWorthChangeItem[] = [];
  for (const item of await netWorthItems(todayInIsrael())) {
    const initial = added(item, from, to);
    const change = round2(item.valueOn(to) - item.valueOn(from) - initial);
    if (change === 0 && initial === 0) continue;
    const { kind, id, name, type } = item;
    items.push({ kind, id, name, type, change, added: initial });
  }
  const magnitude = (item: NetWorthChangeItem) =>
    Math.max(Math.abs(item.change), Math.abs(item.added));
  items.sort((a, b) => magnitude(b) - magnitude(a) || a.kind.localeCompare(b.kind) || a.id - b.id);
  const total = round2(items.reduce((sum, item) => sum + item.change, 0));
  const totalAdded = round2(items.reduce((sum, item) => sum + item.added, 0));
  return { from, to, total, added: totalAdded, items };
}
