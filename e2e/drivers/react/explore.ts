import type { Page } from '@playwright/test';
import type { ExploreDriver } from '../contract/explore.ts';
import type { ShellDriver } from '../contract/shell.ts';
import { optionalText } from '../text.ts';

export function controls(page: Page) {
  const failure = page.getByRole('alert');
  return {
    loadError: () => optionalText(failure),
    retryLoading: () => failure.getByRole('button').click(),
    showMonths: (count: 3 | 6 | 12) =>
      page.getByText(count === 12 ? '1Y' : `${count}M`, { exact: true }).click(),
    selectMonth: (month: string) => page.locator(`[data-column="${month}"]`).press('Enter'),
    openCategory: (name: string) =>
      page
        .locator('[data-category]')
        .filter({ has: page.getByText(name, { exact: true }) })
        .click(),
    up: () => page.locator('[data-views]').getByText('Categories', { exact: true }).click(),
  };
}
export function reactExplore(page: Page, shell: ShellDriver): ExploreDriver {
  const shared = controls(page);
  const detail = () =>
    page.evaluate(() => {
      const root = document.querySelector<HTMLElement>('[data-detail]');
      if (!root) return null;
      const { month = '', name = '', amount, change } = root.dataset;
      const transactions = [...root.querySelectorAll<HTMLElement>('[data-purchase]')].map(
        ({ dataset }) => ({ description: dataset.purchase ?? '', amount: Number(dataset.amount) }),
      );
      return {
        month,
        name,
        amount: Number(amount),
        change: Number(change),
        transactions,
        history: [...root.querySelectorAll<HTMLElement>('[data-history]')].map(({ dataset }) => ({
          month: dataset.history ?? '',
          amount: Number(dataset.amount),
        })),
        merchants: [...root.querySelectorAll<HTMLElement>('[data-merchant]')].map(
          ({ dataset }) => ({ name: dataset.merchant ?? '', amount: Number(dataset.amount) }),
        ),
        kind: root.dataset.detail,
      };
    });
  return {
    ...shared,
    open: (month) => shell.visit(`/explore${month ? `?month=${month}` : ''}`),
    overview: () =>
      page.evaluate(() => {
        const root = document.querySelector<HTMLElement>('[data-overview]');
        if (!root) return null;
        const chip = root.querySelector<HTMLElement>('[data-explore-largest-change]');
        return {
          month: root.dataset.overview ?? '',
          spent: Number(root.dataset.spent),
          categories: [...root.querySelectorAll<HTMLElement>('[data-category]')].map(
            ({ dataset }) => ({ name: dataset.category ?? '', amount: Number(dataset.amount) }),
          ),
          largestChange: chip
            ? { name: chip.dataset.exploreLargestChange ?? '', change: Number(chip.dataset.change) }
            : null,
          recentMonths: [...root.querySelectorAll<HTMLElement>('[data-recent]')]
            .reverse()
            .map(({ dataset }) => ({
              month: dataset.recent ?? '',
              amount: Number(dataset.amount),
            })),
        };
      }),
    async category() {
      const value = await detail();
      if (value?.kind !== 'category') return null;
      const { month, name, amount, change, transactions, merchants, history } = value;
      return { month, name, amount, change, recent: transactions, merchants, history };
    },
    async merchant() {
      const value = await detail();
      if (value?.kind !== 'merchant') return null;
      const { month, name, amount, change, transactions } = value;
      return { month, name, amount, change, transactions };
    },
    previousMonth: () => page.getByRole('button', { name: 'Previous month', exact: true }).click(),
    openLargestChange: () => page.locator('[data-explore-largest-change]').click(),
    openMerchant: (name) =>
      page
        .locator('[data-merchant]')
        .filter({ has: page.getByText(name, { exact: true }) })
        .click(),
    openTransaction: (description) =>
      page
        .locator('[data-purchase]')
        .filter({ has: page.getByText(description, { exact: true }) })
        .first()
        .click(),
    openAllTransactions: () => page.locator('[data-all]').click(),
    up: () => page.locator('[data-up]').click(),
    showHistory: shared.showMonths,
    openHistoryMonth: (month) => page.locator(`[data-history="${month}"]`).press('Enter'),
    openComparison: () =>
      page.locator('[data-views]').getByText('Monthly spending', { exact: true }).click(),
    openCashFlow: () =>
      page.locator('[data-views]').getByText('Cash flow', { exact: true }).click(),
  };
}
