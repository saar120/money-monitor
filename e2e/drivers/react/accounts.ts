import type { Page } from '@playwright/test';
import type { AccountsDriver, SignInDetails } from '../contract/accounts.ts';
import type { ShellDriver } from '../contract/shell.ts';
import { clean, optionalText, parseAmount, textOf, whileShown } from '../text.ts';
import { choose } from './controls.ts';

const labels: Record<keyof SignInDetails, RegExp> = {
  username: /user ?name/i,
  password: /password/i,
  idNumber: /^id/i,
  cardDigits: /digits/i,
  email: /e-?mail/i,
  phone: /phone/i,
};

export function reactAccounts(page: Page, shell: ShellDriver): AccountsDriver {
  const rows = page.locator('[data-wallet] [data-account]');
  const details = page.locator('[data-details]');
  const editor = page.locator('[data-edit]');
  const dialog = page.getByRole('dialog');
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const owner = editor.getByRole('combobox', { name: 'Owner' });
  const field = (name: string) => editor.getByLabel(name, { exact: true });
  const toggle = (name: string) => editor.getByRole('switch', { name, exact: true });
  const days = field('Alert after days without a sync');
  const save = button('Save');
  const statement = page.getByRole('dialog', { name: 'Import statement' });
  const file = statement.getByLabel('Choose or drop an Excel file');
  const confirm = statement.getByRole('button', { name: 'Import', exact: true });
  async function editForm() {
    if (!(await editor.isVisible()))
      await details.getByRole('button', { name: 'Edit', exact: true }).click();
    await editor.waitFor();
  }
  async function signIn(values: SignInDetails) {
    for (const [key, value] of Object.entries(values)) {
      await dialog.getByLabel(labels[key as keyof SignInDetails]).fill(value);
    }
    await dialog.getByRole('button', { name: 'Save', exact: true }).click();
    await dialog.waitFor({ state: 'hidden' });
  }
  return {
    async open() {
      await shell.visit('/accounts');
      await rows
        .or(page.getByText('No accounts yet.', { exact: true }))
        .or(page.getByRole('main').getByRole('alert'))
        .first()
        .waitFor();
    },
    async accounts() {
      const items = await rows.evaluateAll((nodes) =>
        nodes.map((node) => ({
          name: node.querySelector('bdi')?.textContent ?? '',
          owner: node.querySelector('[data-owner]')?.textContent ?? '',
          synced: Boolean(node.querySelector('time[datetime]')),
          balance: node.getAttribute('data-balance'),
        })),
      );
      return items.map((row) => ({
        ...row,
        name: clean(row.name),
        owner: clean(row.owner),
        balance: row.balance === null ? null : Number(row.balance),
      }));
    },
    async add({ bank, name, owner, signIn: values }) {
      await button('Add account').first().click();
      await dialog.getByRole('button', { name: bank, exact: true }).click();
      await dialog.getByLabel('Account name', { exact: true }).fill(name);
      await choose(page, dialog.getByRole('combobox', { name: 'Owner' }), owner);
      await signIn(values);
      await page.getByRole('region', { name, exact: true }).waitFor();
    },
    async openAccount(name) {
      await rows.filter({ has: page.getByText(name, { exact: true }) }).press('Enter');
      await page.getByRole('region', { name, exact: true }).waitFor();
    },
    async details() {
      if (!(await editor.or(details).count())) return null;
      await editForm();
      return {
        name: await field('Account name').inputValue(),
        owner: await textOf(owner),
        active: await toggle('Active').isChecked(),
        manualSyncOnly: await toggle('Manual sync only').isChecked(),
        alertAfterDays: (await days.count()) ? Number(await days.inputValue()) : 0,
      };
    },
    async edit(changes) {
      await editForm();
      if (changes.name !== undefined) await field('Account name').fill(changes.name);
      if (changes.owner !== undefined) await choose(page, owner, changes.owner);
      for (const [label, value] of [
        ['Active', changes.active],
        ['Manual sync only', changes.manualSyncOnly],
      ] as const) {
        if (value !== undefined && (await toggle(label).isChecked()) !== value)
          await toggle(label).click();
      }
      if (changes.alertAfterDays !== undefined) await days.fill(String(changes.alertAfterDays));
      await save.click();
    },
    retrySave: () => save.click(),
    error: () => optionalText(editor.or(details).getByRole('alert')),
    async updateSignIn(values) {
      await editForm();
      await button('Update sign-in').click();
      await signIn(values);
      await details.waitFor();
    },
    async sync() {
      if (await editor.isVisible())
        await editor.getByRole('button', { name: 'Cancel', exact: true }).click();
      await details.getByRole('button', { name: /^Sync account:/ }).click();
    },
    async delete() {
      await editForm();
      await editor.getByRole('button', { name: /^(Delete|Remove) account$/ }).click();
      await dialog.getByRole('button', { name: /^(Delete|Remove) account$/ }).click();
      await dialog.waitFor({ state: 'hidden' });
    },
    async chooseStatement({ name, content }) {
      if (!(await statement.isVisible())) {
        await editForm();
        await button('Import statement').click();
      }
      await file.setInputFiles({ name, mimeType: 'application/octet-stream', buffer: content });
    },
    statement: () =>
      whileShown(statement.locator('[data-count]'), async () => {
        const [added = 0, linked = 0, alreadyImported = 0, needsReview = 0] = (
          await statement.locator('[data-count]').allInnerTexts()
        ).map(parseAmount);
        return {
          added,
          linked,
          alreadyImported,
          needsReview,
          problems: (await statement.locator('[data-problem]').allInnerTexts()).map(clean),
          canImport: await confirm.isEnabled(),
        };
      }),
    statementError: () =>
      optionalText(statement.getByRole('alert').and(page.locator(':not([data-problem])'))),
    async statementControls() {
      const open = await statement.isVisible();
      return {
        open,
        canImport: open && (await confirm.isEnabled()),
        canCancel: open && (await statement.getByRole('button', { name: 'Cancel' }).isEnabled()),
        canChooseFile: open && (await file.isEnabled()),
      };
    },
    importStatement: () => confirm.click(),
  };
}
