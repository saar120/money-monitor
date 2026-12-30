import type { Page } from '@playwright/test';
import type { ActivityDriver } from '../contract/activity.ts';
import type { ShellDriver } from '../contract/shell.ts';
import { clean, optionalText, parseAmount, textOf, whileShown } from '../text.ts';
import { choose } from './controls.ts';

export function reactActivity(page: Page, shell: ShellDriver): ActivityDriver {
  const main = page.getByRole('main');
  const searchInput = page.getByRole('searchbox', { name: 'Search all activity' });
  const row = (description: string) =>
    page
      .locator('li[data-transaction]')
      .filter({ has: page.locator('[data-row-open] bdi', { hasText: description }) });
  const filterButton = page.getByRole('button', { name: /^Filter/ });
  const popover = page.getByRole('dialog', { name: 'Filter' });
  const inspector = page.locator('[data-transaction-details]');
  const ledgerFooter = main.locator('footer span').first();
  const emptyState = main.locator('p:not(aside p)');
  const ledgerAlerts = page.locator('main [role="alert"]:not(aside [role="alert"])');
  const loadAlert = ledgerAlerts.filter({ hasNot: page.locator('bdi') });
  const saveAlert = ledgerAlerts.filter({ has: page.locator('bdi') });
  const notifications = page.getByRole('region', { name: 'Notifications' });

  /** Runs `change` with the filter popover open, then closes it. */
  async function inFilters(change: () => Promise<void>) {
    await filterButton.click();
    await popover.waitFor();
    await change();
    await page.keyboard.press('Escape');
    await popover.waitFor({ state: 'hidden' });
  }

  return {
    async open(query = {}) {
      const search = new URLSearchParams(query).toString();
      await shell.visit(`/transactions${search ? `?${search}` : ''}`);
      await main
        .locator('footer, [role="alert"]:not(aside [role="alert"]), p:not(aside p)')
        .first()
        .waitFor({ state: 'attached' });
    },
    async rows() {
      const raw = await page.locator('li[data-transaction]').evaluateAll((rows) =>
        rows.map((item) => {
          const text = (selector: string) => item.querySelector(selector)?.textContent ?? '';
          return {
            description: text('[data-row-open] bdi'),
            amount: text('[data-row-amount] .sr-only'),
            category: text('[role="combobox"]'),
            needsReview: item.querySelector('[role="img"]') !== null,
            hasNote: item.querySelector('[data-row-open] svg[aria-label="Note"]') !== null,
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
      const shown = await textOf(ledgerFooter.or(emptyState).first());
      return Number(shown.match(/of (\d+)/)?.[1] ?? 0);
    },
    async totals() {
      // In the header or in the rail, whichever the window shows.
      const total = async (kind: 'income' | 'spent') =>
        parseAmount(
          await textOf(
            page
              .locator(`[data-total="${kind} ILS"]`)
              .filter({ visible: true })
              .locator('.sr-only'),
          ),
        );
      return { income: await total('income'), spending: await total('spent') };
    },
    month: async () =>
      (await page.locator('[data-month]').first().getAttribute('data-month')) ?? '',
    previousMonth: () => page.getByRole('button', { name: 'Previous month' }).click(),
    search: (text) => searchInput.fill(text),
    searchFocused: () =>
      searchInput.evaluateAll((elements) =>
        elements.some((item) => item === document.activeElement),
      ),
    rowFocused: (description) =>
      row(description)
        .locator('[data-row-open]')
        .evaluateAll((elements) => elements.some((item) => item === document.activeElement)),
    filter: (filters) =>
      inFilters(async () => {
        const pick = (label: string, value: string | undefined) =>
          value === undefined
            ? undefined
            : choose(page, popover.getByRole('combobox', { name: label, exact: true }), value);
        await pick('Category', filters.category);
        await pick('Account', filters.account);
        await pick('Owner', filters.owner);
        await pick('Money direction', filters.direction);
        await pick('Include in reports', filters.inclusion);
        if (filters.from !== undefined) await popover.getByLabel('Start date').fill(filters.from);
        if (filters.to !== undefined) await popover.getByLabel('End date').fill(filters.to);
        if (filters.needsReview !== undefined)
          await popover
            .getByRole('switch', { name: 'Needs review' })
            .setChecked(filters.needsReview);
      }),
    clearFilters: () => inFilters(() => popover.getByRole('button', { name: 'Clear' }).click()),
    async sortBy(column) {
      await main.getByRole('button', { name: /^Sort:/ }).click();
      const label =
        column === 'Amount'
          ? 'Amount: high to low'
          : column === 'Description'
            ? 'Description: Z to A'
            : 'Newest first';
      await page.getByRole('menuitem', { name: label }).click();
    },
    // Scrolling to the footer already triggers infinite scroll. A click can issue a second request.
    loadMore: () => main.locator('footer').scrollIntoViewIfNeeded(),
    retryLoading: () => loadAlert.first().getByRole('button', { name: 'Retry' }).click(),
    loadError: () => optionalText(loadAlert),

    setCategory: (description, category) =>
      choose(page, row(description).first().getByRole('combobox'), category),

    async openTransaction(description) {
      const target = row(description).first();
      const id = await target.getAttribute('data-transaction');
      // A normal mouse press gives a blur-triggered save time to reorder the list.
      const editingDate = await inspector.locator('input[type=date]:focus').count();
      await target.locator('[data-row-open]').click({ delay: editingDate ? 150 : 0 });
      await page
        .locator(`[data-transaction-details="${id}"]`)
        .getByRole('heading')
        .first()
        .waitFor();
    },
    async details() {
      return whileShown(inspector, async () => {
        return {
          description: await textOf(inspector.getByRole('heading').first()),
          amount: parseAmount(await textOf(inspector.locator('[data-detail-amount] .sr-only'))),
          needsReview: (await inspector.getByRole('button', { name: 'Looks right' }).count()) > 0,
          category: await textOf(
            inspector.getByRole('combobox', { name: 'Category' }).locator(':scope > span').nth(1),
          ),
          owner: await textOf(
            inspector.getByRole('combobox', { name: 'Owner' }).locator(':scope > span').nth(1),
          ),
          note: await inspector.getByLabel('Note').inputValue(),
          effectiveDate: await inspector.getByLabel('Effective date').inputValue(),
          included:
            (await inspector
              .getByRole('switch', { name: 'Include in reports' })
              .getAttribute('aria-checked')) === 'true',
        };
      });
    },
    async closeDetails() {
      await inspector.getByRole('button', { name: 'Close' }).click();
      await inspector.waitFor({ state: 'detached' });
    },
    async edit(changes) {
      if (changes.category !== undefined)
        await choose(page, inspector.getByRole('combobox', { name: 'Category' }), changes.category);
      if (changes.owner !== undefined)
        await choose(page, inspector.getByRole('combobox', { name: 'Owner' }), changes.owner);
      if (changes.included !== undefined)
        await inspector
          .getByRole('switch', { name: 'Include in reports' })
          .setChecked(changes.included);
      if (changes.note !== undefined) {
        const note = inspector.getByLabel('Note');
        await note.fill(changes.note);
        await note.blur();
      }
      if (changes.effectiveDate !== undefined) {
        const date = inspector.getByLabel('Effective date');
        await date.fill(changes.effectiveDate);
        await date.blur();
      }
    },
    async draft(changes) {
      if (changes.note !== undefined) await inspector.getByLabel('Note').fill(changes.note);
      if (changes.effectiveDate !== undefined)
        await inspector.getByLabel('Effective date').fill(changes.effectiveDate);
    },
    async saveState() {
      if (await saveAlert.count()) return 'failed';
      if ((await inspector.getByRole('status').count()) > 0) return 'saved';
      return 'none';
    },
    async failedSaves() {
      const names = await saveAlert.locator('bdi').allTextContents();
      return names.map(clean);
    },
    retrySave: (description) => {
      const alert = description
        ? saveAlert.filter({ has: page.locator('bdi', { hasText: description }) }).first()
        : saveAlert.first();
      return alert.getByRole('button', { name: 'Retry' }).click();
    },
    discardSave: (description) => {
      const alert = description
        ? saveAlert.filter({ has: page.locator('bdi', { hasText: description }) }).first()
        : saveAlert.first();
      return alert.getByRole('button', { name: 'Discard' }).click();
    },
    confirmReview: () => inspector.getByRole('button', { name: 'Looks right' }).click(),

    async select(...descriptions) {
      for (const description of descriptions) {
        const boxes = row(description).getByRole('checkbox');
        await boxes.first().waitFor();
        for (const box of await boxes.all()) await box.click();
      }
    },
    selectWithShift: (description) =>
      row(description)
        .first()
        .getByRole('checkbox')
        .click({ modifiers: ['Shift'] }),
    async selectedRows() {
      const names = await page
        .locator('li[data-transaction]')
        .evaluateAll((rows) =>
          rows
            .filter(
              (item) => item.querySelector<HTMLInputElement>('input[type="checkbox"]')?.checked,
            )
            .map((item) => item.querySelector('[data-row-open] bdi')?.textContent ?? ''),
        );
      return names.map(clean);
    },
    async selectedCount() {
      const summary = await optionalText(main.locator('[data-open]').getByText(/^\d+ selected$/));
      return summary ? Number.parseInt(summary, 10) : 0;
    },
    categorizeSelectedWithAi: () =>
      main.getByRole('button', { name: 'Categorize with AI' }).click(),
    setSelectedCategory: (category) =>
      choose(page, main.getByRole('combobox', { name: /^Set category/ }), category),
    bulkMessage: () => optionalText(notifications.locator('h2').last()),
  };
}
