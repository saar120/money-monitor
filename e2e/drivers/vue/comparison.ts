import type { Page } from '@playwright/test';
import type { ComparisonDriver } from '../contract/comparison.ts';
import type { ShellDriver } from '../contract/shell.ts';
import { clean, optionalText, parseAmount } from '../text.ts';

export function vueComparison(page: Page, shell: ShellDriver): ComparisonDriver {
  // Rows and bars on their way out stay in the page until their animation ends.
  const staying = ':not(.ledger-reflow-leave-active)';
  const bars = page.locator(`.comparison-bars button${staying}`);
  const row = page.locator(`.monthly-comparison-page .explore-row${staying}`);
  const failure = page.locator('.ledger-notice[role="alert"]');

  return {
    open: (month) => shell.visit(`/explore/monthly-comparison${month ? `?month=${month}` : ''}`),
    async months() {
      const labels = await bars.evaluateAll((items) =>
        items.map((item) => item.getAttribute('aria-label')!),
      );
      return labels.map((label) => ({
        month: label.slice(0, 7),
        spent: parseAmount(label.slice(8)),
      }));
    },
    showMonths: (count) =>
      page
        .getByRole('group', { name: 'Time range' })
        .getByRole('button', { name: count === 12 ? '1Y' : `${count}M` })
        .click(),
    selectMonth: (month) => page.locator(`.comparison-bars [data-month="${month}"]`).click(),
    async selected() {
      const raw = await page.evaluate((visible) => {
        const root = document.querySelector('.monthly-comparison-page');
        const bar = root?.querySelector<HTMLElement>('.comparison-bars [aria-pressed="true"]');
        const rows = [...(root?.querySelectorAll(`.explore-row${visible}`) ?? [])];
        // Only the breakdown tells a month that is loading from a month without spending.
        if (!root || !bar || (!rows.length && !root.querySelector('.ledger-empty'))) return null;
        return {
          month: bar.dataset.month!,
          spent: root
            .querySelector('.comparison-total .rolling-amount')!
            .getAttribute('aria-label')!,
          categories: rows.map((item) => ({
            name: item.querySelector('.explore-row-title')!.textContent!,
            amount: item.querySelector('strong')!.textContent!,
          })),
        };
      }, staying);
      return (
        raw && {
          month: raw.month,
          spent: parseAmount(raw.spent),
          categories: raw.categories.map(({ name, amount }) => ({
            name: clean(name),
            amount: amount.includes('+') ? parseAmount(amount) : 0 - parseAmount(amount),
          })),
        }
      );
    },
    openCategory: (name) => row.filter({ hasText: name }).first().click(),
    up: () => page.locator('.detail-back').click(),

    loadError: () => optionalText(failure),
    retryLoading: () => failure.getByRole('button').click(),
  };
}
