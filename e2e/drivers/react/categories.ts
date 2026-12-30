import type { Page } from '@playwright/test';
import type { CategoriesDriver } from '../contract/categories.ts';
import type { ShellDriver } from '../contract/shell.ts';
import { optionalText } from '../text.ts';
export function reactCategories(page: Page, shell: ShellDriver): CategoriesDriver {
  const grid = page.locator('[data-category-grid]');
  const editor = page.locator('[data-category-editor]');
  const failed = page.getByRole('main').getByRole('alert');
  const input = (name: string) => editor.getByLabel(name, { exact: true });
  const owner = editor.getByRole('combobox');
  const included = editor.getByRole('switch');
  const save = editor.getByRole('button', { name: 'Save', exact: true });
  const dialog = page.getByRole('dialog', { name: 'Recategorize' });
  const select = (name: string) => grid.getByRole('button', { name, exact: true }).click();
  return {
    async open() {
      await shell.visit('/categories');
      await grid.or(failed).waitFor();
    },
    rows: () =>
      grid.locator('button').evaluateAll((items) =>
        items.map((item) => ({
          name: item.getAttribute('aria-label') ?? '',
          rules: item.getAttribute('title') ?? '',
          owner: item.querySelector('small')?.textContent ?? '',
          included: item.getAttribute('data-excluded') !== 'true',
        })),
      ),
    failedToLoad: () => failed.isVisible(),
    retryLoading: () => failed.getByRole('button', { name: 'Retry' }).click(),
    startNew: () => page.getByRole('button', { name: 'New category', exact: true }).click(),
    select,
    async fill(values) {
      if (values.name !== undefined) await input('Display name').fill(values.name);
      if (values.identifier !== undefined) await input('Identifier').fill(values.identifier);
      if (values.owner !== undefined) {
        await owner.click();
        await page.getByRole('option', { name: values.owner, exact: true }).click();
      }
      if (typeof values.included === 'boolean') await included.setChecked(values.included);
      if (values.color !== undefined) await input('Custom color').fill(values.color);
      if (values.rules !== undefined) await input('Rules').fill(values.rules);
    },
    async form() {
      if (!(await editor.isVisible())) return null;
      return {
        name: await input('Display name').inputValue(),
        identifier: await input('Identifier').inputValue(),
        owner: await owner.locator('.truncate').innerText(),
        included: (await included.count()) ? await included.isChecked() : null,
        color: await input('Custom color').inputValue(),
        rules: await input('Rules').inputValue(),
      };
    },
    canSave: () => save.isEnabled(),
    save: () => save.click(),
    saveError: () => optionalText(editor.getByRole('alert')),
    async remove(name) {
      await select(name);
      await editor.getByRole('button', { name: 'Delete' }).click();
      await page.getByRole('alertdialog').getByRole('button', { name: 'Delete' }).click();
    },
    async recategorize(from, to) {
      await page.getByRole('button', { name: 'More', exact: true }).click();
      await page.getByRole('menuitem', { name: 'Recategorize' }).click();
      await dialog.getByLabel('Start date').fill(from);
      await dialog.getByLabel('End date').fill(to);
      await dialog.getByRole('button', { name: 'Recategorize' }).click();
    },
    async recategorized() {
      const message = await optionalText(dialog.getByRole('status'));
      return message === null ? null : Number.parseInt(message, 10);
    },
  };
}
