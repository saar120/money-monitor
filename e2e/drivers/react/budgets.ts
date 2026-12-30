import type { Page } from '@playwright/test';
import type { BudgetsDriver, BudgetPeriod } from '../contract/budgets.ts';
import type { ShellDriver } from '../contract/shell.ts';
import { optionalText, parseAmount } from '../text.ts';

export function reactBudgets(page: Page, shell: ShellDriver): BudgetsDriver {
  const tanks = page.locator('[data-budget]');
  const empty = page.getByText('No budgets yet', { exact: true });
  const failure = page.getByRole('main').getByRole('alert');
  const form = page.locator('#budget-form');
  const confirmation = page.getByRole('alertdialog');
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const amount = form.getByLabel('Amount', { exact: true });
  const nameField = form.getByLabel('Name', { exact: true });
  const threshold = form.getByRole('spinbutton');
  const chips = form.locator('button[aria-pressed]:has(.mark)');
  const checked = chips.and(form.locator('[aria-pressed=true]'));
  const periodName = (period: BudgetPeriod) => (period === 'yearly' ? 'Yearly' : 'Monthly');
  const submit = page.locator('button[form=budget-form]');
  async function details(name: string) {
    const tank = tanks.filter({ has: page.getByText(name, { exact: true }) });
    if ((await tank.getAttribute('aria-expanded')) !== 'true') await tank.click();
    await page.getByRole('complementary', { name, exact: true }).waitFor();
  }
  return {
    async open(query = {}) {
      await shell.visit('/budgets?' + new URLSearchParams(query));
      await tanks.or(empty).or(failure).first().waitFor();
    },
    previousMonth: () => button('Previous month').click(),
    async show(period) {
      await page.getByRole('combobox', { name: 'Period' }).click();
      await page.getByRole('option', { name: periodName(period) }).click();
    },
    async rows() {
      const rows = await tanks.evaluateAll((nodes) =>
        nodes.map((node) => ({
          name: node.querySelector('bdi')?.textContent ?? '',
          label: node.getAttribute('aria-label') ?? '',
        })),
      );
      return rows.map(({ name, label }) => {
        const [spentText, , limitText, percent, status] = label
          .slice(name.length)
          .trim()
          .split(' ');
        const spent = parseAmount(spentText ?? ''),
          limit = parseAmount(limitText ?? '');
        return {
          name,
          spent,
          limit,
          left: Math.max(0, limit - spent),
          percent: parseInt(percent ?? '', 10),
          state: status === 'Over' ? 'over' : status === 'Alert' ? 'near' : 'fine',
        };
      });
    },
    isEmpty: () => empty.isVisible(),
    async totals() {
      const read = async (key: string) =>
        parseAmount(
          await page
            .locator('[data-total=' + key + '] .sr-only')
            .first()
            .innerText(),
        );
      return { limit: await read('limit'), spent: await read('spent'), left: await read('left') };
    },
    failedToLoad: () => failure.isVisible(),
    retryLoading: () => failure.getByRole('button', { name: 'Retry' }).click(),
    async transactions(name) {
      await details(name);
      const purchases = page.getByRole('region', { name: 'Transactions' });
      await purchases.waitFor();
      const more = purchases.getByRole('button', { name: 'Show more' });
      while (await more.isVisible()) await more.click();
      const rows = await purchases.getByRole('link').evaluateAll((links) =>
        links.map((link) => ({
          description: link.querySelector('bdi')?.textContent ?? '',
          amount: link.querySelector('.sr-only')?.textContent ?? '',
          date: link.querySelector('time')?.dateTime ?? '',
        })),
      );
      return rows.map((row) => ({ ...row, amount: Math.abs(parseAmount(row.amount)) }));
    },
    openTransaction: (description) =>
      page
        .getByRole('region', { name: 'Transactions' })
        .getByText(description, { exact: true })
        .click(),
    startNew: () => button('New budget').click(),
    startFirst: () => button('Create budget').click(),
    async startEditing(name) {
      await details(name);
      await button('Edit').click();
    },
    async fill(changes) {
      if (changes.name !== undefined) await nameField.fill(changes.name);
      if (changes.amount !== undefined) await amount.fill(changes.amount);
      if (changes.period)
        await form.getByRole('radio', { name: periodName(changes.period) }).click();
      if (changes.alertAt !== undefined) {
        const toggle = form.getByRole('switch');
        if ((await toggle.isChecked()) !== (changes.alertAt !== null)) await toggle.click();
        if (changes.alertAt !== null) await threshold.fill(changes.alertAt);
      }
      if (changes.categories) {
        for (const name of await checked.allTextContents())
          await form.getByRole('button', { name, exact: true }).click();
        for (const name of changes.categories)
          await form.getByRole('button', { name, exact: true }).click();
      }
    },
    async form() {
      const [draft] = await form.evaluateAll((forms) =>
        forms.map((node) => {
          const inputs = node.querySelectorAll('input');
          const threshold = node.querySelector<HTMLInputElement>('input[type=number]');
          return {
            name: inputs[0]?.value ?? '',
            amount: inputs[1]?.value ?? '',
            period: node.querySelector('[role=radio][aria-checked=true]')?.textContent,
            categories: [...node.querySelectorAll('button[aria-pressed=true]:has(.mark)')].map(
              (chip) => chip.textContent ?? '',
            ),
            alertAt: threshold?.disabled ? null : (threshold?.value ?? null),
          };
        }),
      );
      if (!draft) return null;
      return {
        ...draft,
        period: draft.period === 'Monthly' ? 'monthly' : 'yearly',
        amount: draft.amount ? String(parseAmount(draft.amount)) : '',
      };
    },
    canSave: () => submit.isEnabled(),
    save: () => submit.click(),
    saveError: () => optionalText(form.getByRole('alert')),
    cancel: () => button('Cancel').click(),
    async remove(name) {
      await details(name);
      await button('More').click();
      await page.getByRole('menuitem', { name: 'Delete' }).click();
      await button('Delete').click();
    },
    async deleteError() {
      const message = confirmation.getByText('Could not delete the budget.');
      return optionalText(message);
    },
    confirmDelete: () => button('Delete').click(),
    cancelDelete: () => button('Cancel').click(),
  };
}
