import type { Locator, Page } from '@playwright/test';

/** Picks an option by its label in the app's select control. */
export async function choose(page: Page, select: Locator, label: string): Promise<void> {
  await select.click();
  // Scope to the open listbox so a closing select's exit transition cannot match first.
  await page
    .locator('[data-open] > [role="listbox"]')
    .getByRole('option', { name: label, exact: true })
    .click();
}
