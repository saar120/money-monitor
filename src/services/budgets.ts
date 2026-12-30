import { completedAndIncluded } from './transactions.js';
import { and, eq, gte, lte, sql, inArray } from 'drizzle-orm';
import { db } from '../db/connection.js';
import { budgets, transactions } from '../db/schema.js';
import type { Budget, BudgetProgress, TransferBudgetInput } from '../shared/api/budgets.js';
import { SHEKEL_CURRENCIES } from '../shared/currency.js';
import { todayInIsrael } from '../shared/dates.js';

const round2 = (n: number): number => Math.round(n * 100) / 100;

// ── Helpers ──

function parseCategoryNames(raw: string): string[] {
  try {
    return JSON.parse(raw) as string[];
  } catch {
    return [];
  }
}

function toBudgetResponse(row: typeof budgets.$inferSelect): Budget {
  return {
    ...row,
    period: row.period === 'yearly' ? 'yearly' : 'monthly',
    categoryNames: parseCategoryNames(row.categoryNames),
  };
}

// ── Reads ──

export function listBudgets(includeInactive = false) {
  const rows = includeInactive
    ? db.select().from(budgets).all()
    : db.select().from(budgets).where(eq(budgets.isActive, true)).all();
  return rows.map(toBudgetResponse);
}

export function getBudget(id: number) {
  const row = db.select().from(budgets).where(eq(budgets.id, id)).get();
  if (!row) return null;
  return toBudgetResponse(row);
}

// ── Writes ──

export function createBudget(data: {
  name: string;
  amount: number;
  period?: string;
  categoryNames: string[];
  alertThreshold?: number;
  alertEnabled?: boolean;
  color?: string;
}) {
  const [created] = db
    .insert(budgets)
    .values({
      name: data.name,
      amount: data.amount,
      period: data.period ?? 'monthly',
      categoryNames: JSON.stringify(data.categoryNames),
      alertThreshold: data.alertThreshold ?? 80,
      alertEnabled: data.alertEnabled ?? true,
      color: data.color,
    })
    .returning()
    .all();
  return { ok: true as const, budget: toBudgetResponse(created) };
}

export function updateBudget(
  id: number,
  data: {
    name?: string;
    amount?: number;
    period?: string;
    categoryNames?: string[];
    alertThreshold?: number;
    alertEnabled?: boolean;
    color?: string | null;
    isActive?: boolean;
  },
) {
  const existing = db.select().from(budgets).where(eq(budgets.id, id)).get();
  if (!existing) return { ok: false as const, error: 'Budget not found', status: 404 };

  const updates: Record<string, unknown> = {};
  if (data.name !== undefined) updates.name = data.name;
  if (data.amount !== undefined) updates.amount = data.amount;
  if (data.period !== undefined) updates.period = data.period;
  if (data.categoryNames !== undefined) updates.categoryNames = JSON.stringify(data.categoryNames);
  if (data.alertThreshold !== undefined) updates.alertThreshold = data.alertThreshold;
  if (data.alertEnabled !== undefined) updates.alertEnabled = data.alertEnabled;
  if (data.color !== undefined) updates.color = data.color;
  if (data.isActive !== undefined) updates.isActive = data.isActive;

  const [updated] = db.update(budgets).set(updates).where(eq(budgets.id, id)).returning().all();
  return { ok: true as const, budget: toBudgetResponse(updated) };
}

export function deleteBudget(id: number) {
  const existing = db.select({ id: budgets.id }).from(budgets).where(eq(budgets.id, id)).get();
  if (!existing) return { ok: false as const, error: 'Budget not found', status: 404 };
  db.delete(budgets).where(eq(budgets.id, id)).run();
  return { ok: true as const };
}

type TransferBudgetResult =
  | { ok: true; from: Budget; to: Budget }
  | {
      ok: false;
      error: string;
      status: 400 | 404 | 409;
      current?: { from: Budget; to: Budget };
    };

export function transferBudget(data: TransferBudgetInput): TransferBudgetResult {
  if (data.fromId === data.toId) {
    return { ok: false, error: 'Cannot transfer within the same budget', status: 400 };
  }

  return db.transaction((tx) => {
    const fromRow = tx.select().from(budgets).where(eq(budgets.id, data.fromId)).get();
    const toRow = tx.select().from(budgets).where(eq(budgets.id, data.toId)).get();
    if (!fromRow || !toRow) {
      return { ok: false as const, error: 'Budget not found', status: 404 };
    }
    if (!fromRow.isActive || !toRow.isActive) {
      return { ok: false as const, error: 'Both budgets must be active', status: 400 };
    }
    if (fromRow.period !== toRow.period) {
      return { ok: false as const, error: 'Budgets must have the same period', status: 400 };
    }

    const fromMatches =
      fromRow.amount === data.fromAmount || round2(fromRow.amount) === data.fromAmount;
    const toMatches = toRow.amount === data.toAmount || round2(toRow.amount) === data.toAmount;
    if (!fromMatches || !toMatches) {
      return {
        ok: false as const,
        error: 'Budget limit has changed since it was loaded',
        status: 409,
        current: { from: toBudgetResponse(fromRow), to: toBudgetResponse(toRow) },
      };
    }

    const nextFromAmount = round2(fromRow.amount - data.amount);
    if (nextFromAmount <= 0) {
      return {
        ok: false as const,
        error: 'Source budget limit must remain greater than zero',
        status: 400,
      };
    }
    const nextToAmount = round2(toRow.amount + data.amount);

    const [updatedFrom] = tx
      .update(budgets)
      .set({ amount: nextFromAmount })
      .where(eq(budgets.id, data.fromId))
      .returning()
      .all();
    const [updatedTo] = tx
      .update(budgets)
      .set({ amount: nextToAmount })
      .where(eq(budgets.id, data.toId))
      .returning()
      .all();

    return {
      ok: true as const,
      from: toBudgetResponse(updatedFrom),
      to: toBudgetResponse(updatedTo),
    };
  });
}

// ── Progress ──

function getBudgetDateRange(
  period: string,
  referenceDate?: string,
): { startDate: string; endDate: string } {
  const today = todayInIsrael();
  const ref = referenceDate ?? today;
  const [y, m] = ref.split('-').map(Number);

  if (period === 'yearly') {
    // A selected past month shows year-to-date progress through that month.
    const selectedMonthEnd = `${y}-${String(m).padStart(2, '0')}-${String(new Date(y, m, 0).getDate()).padStart(2, '0')}`;
    const endDate = referenceDate
      ? y > Number(today.slice(0, 4)) || selectedMonthEnd < today
        ? selectedMonthEnd
        : today
      : today;
    return { startDate: `${y}-01-01`, endDate };
  }
  // monthly
  const lastDay = new Date(y, m, 0).getDate();
  const monthStr = String(m).padStart(2, '0');
  const isCurrent =
    y === parseInt(today.split('-')[0], 10) && m === parseInt(today.split('-')[1], 10);
  const endDate = isCurrent ? today : `${y}-${monthStr}-${String(lastDay).padStart(2, '0')}`;
  return { startDate: `${y}-${monthStr}-01`, endDate };
}

function getMonthNumber(referenceDate?: string): number {
  const ref = referenceDate ?? todayInIsrael();
  return parseInt(ref.split('-')[1], 10);
}

export function getBudgetProgress(budgetId: number, monthlyView = false, referenceDate?: string) {
  const budget = getBudget(budgetId);
  if (!budget) return null;

  const { startDate, endDate } = getBudgetDateRange(budget.period, referenceDate);
  const categoryNames = budget.categoryNames;

  if (categoryNames.length === 0) {
    return buildProgressResult(budget, 0, [], startDate, endDate, monthlyView);
  }

  // Total spent (expenses only — negative chargedAmount)
  const spentRow = db
    .select({
      total: sql<number>`SUM(ABS(${transactions.chargedAmount}))`.as('total'),
    })
    .from(transactions)
    .where(
      and(
        inArray(transactions.category, categoryNames),
        gte(transactions.reportingDate, startDate),
        lte(transactions.reportingDate, endDate),
        completedAndIncluded,
        inArray(transactions.chargedCurrency, [...SHEKEL_CURRENCIES]),
        sql`${transactions.chargedAmount} < 0`,
      ),
    )
    .get();

  const spent = spentRow?.total ?? 0;

  // Monthly breakdown for yearly budgets
  let monthlyBreakdown: Array<{ month: string; spent: number }> = [];
  if (budget.period === 'yearly' && monthlyView) {
    monthlyBreakdown = db
      .select({
        month: sql<string>`strftime('%Y-%m', ${transactions.reportingDate})`.as('month'),
        spent: sql<number>`SUM(ABS(${transactions.chargedAmount}))`.as('spent'),
      })
      .from(transactions)
      .where(
        and(
          inArray(transactions.category, categoryNames),
          gte(transactions.reportingDate, startDate),
          lte(transactions.reportingDate, endDate),
          completedAndIncluded,
          inArray(transactions.chargedCurrency, [...SHEKEL_CURRENCIES]),
          sql`${transactions.chargedAmount} < 0`,
        ),
      )
      .groupBy(sql`strftime('%Y-%m', ${transactions.reportingDate})`)
      .orderBy(sql`month asc`)
      .all();
  }

  return buildProgressResult(
    budget,
    spent,
    monthlyBreakdown,
    startDate,
    endDate,
    monthlyView,
    referenceDate,
  );
}

function buildProgressResult(
  budget: Budget,
  spent: number,
  monthlyBreakdown: Array<{ month: string; spent: number }>,
  startDate: string,
  endDate: string,
  monthlyView: boolean,
  referenceDate?: string,
): BudgetProgress {
  const percentage = budget.amount > 0 ? round2((spent / budget.amount) * 100) : 0;
  const remaining = round2(budget.amount - spent);
  const isOverBudget = spent > budget.amount;
  const isAlertTriggered = budget.alertEnabled && percentage >= budget.alertThreshold;

  const result: BudgetProgress = {
    budget,
    spent: round2(spent),
    remaining,
    percentage,
    isOverBudget,
    isAlertTriggered,
    period: { startDate, endDate },
  };

  if (budget.period === 'yearly' && monthlyView) {
    const monthlyBudget = round2(budget.amount / 12);
    const currentMonth = getMonthNumber(referenceDate);
    const expectedSpentByNow = round2(monthlyBudget * currentMonth);

    result.monthlyView = {
      monthlyBudget,
      currentMonth,
      expectedSpentByNow,
      isOnTrack: spent <= expectedSpentByNow,
      breakdown: monthlyBreakdown.map((m) => ({
        ...m,
        spent: round2(m.spent),
        budgeted: monthlyBudget,
        percentage: round2((m.spent / monthlyBudget) * 100),
      })),
    };
  }

  return result;
}

export function getAllBudgetProgress(
  monthlyView = false,
  referenceDate?: string,
): BudgetProgress[] {
  const allBudgets = listBudgets(false);
  return allBudgets
    .map((b) => getBudgetProgress(b.id, monthlyView, referenceDate))
    .filter((progress): progress is BudgetProgress => progress !== null);
}
