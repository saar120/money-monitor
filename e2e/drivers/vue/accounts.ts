import type { Page } from '@playwright/test';
import type { AccountsDriver, SignInDetails } from '../contract/accounts.ts';
import type { ShellDriver } from '../contract/shell.ts';
import { clean, optionalText, parseAmount, whileShown } from '../text.ts';
import { choose } from './controls.ts';

const signInLabels: Record<keyof SignInDetails, string> = {
  username: 'Username',
  password: 'Password',
  idNumber: 'ID Number',
  cardDigits: 'Last 6 Card Digits',
  email: 'Email',
  phone: 'Phone Number',
};

export function vueAccounts(page: Page, shell: ShellDriver): AccountsDriver {
  const rows = page.locator('.account-list-row');
  const inspector = page.locator('.category-inspector');
  const dialog = page.getByRole('dialog');
  const field = (label: string) => inspector.getByLabel(label, { exact: true });
  const toggle = (label: string) => inspector.getByRole('switch', { name: label });
  const member = inspector.getByRole('combobox');
  const save = inspector.locator('.category-save');
  const statement = page.locator('.import-dialog');

  async function fillSignIn(details: SignInDetails) {
    for (const [key, value] of Object.entries(details))
      await dialog
        .getByLabel(signInLabels[key as keyof SignInDetails], { exact: true })
        .fill(value);
    await dialog.getByRole('button', { name: 'Save' }).click();
  }

  return {
    async open() {
      await shell.visit('/accounts');
      await rows.first().or(page.locator('.ledger-notice')).first().waitFor();
    },
    async accounts() {
      const items = await rows.evaluateAll((buttons) =>
        buttons.map((button) =>
          ['strong', 'small', '.account-list-value'].map(
            (part) => button.querySelector(part)?.textContent ?? '',
          ),
        ),
      );
      return items.map(([name, details, value]) => {
        const [owner, lastSync] = clean(details!).split(' · ');
        return {
          name: clean(name!),
          owner: owner!,
          synced: lastSync !== 'Never synced',
          balance: value!.includes('₪') ? parseAmount(value!) : null,
        };
      });
    },
    async add({ bank, name, owner, signIn }) {
      await page.getByRole('button', { name: 'Add account' }).click();
      await choose(page, dialog.getByLabel('Bank or credit card company'), bank);
      await dialog.getByLabel('Account name').fill(name);
      await choose(page, dialog.getByLabel('Owner'), owner);
      await fillSignIn(signIn);
    },

    async openAccount(name) {
      await rows.filter({ has: page.locator(`strong:text-is("${name}")`) }).click();
      await inspector.locator(`h3:text-is("${name}")`).waitFor();
    },
    async details() {
      return whileShown(inspector, async () => {
        const alertDays = field('Alert after days without a sync');
        return {
          name: await field('Account name').inputValue(),
          owner: clean(await member.innerText()),
          active: await toggle('Active').isChecked(),
          manualSyncOnly: await toggle('Manual sync only').isChecked(),
          alertAfterDays: (await alertDays.count()) ? Number(await alertDays.inputValue()) : 0,
        };
      });
    },
    async edit({ name, owner, active, manualSyncOnly, alertAfterDays }) {
      if (name !== undefined) await field('Account name').fill(name);
      if (owner !== undefined) await choose(page, member, owner);
      if (active !== undefined) await toggle('Active').setChecked(active);
      if (manualSyncOnly !== undefined) await toggle('Manual sync only').setChecked(manualSyncOnly);
      if (alertAfterDays !== undefined)
        await field('Alert after days without a sync').fill(String(alertAfterDays));
      await save.click();
    },
    retrySave: () => save.click(),
    error: () => optionalText(page.locator('.account-workspace-page .ledger-notice')),
    async updateSignIn(details) {
      await inspector.getByRole('button', { name: 'Update sign-in details' }).click();
      await fillSignIn(details);
      await dialog.waitFor({ state: 'detached' });
    },
    sync: () => inspector.locator('.account-sync-button').click(),
    async delete() {
      await inspector.getByRole('button', { name: 'Delete' }).click();
      await page.getByRole('alertdialog').getByRole('button', { name: 'Delete' }).click();
    },

    async chooseStatement({ name, content }) {
      if (!(await statement.count())) await inspector.locator('.account-import-link').click();
      await statement
        .locator('input[type="file"]')
        .setInputFiles({ name, mimeType: 'application/octet-stream', buffer: content });
    },
    async statement() {
      return whileShown(statement.locator('.import-outcomes'), async () => {
        const count = async (outcome: string) =>
          parseAmount(await statement.locator(`.import-outcome.${outcome} strong`).innerText());
        return {
          added: await count('new'),
          linked: await count('matched'),
          alreadyImported: await count('duplicate'),
          needsReview: await count('ambiguous'),
          problems: (await statement.locator('.import-invalid p').allInnerTexts()).map(clean),
          canImport: await statement.locator('.import-confirm').isEnabled(),
        };
      });
    },
    statementError: () => optionalText(statement.getByRole('alert')),
    async statementControls() {
      const [controls] = await statement.evaluateAll((dialogs) =>
        dialogs.map((dialogEl) => {
          const confirm = dialogEl.querySelector<HTMLButtonElement>('.import-confirm');
          const cancel = dialogEl.querySelector<HTMLButtonElement>('.import-cancel');
          const file = dialogEl.querySelector<HTMLInputElement>('input[type="file"]');
          return {
            open: true,
            canImport: Boolean(confirm && !confirm.disabled),
            canCancel: Boolean(cancel && !cancel.disabled),
            canChooseFile: Boolean(file && !file.disabled),
          };
        }),
      );
      return controls ?? { open: false, canImport: false, canCancel: false, canChooseFile: false };
    },
    importStatement: () => statement.locator('.import-confirm').click(),
  };
}
