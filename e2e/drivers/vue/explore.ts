import type { Page } from '@playwright/test';
import type { ExploreDriver } from '../contract/explore.ts';
import type { ShellDriver } from '../contract/shell.ts';
import { clean, optionalText, parseAmount } from '../text.ts';

export function vueExplore(page: Page, shell: ShellDriver): ExploreDriver {
  const link = (className: string, text: string) =>
    page.locator(className).filter({ hasText: text }).first();
  const historyMonth = (month: string) => page.locator(`.category-history [title^="${month}"]`);
  const failure = page.locator('.ledger-notice[role="alert"]');

  return {
    open: (month) => shell.visit(`/explore${month ? `?month=${month}` : ''}`),
    async overview() {
      const raw = await page.evaluate(() => {
        const root = document.querySelector('.explore-page[aria-busy="false"]');
        const spent = root?.querySelector('.explore-summary .rolling-amount');
        if (!root || !spent) return null;
        const text = (element: Element | null, selector: string) =>
          element?.querySelector(selector)?.textContent ?? '';
        const change = root.querySelector('.explore-change');
        return {
          month: document.querySelector<HTMLInputElement>('.month-stepper-input')!.value,
          spent: spent.getAttribute('aria-label')!,
          categories: [...root.querySelectorAll('.explore-row')].map((row) => ({
            name: text(row, '.explore-row-title'),
            amount: text(row, 'strong'),
          })),
          largestChange: change && {
            name: text(change, 'strong'),
            change: text(change, 'span:last-child'),
          },
          recentMonths: [...root.querySelectorAll<HTMLAnchorElement>('.monthly-row')].map(
            (row) => ({
              month: new URL(row.href).searchParams.get('month')!,
              amount: text(row, 'strong'),
            }),
          ),
        };
      });
      return (
        raw && {
          ...raw,
          spent: parseAmount(raw.spent),
          categories: raw.categories.map(listed),
          largestChange: raw.largestChange && {
            name: clean(raw.largestChange.name),
            change: changeOf(raw.largestChange.change),
          },
          recentMonths: raw.recentMonths.map(({ month, amount }) => ({
            month,
            amount: netSpending(amount),
          })),
        }
      );
    },
    async category() {
      const raw = await page.evaluate(() => {
        const root = document.querySelector('.category-detail-page');
        const amount = root?.querySelector('.category-detail-hero .rolling-amount');
        if (!root || !amount) return null;
        const text = (element: Element, selector: string) =>
          element.querySelector(selector)?.textContent ?? '';
        return {
          month: document.querySelector<HTMLInputElement>('.month-stepper-input')!.value,
          name: text(root, '.home-head h1'),
          amount: amount.getAttribute('aria-label')!,
          change: text(root, '.category-detail-hero small'),
          history: [...root.querySelectorAll('.category-history button')].map((button) => ({
            month: button.getAttribute('title')!.slice(0, 7),
            amount: text(button, '.category-history-value'),
          })),
          recent: [...root.querySelectorAll('.merchant-transactions .explore-row')].map((row) => ({
            name: text(row, '.explore-row-title'),
            amount: text(row, 'strong'),
          })),
          merchants: [...root.querySelectorAll('.category-merchant-row')].map((row) => ({
            name: text(row, 'bdi'),
            amount: text(row, 'strong'),
          })),
        };
      });
      return (
        raw && {
          month: raw.month,
          name: clean(raw.name),
          amount: netSpending(raw.amount),
          change: changeOf(raw.change),
          history: raw.history.map(({ month, amount }) => ({ month, amount: netSpending(amount) })),
          recent: raw.recent.map(listedTransaction),
          merchants: raw.merchants.map(({ name, amount }) => ({
            name: clean(name),
            amount: netSpending(amount),
          })),
        }
      );
    },
    async merchant() {
      const raw = await page.evaluate(() => {
        const root = document.querySelector('.merchant-detail-page');
        const change = root?.querySelector('.merchant-hero small');
        if (!root || !change) return null;
        const text = (element: Element, selector: string) =>
          element.querySelector(selector)?.textContent ?? '';
        return {
          month: document.querySelector<HTMLInputElement>('.month-stepper-input')!.value,
          name: text(root, '.home-head h1'),
          amount: text(root, '.merchant-hero > strong'),
          change: change.textContent ?? '',
          transactions: [...root.querySelectorAll('.explore-row')].map((row) => ({
            name: text(row, '.explore-row-title'),
            amount: text(row, 'strong'),
          })),
        };
      });
      return (
        raw && {
          month: raw.month,
          name: clean(raw.name),
          amount: netSpending(raw.amount),
          change: changeOf(raw.change),
          transactions: raw.transactions.map(listedTransaction),
        }
      );
    },

    previousMonth: () => page.locator('.month-stepper').getByLabel('Previous').click(),
    openCategory: (name) => link('.explore-page .explore-row', name).click(),
    openLargestChange: () => page.locator('.explore-change').click(),
    openMerchant: (name) => link('.category-merchant-row', name).click(),
    openTransaction: (description) =>
      link('.merchant-transactions .explore-row', description).click(),
    openAllTransactions: () => page.locator('.category-detail-hero a').click(),
    up: () => page.locator('.detail-back').click(),

    showHistory: (months) =>
      page
        .locator('.category-detail-page .comparison-range')
        .getByRole('button', { name: months === 12 ? '1Y' : `${months}M` })
        .click(),
    openHistoryMonth: (month) => historyMonth(month).click(),

    openComparison: () => link('.explore-switcher a', 'Monthly spending').click(),
    openCashFlow: () => link('.explore-switcher a', 'Cash flow').click(),

    loadError: () => optionalText(failure),
    retryLoading: () => failure.getByRole('button').click(),
  };
}

/** Totals of spending: unsigned when money went out, with a minus when more came back. */
function netSpending(text: string): number {
  return 0 - parseAmount(text);
}

/** Rows: unsigned when money went out, with a plus when it came in. */
function listed({ name, amount }: { name: string; amount: string }) {
  const value = parseAmount(amount);
  return { name: clean(name), amount: amount.includes('+') ? value : 0 - value };
}

function listedTransaction(row: { name: string; amount: string }) {
  const { name, amount } = listed(row);
  return { description: name, amount };
}

/** Reads `₪12.00 more than last month`; no amount means nothing changed. */
function changeOf(text: string): number {
  if (!/\d/.test(text)) return 0;
  return text.includes('less') ? 0 - parseAmount(text) : parseAmount(text);
}
