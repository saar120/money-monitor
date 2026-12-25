import type { Locator, Page } from '@playwright/test';

/** Picks an option by its label in the app's select control. */
export async function choose(page: Page, select: Locator, label: string): Promise<void> {
  await select.click();
  await page.getByRole('option', { name: label, exact: true }).click();
}
