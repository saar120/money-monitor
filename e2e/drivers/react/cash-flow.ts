import type { Page } from '@playwright/test';
import type { CashFlowDriver } from '../contract/cash-flow.ts';
import type { ShellDriver } from '../contract/shell.ts';
import { controls } from './explore.ts';
export function reactCashFlow(page: Page, shell: ShellDriver): CashFlowDriver {
  return {
    ...controls(page),
    open: (month) => shell.visit(`/cash-flow${month ? `?month=${month}` : ''}`),
    months: () =>
      page.locator('[data-column]').evaluateAll((rows) =>
        rows.map((row) => ({
          month: row.getAttribute('data-column') ?? '',
          spent: Number(row.getAttribute('data-spent')),
          income: Number(row.getAttribute('data-income')),
        })),
      ),
    selected: () =>
      page.evaluate(() => {
        const root = document.querySelector<HTMLElement>('[data-period="cash"]');
        if (!root) return null;
        const { month = '', income, spent, left, change } = root.dataset;
        return {
          month,
          income: Number(income),
          spent: Number(spent),
          left: Number(left),
          change: change === undefined ? null : Number(change),
        };
      }),
    period: () =>
      page.locator('[data-total][data-average]').evaluate((row) => ({
        income: Number(row.getAttribute('data-income')),
        spent: Number(row.getAttribute('data-spent')),
        left: Number(row.getAttribute('data-total')),
        averageLeft: Number(row.getAttribute('data-average')),
      })),
    showsFlow: () => page.locator('#chart-cashflow [data-flow]').isVisible(),
  };
}
