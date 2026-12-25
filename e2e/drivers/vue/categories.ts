import type { Page } from '@playwright/test';
import type { CategoriesDriver } from '../contract/categories.ts';
import type { ShellDriver } from '../contract/shell.ts';
import { clean, optionalText } from '../text.ts';
import { choose } from './controls.ts';

const NO_RULES = 'No classification rules';

export function vueCategories(page: Page, shell: ShellDriver): CategoriesDriver {
  const toolbar = page.locator('#toolbar-actions');
  const list = page.locator('.category-list-row');
  const loadNotice = page.locator('.category-workspace-page > .ledger-notice');
  const editor = page.locator('.category-inspector');
  const saveButton = editor.locator('.category-save');
  const dialog = page.getByRole('dialog');

  async function select(name: string) {
    await list.filter({ has: page.locator(`strong bdi:text-is(${JSON.stringify(name)})`) }).click();
  }

  return {
    async open() {
      await shell.visit('/categories');
      await list.or(loadNotice).first().waitFor();
    },
    async rows() {
      const raw = await list.evaluateAll((items) =>
        items.map((item) => ({
          name: item.querySelector('strong')?.textContent ?? '',
          rules: item.querySelector('small')?.textContent ?? '',
          owner: item.querySelector('.category-list-owner')?.textContent ?? '',
          included: !item.classList.contains('muted'),
        })),
      );
      return raw.map(({ name, rules, owner, included }) => ({
        name: clean(name),
        rules: clean(rules) === NO_RULES ? '' : clean(rules),
        owner: clean(owner),
        included,
      }));
    },
    failedToLoad: async () => (await loadNotice.count()) > 0,
    retryLoading: () => loadNotice.getByRole('button').click(),

    startNew: () => toolbar.getByRole('button', { name: 'New category' }).click(),
    select,
    async fill(changes) {
      if (changes.name !== undefined) await editor.getByLabel('Display name').fill(changes.name);
      if (changes.identifier !== undefined)
        await editor.getByLabel('Identifier').fill(changes.identifier);
      if (changes.owner !== undefined)
        await choose(page, editor.getByRole('combobox'), changes.owner);
      if (typeof changes.included === 'boolean')
        await editor.getByRole('switch').setChecked(changes.included);
      if (changes.color !== undefined) await editor.getByLabel('Custom color').fill(changes.color);
      if (changes.rules !== undefined)
        await editor.getByLabel('Classification rules').fill(changes.rules);
    },
    async form() {
      const [raw] = await editor.evaluateAll((items) =>
        items.map((item) => {
          const [name, identifier] = [
            ...item.querySelectorAll<HTMLInputElement>('label > input'),
          ].map((input) => input.value);
          const included = item.querySelector('[role="switch"]')?.getAttribute('aria-checked');
          return {
            name: name!,
            identifier: identifier!,
            owner: item.querySelector('[role="combobox"]')?.textContent ?? '',
            included: included ? included === 'true' : null,
            color: item.querySelector<HTMLInputElement>('.color-hex-field input')!.value,
            rules: item.querySelector('textarea')!.value,
          };
        }),
      );
      return raw ? { ...raw, owner: clean(raw.owner) } : null;
    },
    canSave: () => saveButton.isEnabled(),
    save: () => saveButton.click(),
    saveError: () => optionalText(editor.getByRole('alert')),
    async remove(name) {
      await select(name);
      await editor.getByRole('button', { name: 'Delete' }).click();
      await page.getByRole('alertdialog').getByRole('button', { name: 'Delete' }).click();
    },

    async recategorize(from, to) {
      await toolbar.getByRole('button', { name: 'Recategorize' }).click();
      const [start, end] = [dialog.getByLabel('Start date'), dialog.getByLabel('End date')];
      await start.fill(from);
      await end.fill(to);
      await dialog.getByRole('button', { name: 'Recategorize' }).click();
    },
    async recategorized() {
      const message = await optionalText(dialog.getByRole('status'));
      return message === null ? null : Number.parseInt(message, 10);
    },
  };
}
