import type { Page } from '@playwright/test';
import type { HomeDriver, HomeFigures } from '../contract/home.ts';
import type { ShellDriver } from '../contract/shell.ts';
import { clean, optionalText, parseAmount } from '../text.ts';
import { choose } from './controls.ts';

export function vueHome(page: Page, shell: ShellDriver): HomeDriver {
  const home = page.locator('.home-page');
  const links: Record<keyof HomeFigures, string> = {
    spending: '.home-summary-value',
    income: '.metric.income',
    cashFlow: '.metric:not(.income):not(.wealth)',
    netWorth: '.metric.wealth',
  };
  const attentionRow = (href: string) => home.locator(`.attention-row[href^="${href}"]`);
  const resolutions = {
    review: home.locator('.home-review-action'),
    budgets: attentionRow('/budgets'),
    staleAccounts: attentionRow('/accounts'),
    sinceLastVisit: attentionRow('/transactions'),
  };

  return {
    async open(query = {}) {
      const search = new URLSearchParams(query).toString();
      await shell.visit(`/${search ? `?${search}` : ''}`);
      await page.locator('.home-page[aria-busy="false"]').waitFor();
    },
    month: () => page.locator('.month-stepper-input').inputValue(),
    previousMonth: () => page.locator('.month-stepper').getByLabel('Previous').click(),
    showOwner: (owner) =>
      choose(page, page.locator('.toolbar-controls').getByRole('combobox'), owner),

    async figures() {
      const texts = await home.evaluate((element, selectors) => {
        const read = (selector: string) => {
          const link = element.querySelector(selector);
          // Animated digits are separate elements; their label holds the whole amount.
          const amount = link?.querySelector('[aria-label]')?.getAttribute('aria-label');
          return amount ?? link?.querySelector('strong')?.textContent ?? '';
        };
        return Object.entries(selectors).map(([name, selector]) => [name, read(selector)] as const);
      }, links);
      const amounts = texts.map(([name, text]) => [
        name,
        /\d/.test(text) ? parseAmount(text) : null,
      ]);
      return Object.fromEntries(amounts) as HomeFigures;
    },
    async comparedWithLastMonth() {
      const text = await optionalText(home.locator('.home-comparison'));
      if (text === null) return null;
      if (!/\d/.test(text)) return 0;
      return parseAmount(text) * (/ more /.test(text) ? 1 : -1);
    },
    async topCategories() {
      const rows = await home
        .locator('.category-ledger-row')
        .evaluateAll((items) =>
          items.map((item) => [
            item.querySelector('.category-row-content > span')?.textContent ?? '',
            item.querySelector('strong')?.textContent ?? '',
          ]),
        );
      return rows.map(([category, amount]) => ({
        category: clean(category!),
        amount: parseAmount(amount!),
      }));
    },
    async recentTransactions() {
      const rows = await home
        .locator('.recent-activity-row')
        .evaluateAll((items) =>
          items.map((item) => [
            item.querySelector('.recent-merchant')?.textContent ?? '',
            item.querySelector('.recent-amount')?.textContent ?? '',
          ]),
        );
      return rows.map(([description, amount]) => ({
        description: clean(description!),
        amount: parseAmount(amount!),
      }));
    },
    async attention() {
      const raw = await home.evaluate((element) => {
        const text = (selector: string) => element.querySelector(selector)?.textContent ?? '';
        return {
          heading: text('.home-attention h2'),
          budgets: text('.attention-row[href^="/budgets"] small'),
          stale: text('.attention-row[href^="/accounts"] strong'),
          since: text('.attention-row[href^="/transactions"] small'),
          incomplete: element.querySelector('.home-attention .home-unavailable') !== null,
        };
      });
      const [added, spent] = clean(raw.since).split('·');
      return {
        toReview: Number.parseInt(raw.heading, 10) || 0,
        budgets: raw.budgets ? clean(raw.budgets).split(', ') : [],
        staleAccounts: Number.parseInt(raw.stale, 10) || 0,
        sinceLastVisit: spent
          ? { transactions: Number.parseInt(added!, 10), spent: parseAmount(spent) }
          : null,
        incomplete: raw.incomplete,
      };
    },
    async spendingByDay(day) {
      const chart = home.getByRole('slider');
      await chart.press('Home');
      for (let current = 1; current < day; current++) await chart.press('ArrowRight');
      const [, amount] = (await chart.getAttribute('aria-valuetext'))!.split(': ');
      await chart.press('Escape');
      return parseAmount(amount!);
    },

    async budgetPace() {
      const content = home.locator('.home-budget-content');
      if ((await content.count()) === 0) return null;
      const [percent, planned, remaining] = await content.evaluate((el) => [
        el.querySelector('strong')?.textContent ?? '',
        el.querySelector(':scope > span:first-of-type')?.textContent ?? '',
        el.querySelector(':scope > span:last-of-type')?.textContent ?? '',
      ]);
      return {
        percent: Number.parseInt(percent!, 10),
        planned: parseAmount(planned!),
        remaining: parseAmount(remaining!),
      };
    },
    async leftInBudgets() {
      return (await this.budgetPace())?.remaining ?? null;
    },
    // The Vue Home has no such figure.
    stillComing: async () => null,
    openBudgets: () => home.locator('.home-budget-section a[href^="/budgets"]').click(),

    openFigure: (figure) => home.locator(links[figure]).click(),
    openCategory: (category) => home.locator('.category-ledger-row', { hasText: category }).click(),
    openRecentTransaction: (description) =>
      home.locator('.recent-activity-row', { hasText: description }).first().click(),
    resolve: (matter) => resolutions[matter].click(),
    reviewTransaction: (description) =>
      attentionRow('/insights').filter({ hasText: description }).first().click(),

    failedToLoad: async () => (await home.locator('.ledger-notice').count()) > 0,
    retryLoading: () => home.locator('.ledger-notice').getByRole('button').click(),

    asksForFirstAccount: async () => (await home.locator('a[href^="/accounts?add"]').count()) > 0,
    addFirstAccount: () => home.locator('a[href^="/accounts?add"]').click(),
  };
}
