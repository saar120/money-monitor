import type { CashflowDetailData } from './api/summary.js';
import { isShekel } from './currency.js';

/** Shared by the desktop and the iPhone, so the parts of a month always add up to its headline. */
export interface SpendingParts {
  /** Every charge of the period, refunds not subtracted. The headline. */
  spent: number;
  income: number;
  /** Charges less refunds, most spent first. Below zero when more came back than was spent. */
  categories: Array<{ category: string; amount: number }>;
  /** The part of `spent` that refunds gave back: the headline less what the categories kept. */
  refunded: number;
}

type Flow = Pick<CashflowDetailData, 'income' | 'expenses' | 'totalIncome' | 'totalExpenses'>;

const round = (value: number) => Math.round(value * 100) / 100 + 0;

/** Money in is a refund only inside a spending category; elsewhere it is income. */
const isRefund = (category: string) => category !== 'income' && category !== 'uncategorized';

export function spendingParts(flow: Flow): SpendingParts {
  const amounts = new Map(flow.expenses.map(({ category, amount }) => [category, amount]));
  for (const { category, amount } of flow.income)
    if (isRefund(category)) amounts.set(category, (amounts.get(category) ?? 0) - amount);

  const categories = [...amounts]
    .map(([category, amount]) => ({ category, amount: round(amount) }))
    .filter(({ amount }) => amount !== 0)
    .sort((a, b) => b.amount - a.amount || a.category.localeCompare(b.category));
  const kept = categories.reduce((sum, { amount }) => sum + Math.max(0, amount), 0);
  const spent = round(flow.totalExpenses);
  return {
    spent,
    income: round(flow.totalIncome),
    categories,
    refunded: Math.max(0, round(spent - kept)),
  };
}

interface Movement {
  category: string | null;
  chargedAmount: number;
  chargedCurrency: string;
  ignored: boolean;
}

/** The same figures as the server's `cashflow-detail` summary, from transactions already at hand. */
export function flowOf(transactions: readonly Movement[]): Flow {
  const income = new Map<string, number>();
  const expenses = new Map<string, number>();
  for (const { category, chargedAmount, chargedCurrency, ignored } of transactions) {
    if (ignored || chargedAmount === 0 || !isShekel(chargedCurrency)) continue;
    const side = chargedAmount > 0 ? income : expenses;
    const key = category ?? 'uncategorized';
    side.set(key, (side.get(key) ?? 0) + Math.abs(chargedAmount));
  }
  const list = (side: Map<string, number>) =>
    [...side].map(([category, amount]) => ({ category, amount }));
  const total = (side: Map<string, number>) =>
    round([...side.values()].reduce((sum, amount) => sum + amount, 0));
  return {
    income: list(income),
    expenses: list(expenses),
    totalIncome: total(income),
    totalExpenses: total(expenses),
  };
}
