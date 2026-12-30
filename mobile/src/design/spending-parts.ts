import { isShekel } from '../../../src/shared/currency.ts';

/**
 * Local mirror of `src/shared/spending.ts` using `.ts` relative imports so `mobile`'s
 * `node --experimental-strip-types --test` runner can execute without failing on
 * `src/shared/spending.ts`'s `./currency.js` runtime specifier.
 */
export interface SpendingParts {
  spent: number;
  income: number;
  categories: Array<{ category: string; amount: number }>;
  refunded: number;
}

export interface SpendingFlow {
  income: Array<{ category: string; amount: number }>;
  expenses: Array<{ category: string; amount: number }>;
  totalIncome: number;
  totalExpenses: number;
}

const round = (value: number) => Math.round(value * 100) / 100 + 0;
const isRefund = (category: string) => category !== 'income' && category !== 'uncategorized';

export function spendingParts(flow: SpendingFlow): SpendingParts {
  const amounts = new Map(flow.expenses.map(({ category, amount }) => [category, amount]));
  for (const { category, amount } of flow.income) {
    if (isRefund(category)) amounts.set(category, (amounts.get(category) ?? 0) - amount);
  }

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

export interface SpendingMovement {
  category: string | null;
  chargedAmount: number;
  chargedCurrency: string;
  ignored: boolean;
}

export function flowOf(transactions: readonly SpendingMovement[]): SpendingFlow {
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
