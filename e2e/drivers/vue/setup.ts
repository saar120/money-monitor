import type { Page } from '@playwright/test';
import type { SetupDriver } from '../contract/setup.ts';
import type { ShellDriver } from '../contract/shell.ts';
import { optionalText } from '../text.ts';

export function vueSetup(page: Page, _shell: ShellDriver): SetupDriver {
  const wizard = page.locator('.setup-shell');
  // By position, since the labels change with the language.
  const button = (index: number) => wizard.locator('.setup-footer button').nth(index);

  return {
    isOpen: async () => (await wizard.count()) > 0,
    async step() {
      const steps = await wizard
        .locator('.setup-progress li')
        .evaluateAll((items) => items.map((item) => item.getAttribute('aria-current')));
      return steps.indexOf('step') + 1;
    },
    async setLanguage(language) {
      await wizard.getByRole('combobox').click();
      await page
        .getByRole('option')
        .nth(language === 'en' ? 1 : 2)
        .click();
    },
    next: () => button(0).click(),
    back: () => button(0).click(),
    finish: (how) => button(how === 'later' ? 1 : 2).click(),
    error: () => optionalText(wizard.locator('.setup-error')),
    asksForAccount: async () =>
      (await page.getByRole('dialog', { name: /^(Add account|הוספת חשבון)$/ }).count()) > 0,
  };
}
