import type { Page } from '@playwright/test';
import type { SetupDriver } from '../contract/setup.ts';
import { optionalText } from '../text.ts';
export function reactSetup(page: Page): SetupDriver {
  const step = page.locator('[data-setup-step]');
  const click = (name: RegExp) => step.getByRole('button', { name }).click();
  return {
    isOpen: () => step.isVisible(),
    step: async () => Number(await step.getAttribute('data-setup-step')),
    setLanguage: (language) =>
      step.getByRole('radio', { name: language === 'he' ? 'עברית' : 'English' }).click(),
    next: () => click(/^(Continue|המשך)$/),
    back: () => click(/^(Back|חזרה)$/),
    finish: (how) =>
      click(how === 'later' ? /^(Later|אחר כך)$/ : /^(Connect an account|חיבור חשבון)$/),
    error: () => optionalText(step.getByRole('alert')),
    asksForAccount: () => page.locator('[data-providers]').isVisible(),
  };
}
