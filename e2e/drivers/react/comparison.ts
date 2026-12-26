import type { Page } from '@playwright/test';
import type { ComparisonDriver } from '../contract/comparison.ts';
import type { ShellDriver } from '../contract/shell.ts';
import { controls } from './explore.ts';
export function reactComparison(page: Page, shell: ShellDriver): ComparisonDriver {
  return {
    ...controls(page),
    open: (month) => shell.visit(`/explore/monthly-comparison${month ? `?month=${month}` : ''}`),
    months: () =>
      page.locator('[data-column]').evaluateAll((rows) =>
        rows.map((row) => ({
          month: row.getAttribute('data-column') ?? '',
          spent: Number(row.getAttribute('data-spent')),
        })),
      ),
    selected: () =>
      page.evaluate(() => {
        const root = document.querySelector<HTMLElement>('[data-period="monthly"]');
        if (!root) return null;
        return {
          month: root.dataset.month ?? '',
          spent: Number(root.dataset.spent),
          categories: [...root.querySelectorAll<HTMLElement>('[data-category]')].map(
            ({ dataset }) => ({ name: dataset.category ?? '', amount: Number(dataset.amount) }),
          ),
        };
      }),
  };
}
