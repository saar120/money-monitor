import { describe, expect, it } from 'vitest';
import { flowOf, spendingParts } from './spending.js';

const row = (
  category: string | null,
  chargedAmount: number,
  ignored = false,
  chargedCurrency = 'ILS',
) => ({
  category,
  chargedAmount,
  chargedCurrency,
  ignored,
});
const parts = (...rows: ReturnType<typeof row>[]) => spendingParts(flowOf(rows));
const shown = ({ categories, refunded }: ReturnType<typeof spendingParts>) =>
  categories.reduce((sum, { amount }) => sum + Math.max(0, amount), refunded);

describe('spending parts', () => {
  it('adds up to the headline whatever came back', () => {
    const month = parts(
      row('shopping', -723.9),
      row('shopping', 30),
      row('groceries', -92.16),
      row('travel', -100),
      row('travel', 450),
      row('income', 18_500),
      row('income', -12.4),
      row(null, -18.9),
      row(null, 70),
      row('dining', -55, true),
      row('dining', -40, false, 'USD'),
    );

    expect(month.categories).toEqual([
      { category: 'shopping', amount: 693.9 },
      { category: 'groceries', amount: 92.16 },
      { category: 'uncategorized', amount: 18.9 },
      { category: 'income', amount: 12.4 },
      { category: 'travel', amount: -350 },
    ]);
    expect(month).toMatchObject({ spent: 947.36, income: 19_050, refunded: 130 });
    expect(shown(month)).toBeCloseTo(month.spent, 2);
  });

  it('has nothing refunded in a month without refunds, and nothing at all in an empty one', () => {
    expect(parts(row('groceries', -10.1), row('groceries', -20.2), row('fun', -0.3))).toEqual({
      spent: 30.6,
      income: 0,
      categories: [
        { category: 'groceries', amount: 30.3 },
        { category: 'fun', amount: 0.3 },
      ],
      refunded: 0,
    });
    expect(parts()).toEqual({ spent: 0, income: 0, categories: [], refunded: 0 });
  });
});
