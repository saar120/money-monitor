import type { Page } from '@playwright/test';
import type { ReviewDriver } from '../contract/review.ts';
import type { ShellDriver } from '../contract/shell.ts';
import { clean, parseAmount, textOf, whileShown } from '../text.ts';
import { choose } from './controls.ts';

export function vueReview(page: Page, shell: ShellDriver): ReviewDriver {
  const review = page.locator('.review-page');
  const card = review.locator('.review-inspector');
  const category = card.getByRole('combobox', { name: 'Category' });
  const owner = card.getByRole('combobox', { name: 'Owner' });
  const effectiveDate = card.locator('input[type="date"]');
  const included = card.getByRole('switch');
  const confirm = card.locator('.review-confirm');
  const pagination = review.locator('.review-pagination');

  return {
    async open(transactionId) {
      await shell.visit(`/insights${transactionId ? `?transactionId=${transactionId}` : ''}`);
      await page.locator('.review-page[aria-busy="false"]').waitFor();
    },
    async queue() {
      const rows = await review
        .locator('.review-list tbody tr')
        .evaluateAll((items) =>
          items.map((item) => [
            item.querySelector('.review-row-open bdi')?.textContent ?? '',
            item.querySelector('.review-amount')?.textContent ?? '',
          ]),
        );
      return rows.map(([description, amount]) => ({
        description: clean(description!),
        amount: parseAmount(amount!),
      }));
    },
    async progress() {
      const numbers = (await textOf(review.locator('.review-toolbar'))).match(/\d+/g) ?? [];
      const [waiting = 0, reviewed = 0, skipped = 0] = numbers.map(Number);
      return { waiting, reviewed, skipped };
    },
    async page() {
      const [label] = await pagination
        .locator('span')
        .evaluateAll((spans) => spans.map((span) => span.textContent ?? ''));
      const match = label?.match(/(\d+)\D+(\d+)/);
      return match ? { current: Number(match[1]), total: Number(match[2]) } : null;
    },
    nextPage: () => pagination.getByRole('button', { name: 'Next', exact: true }).click(),
    previousPage: () => pagination.getByRole('button', { name: 'Previous', exact: true }).click(),
    async current() {
      return whileShown(card, async () => {
        return {
          description: await textOf(card.locator('h4 bdi')),
          amount: parseAmount(await textOf(card.locator('.review-detail-amount'))),
          reason: await textOf(card.locator('.review-reason')),
          category: await textOf(category),
          suggestions: (await card.locator('.review-suggestions button').allInnerTexts()).map(
            clean,
          ),
          owner: await textOf(owner),
          effectiveDate: await effectiveDate.inputValue(),
          included: await included.isChecked(),
          ready: await confirm.isEnabled(),
        };
      });
    },
    select: (description) =>
      review.locator('.review-row-open', { hasText: description }).first().click(),

    async choose(choices) {
      if (choices.category !== undefined) await choose(page, category, choices.category);
      if (choices.owner !== undefined) await choose(page, owner, choices.owner);
      if (choices.effectiveDate !== undefined) await effectiveDate.fill(choices.effectiveDate);
      if (choices.included !== undefined) await included.setChecked(choices.included);
    },
    confirm: () => confirm.click(),
    acceptSuggestion: (label) =>
      card.locator('.review-suggestions').getByRole('button', { name: label, exact: true }).click(),
    skip: () => card.getByRole('button', { name: 'Skip', exact: true }).click(),
    reviewSkipped: () => review.getByRole('button', { name: 'Review skipped' }).click(),
    undo: () => review.getByRole('button', { name: 'Undo', exact: true }).click(),

    allDone: async () =>
      (await review.locator('.review-empty', { hasText: 'All caught up' }).count()) > 0,
    failed: async () => (await review.getByRole('alert').count()) > 0,
    recover: () => review.getByRole('alert').getByRole('button').click(),
  };
}
