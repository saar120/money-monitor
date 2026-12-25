import type { Page } from '@playwright/test';
import type { ActivityDriver } from '../contract/activity.ts';
import type { ShellDriver } from '../contract/shell.ts';
import { clean, optionalText, parseAmount, textOf, whileShown } from '../text.ts';
import { choose } from './controls.ts';

export function vueActivity(page: Page, shell: ShellDriver): ActivityDriver {
  const row = (description: string) =>
    page
      .locator('.proto-table tbody tr')
      .filter({ has: page.locator('.proto-merchant bdi', { hasText: description }) });
  const searchInput = page.getByLabel(/^Search all activity/);
  const popover = page.locator('.proto-filter-popover');
  const inspector = page.locator('.proto-inspector');
  const ledgerAlerts = page.locator('.proto-ledger-column > .proto-error');
  const loadAlert = ledgerAlerts.filter({ hasNot: page.locator('bdi') });
  const saveBanner = ledgerAlerts.filter({ has: page.locator('bdi') });
  const saveAlert = saveBanner.or(inspector.locator('.proto-error'));
  const field = (label: string) =>
    inspector.locator('label').filter({ has: page.locator(`span:text-is("${label}")`) });

  /** Runs `change` with the filter popover open, then closes it. */
  async function inFilters(change: () => Promise<void>) {
    await page.locator('.proto-filter-button').click();
    await change();
    await popover.getByRole('button', { name: 'Cancel' }).click();
    await popover.waitFor({ state: 'detached' });
  }

  return {
    async open(query = {}) {
      const search = new URLSearchParams(query).toString();
      await shell.visit(`/transactions${search ? `?${search}` : ''}`);
      await page.locator('.proto-shell[aria-busy="false"]').waitFor();
    },
    async rows() {
      const raw = await page.locator('.proto-table tbody tr').evaluateAll((rows) =>
        rows.map((item) => {
          const text = (selector: string) => item.querySelector(selector)?.textContent ?? '';
          return {
            description: text('.proto-merchant bdi'),
            amount: text('.proto-amount'),
            category: text('.proto-category [role="combobox"]'),
            needsReview: item.querySelector('.pending-review-dot') !== null,
            hasNote: item.querySelector('.proto-note-indicator') !== null,
          };
        }),
      );
      return raw.map((item) => ({
        ...item,
        description: clean(item.description),
        amount: parseAmount(item.amount),
        category: clean(item.category),
      }));
    },
    async count() {
      const [, total] = (
        await textOf(page.locator('.proto-shell[aria-busy="false"] .activity-table-footer'))
      ).match(/of (\d+)/)!;
      return Number(total);
    },
    async totals() {
      const currency = page
        .locator('.proto-shell[aria-busy="false"] .activity-total-currency')
        .first()
        .filter({ hasText: /\d/, hasNotText: '—' });
      while (true) {
        await currency.waitFor();
        const [income, spending] = await currency
          .locator('strong')
          .evaluateAll((cells) => cells.map((cell) => cell.textContent ?? ''));
        if (income && spending && /\d/.test(income) && /\d/.test(spending))
          return { income: parseAmount(income), spending: parseAmount(spending) };
      }
    },
    month: () => page.locator('.month-stepper-input').inputValue(),
    previousMonth: () => page.locator('.month-stepper').getByLabel('Previous').click(),
    search: (text) => searchInput.fill(text),
    searchFocused: () =>
      searchInput.evaluateAll((elements) =>
        elements.some((item) => item === document.activeElement),
      ),
    rowFocused: (description) =>
      // Closing details returns focus to the row itself.
      row(description)
        .or(row(description).locator('.proto-row-open'))
        .evaluateAll((elements) => elements.some((item) => item === document.activeElement)),
    filter: (filters) =>
      inFilters(async () => {
        const pick = (label: string, value: string | undefined) =>
          value === undefined
            ? undefined
            : choose(
                page,
                popover
                  .locator('label')
                  .filter({ has: page.locator(`span:text-is("${label}")`) })
                  .getByRole('combobox'),
                value,
              );
        await pick('Category', filters.category);
        await pick('Account', filters.account);
        await pick('Owner', filters.owner);
        await pick('Money direction', filters.direction);
        await pick('Include in reports', filters.inclusion);
        const [from, to] = [
          popover.locator('input[type="date"]').nth(0),
          popover.locator('input[type="date"]').nth(1),
        ];
        if (filters.from !== undefined) await from.fill(filters.from);
        if (filters.to !== undefined) await to.fill(filters.to);
        if (filters.needsReview !== undefined)
          await popover.getByRole('checkbox').setChecked(filters.needsReview);
      }),
    clearFilters: () => inFilters(() => popover.locator('.proto-clear').click()),
    sortBy: (column) => page.locator('.table-sort', { hasText: column }).click(),
    loadMore: () => page.locator('.proto-more').click(),
    retryLoading: () => loadAlert.first().getByRole('button').click(),
    loadError: () => optionalText(loadAlert),

    setCategory: (description, category) =>
      choose(page, row(description).first().locator('.proto-category [role="combobox"]'), category),

    async openTransaction(description) {
      await row(description).first().locator('.proto-row-open').click();
      await inspector.waitFor();
    },
    async details() {
      return whileShown(inspector, async () => {
        return {
          description: await textOf(inspector.locator('h3 bdi')),
          amount: parseAmount(await textOf(inspector.locator('.proto-detail-amount'))),
          needsReview: (await inspector.locator('.proto-review').count()) > 0,
          category: await textOf(field('Category').getByRole('combobox')),
          owner: await textOf(field('Owner').getByRole('combobox')),
          note: await field('Note').locator('textarea').inputValue(),
          effectiveDate: await field('Effective date').locator('input').inputValue(),
          included: (await inspector.getByRole('switch').getAttribute('aria-checked')) === 'true',
        };
      });
    },
    async closeDetails() {
      await inspector.locator('.proto-inspector-head button').click();
      await inspector.waitFor({ state: 'detached' });
    },
    async edit(changes) {
      if (changes.category !== undefined)
        await choose(page, field('Category').getByRole('combobox'), changes.category);
      if (changes.owner !== undefined)
        await choose(page, field('Owner').getByRole('combobox'), changes.owner);
      if (changes.included !== undefined)
        await inspector.getByRole('switch').setChecked(changes.included);
      if (changes.note !== undefined) {
        await field('Note').locator('textarea').fill(changes.note);
        await field('Note').locator('textarea').blur();
      }
      if (changes.effectiveDate !== undefined) {
        await field('Effective date').locator('input').fill(changes.effectiveDate);
        await inspector.locator('.proto-save').click();
      }
    },
    async draft(changes) {
      if (changes.note !== undefined) await field('Note').locator('textarea').fill(changes.note);
      if (changes.effectiveDate !== undefined)
        await field('Effective date').locator('input').fill(changes.effectiveDate);
    },
    async saveState() {
      if (await saveAlert.count()) return 'failed';
      return (await inspector.locator('.proto-saved').count()) ? 'saved' : 'none';
    },
    async failedSaves() {
      const names = await saveBanner.locator('bdi').allTextContents();
      return names.map(clean);
    },
    retrySave: (description) => {
      const alert = description
        ? saveBanner.filter({ has: page.locator('bdi', { hasText: description }) }).first()
        : saveAlert.first();
      return alert.getByRole('button').click();
    },
    discardSave: () => {
      throw new Error('Vue Activity does not support discarding failed edits');
    },
    confirmReview: () => inspector.getByRole('button', { name: 'Confirm review' }).click(),

    async select(...descriptions) {
      for (const description of descriptions) {
        const boxes = row(description).locator('.proto-row-checkbox');
        await boxes.first().waitFor();
        for (const box of await boxes.all()) await box.click();
      }
    },
    selectWithShift: (description) =>
      row(description)
        .first()
        .locator('.proto-row-checkbox')
        .click({ modifiers: ['Shift'] }),
    async selectedRows() {
      const names = await page
        .locator('.proto-table tbody tr')
        .evaluateAll((rows) =>
          rows
            .filter((item) => item.querySelector<HTMLInputElement>('.proto-row-checkbox')?.checked)
            .map((item) => item.querySelector('.proto-merchant bdi')?.textContent ?? ''),
        );
      return names.map(clean);
    },
    async selectedCount() {
      const summary = await optionalText(page.locator('.activity-selection-summary strong'));
      return summary ? Number.parseInt(summary, 10) : 0;
    },
    categorizeSelectedWithAi: () =>
      page.locator('.activity-selection-bar').getByRole('button', { name: /AI/ }).click(),
    setSelectedCategory: (category) =>
      choose(page, page.locator('.activity-bulk-category'), category),
    bulkMessage: () => optionalText(page.locator('.activity-bulk-banner span')),
  };
}
