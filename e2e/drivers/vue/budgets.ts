import type { Page } from '@playwright/test';
import type { BudgetPeriod, BudgetsDriver } from '../contract/budgets.ts';
import type { ShellDriver } from '../contract/shell.ts';
import { clean, optionalText, parseAmount } from '../text.ts';
import { choose } from './controls.ts';

export function vueBudgets(page: Page, shell: ShellDriver): BudgetsDriver {
  const budgetRows = page.locator('.budget-ledger-row');
  const row = (name: string) =>
    budgetRows.filter({ has: page.locator(`h3:text-is(${JSON.stringify(name)})`) });
  const notice = page.locator('.budget-page > .ledger-notice');
  const dialog = page.getByRole('dialog');
  const confirmation = page.getByRole('alertdialog');
  const name = dialog.getByLabel('Name', { exact: true });
  const amount = dialog.getByLabel(/^Amount/);
  const period = dialog.getByLabel('Period', { exact: true });
  const alerts = dialog.getByRole('switch', { name: 'Alerts' });
  const alertAt = dialog.getByLabel('Notify at', { exact: true });
  const search = dialog.getByLabel(/^Search/);
  const categories = dialog.locator('.max-h-48 button');
  const chosen = categories.and(page.locator('[aria-pressed="true"]'));
  const saveButton = dialog.getByRole('button', { name: /^(Create budget|Save changes)$/ });

  return {
    async open(query = {}) {
      const address = new URLSearchParams(query).toString();
      await shell.visit(`/budgets${address ? `?${address}` : ''}`);
      await budgetRows.or(notice).or(page.getByText('No budgets yet')).first().waitFor();
    },
    previousMonth: () => page.locator('.month-stepper').getByLabel('Previous').click(),
    show: (kind) =>
      page
        .locator('#toolbar-actions')
        .getByRole('button', { name: kind === 'monthly' ? 'Monthly' : 'Yearly' })
        .click(),
    async rows() {
      const raw = await budgetRows.evaluateAll((items) =>
        items.map((item) => ({
          name: item.querySelector('h3')?.textContent ?? '',
          state: item.querySelector('h3 + span')?.textContent ?? '',
          text: item.textContent ?? '',
        })),
      );
      return raw.map(({ name: title, state, text }) => {
        const [spent, limit, percent, left] = clean(text)
          .match(/₪([\d,]+\.\d\d) ?\/ ?₪([\d,]+\.\d\d) ?(\d+)%.*?₪([\d,]+\.\d\d) ?left/)!
          .slice(1);
        return {
          name: clean(title),
          spent: parseAmount(spent!),
          limit: parseAmount(limit!),
          left: parseAmount(left!),
          percent: Number(percent),
          state:
            clean(state) === 'Over budget' ? 'over' : clean(state) === 'Alert' ? 'near' : 'fine',
        };
      });
    },
    isEmpty: async () =>
      (await page.locator('.budget-page').getByText('No budgets yet').count()) > 0,
    async totals() {
      const [limit, spent, left] = await page
        .locator('.budget-metric p:nth-of-type(2), .budget-metric div > p')
        .allInnerTexts();
      return { limit: parseAmount(limit!), spent: parseAmount(spent!), left: parseAmount(left!) };
    },
    failedToLoad: async () => (await notice.count()) > 0,
    retryLoading: () => notice.getByRole('button').click(),

    async transactions(budget) {
      const opener = row(budget).locator('.budget-expand');
      if ((await opener.getAttribute('aria-expanded')) !== 'true') await opener.click();
      const list = row(budget).locator('.budget-transactions');
      await list.and(page.locator('[aria-busy="false"]')).waitFor();
      const more = list.locator('.budget-more');
      while (await more.count()) await more.click();
      const raw = await list
        .locator('.budget-transaction-row')
        .evaluateAll((items) =>
          items.map((item) =>
            ['strong', 'b', 'small'].map((part) => item.querySelector(part)?.textContent ?? ''),
          ),
        );
      return raw.map(([description, value, date]) => ({
        description: clean(description!),
        amount: parseAmount(value!),
        date: clean(date!),
      }));
    },
    openTransaction: (description) =>
      page.locator('.budget-transaction-row', { hasText: description }).first().click(),

    startNew: () =>
      page.locator('#toolbar-actions').getByRole('button', { name: 'New budget' }).click(),
    startFirst: () =>
      page
        .locator('.budget-page')
        .getByRole('button', { name: 'Create budget', exact: true })
        .click(),
    startEditing: (budget) =>
      page.getByRole('button', { name: `Edit ${budget}`, exact: true }).click(),
    async fill(changes) {
      if (changes.name !== undefined) await name.fill(changes.name);
      if (changes.amount !== undefined) await amount.fill(changes.amount);
      if (changes.period !== undefined)
        await choose(page, period, changes.period === 'monthly' ? 'Monthly' : 'Yearly');
      if (changes.alertAt !== undefined) {
        await alerts.setChecked(changes.alertAt !== null);
        if (changes.alertAt !== null) await alertAt.fill(changes.alertAt);
      }
      if (changes.categories !== undefined) {
        while (await chosen.count()) await chosen.first().click();
        for (const label of changes.categories) {
          await search.fill(label);
          await categories.filter({ hasText: label }).first().click();
        }
        await search.fill('');
      }
    },
    async form() {
      // One read, because the form can close at any moment.
      const [raw] = await dialog.evaluateAll((items) =>
        items.map((item) => {
          const [title, limit, level] = [...item.querySelectorAll('input')].map(
            (input) => input.value,
          );
          return {
            name: title!,
            amount: limit!,
            period: item.querySelector('[role="combobox"]')?.textContent ?? '',
            categories: [...item.querySelectorAll('.max-h-48 [aria-pressed="true"]')].map(
              (option) => option.textContent ?? '',
            ),
            alertAt: item.querySelector('[role="switch"][aria-checked="true"]') ? level! : null,
          };
        }),
      );
      return raw
        ? {
            ...raw,
            period: clean(raw.period).toLowerCase() as BudgetPeriod,
            categories: raw.categories.map(clean),
          }
        : null;
    },
    canSave: () => saveButton.isEnabled(),
    save: () => saveButton.click(),
    saveError: () => optionalText(dialog.getByRole('alert')),
    cancel: () => dialog.getByRole('button', { name: 'Cancel' }).click(),
    async remove(budget) {
      await page.getByRole('button', { name: `Delete ${budget}`, exact: true }).click();
      await confirmation.getByRole('button', { name: 'Delete', exact: true }).click();
    },
    deleteError: () => optionalText(confirmation.getByRole('alert')),
    confirmDelete: () => confirmation.getByRole('button', { name: 'Delete', exact: true }).click(),
    cancelDelete: () => confirmation.getByRole('button', { name: 'Cancel', exact: true }).click(),
  };
}
