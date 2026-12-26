import type { Page } from '@playwright/test';
import type { ReviewDriver } from '../contract/review.ts';
import type { ShellDriver } from '../contract/shell.ts';
import { choose } from './controls.ts';
import { parseAmount, textOf, whileShown } from '../text.ts';
export function reactReview(page: Page, shell: ShellDriver): ReviewDriver {
  const root = page.locator('[data-review]');
  const card = root.locator('[data-review-card]');
  const rows = root.locator('aside [data-review-row]');
  const category = card.getByLabel('Category', { exact: true });
  const owner = card.getByLabel('Owner', { exact: true });
  const date = card.locator('input[type=date]');
  const reports = card.getByLabel('In reports', { exact: true });
  const confirm = card.locator('[data-confirm]');
  const failure = root.getByRole('alert');
  const button = (name: string) => root.getByRole('button', { name, exact: true });
  return {
    async open(id) {
      await shell.visit(`/insights${id ? `?transactionId=${id}` : ''}`);
      await page.locator('[data-review][aria-busy=false]').waitFor();
    },
    async queue() {
      const entries = await rows.evaluateAll((items) =>
        items.map((row) => ({
          description: row.querySelector('bdi')?.textContent ?? '',
          amount: row.querySelector('[data-amount] .sr-only')?.textContent ?? '',
        })),
      );
      return entries.map(({ description, amount }) => ({
        description,
        amount: parseAmount(amount),
      }));
    },
    progress: () =>
      root.evaluate((el) => ({
        waiting: Number(el.getAttribute('data-waiting')),
        reviewed: Number(el.getAttribute('data-reviewed')),
        skipped: Number(el.getAttribute('data-skipped')),
      })),
    page: async () => null,
    async nextPage() {
      throw new Error('React loads more while scrolling.');
    },
    async previousPage() {
      throw new Error('React loads more while scrolling.');
    },
    current: () =>
      whileShown(card, async () => ({
        description: await textOf(card.locator('h2 bdi')),
        amount: parseAmount((await card.locator('[data-amount] .sr-only').textContent()) ?? ''),
        reason: await textOf(card.locator('[data-reason]')),
        suggestions: await card.locator('[data-label]').allTextContents(),
        category: await textOf(category.locator('.truncate')),
        owner: await textOf(owner.locator('.truncate')),
        effectiveDate: await date.inputValue(),
        included: (await textOf(reports.locator('.truncate'))) === 'Included',
        ready: await confirm.isEnabled(),
      })),
    async select(description) {
      if (!(await rows.first().isVisible())) {
        await page.getByRole('button', { name: 'Queue', exact: true }).click();
        await page
          .getByRole('dialog')
          .locator('[data-review-row]')
          .filter({ hasText: description })
          .first()
          .click();
      } else await rows.filter({ hasText: description }).first().click();
    },
    async choose(choices) {
      if (choices.category !== undefined) await choose(page, category, choices.category);
      if (choices.owner !== undefined) await choose(page, owner, choices.owner);
      if (choices.effectiveDate !== undefined) await date.fill(choices.effectiveDate);
      if (choices.included !== undefined)
        await choose(page, reports, choices.included ? 'Included' : 'Excluded');
    },
    confirm: () => confirm.click(),
    acceptSuggestion: (label) => card.getByRole('button', { name: label, exact: true }).click(),
    skip: () => button('Skip').click(),
    reviewSkipped: () => button('Bring back').click(),
    undo: () => button('Undo').click(),
    allDone: () => root.getByText('All caught up', { exact: true }).isVisible(),
    failed: () => failure.isVisible(),
    recover: () => failure.getByRole('button').click(),
  };
}
