import type { Page } from '@playwright/test';
import type { AlertsDriver } from '../contract/alerts.ts';
import type { ShellDriver } from '../contract/shell.ts';
import { optionalText } from '../text.ts';

export function vueAlerts(page: Page, shell: ShellDriver): AlertsDriver {
  const toolbar = page.locator('#toolbar-actions');
  const form = page.locator('.alerts-page');
  const loadNotice = form.locator('.ledger-notice');
  const failure = toolbar.locator('.text-destructive');
  const toggle = (name: string) => form.getByRole('switch', { name, exact: true });
  const number = (name: string) => form.getByLabel(name, { exact: true });
  const press = (name: string) => toolbar.getByRole('button', { name, exact: true }).click();

  return {
    async open() {
      await shell.visit('/alerts');
      await toggle('Alerts enabled').or(loadNotice).waitFor();
    },
    failedToLoad: async () => (await loadNotice.count()) > 0,
    retryLoading: () => loadNotice.getByRole('button').click(),

    async settings() {
      const [raw] = await form.evaluateAll((items) =>
        items.map((item) => ({
          on: [...item.querySelectorAll('[role="switch"]')].map(
            (control) => control.getAttribute('aria-checked') === 'true',
          ),
          numbers: [...item.querySelectorAll('input[type="number"]')].map(
            (input) => (input as HTMLInputElement).value,
          ),
        })),
      );
      if (!raw?.on.length) return null;
      const [enabled, syncErrors, summary] = raw.on;
      const [largeCharge, unusualChange, day] = raw.numbers;
      return {
        enabled: enabled!,
        largeCharge: largeCharge!,
        unusualChange: unusualChange!,
        syncErrors: syncErrors!,
        summaryDay: summary ? day! : null,
      };
    },
    async change(changes) {
      if (changes.enabled !== undefined) await toggle('Alerts enabled').setChecked(changes.enabled);
      if (changes.largeCharge !== undefined)
        await number('Large charge (₪)').fill(changes.largeCharge);
      if (changes.unusualChange !== undefined)
        await number('Unusual spending change (%)').fill(changes.unusualChange);
      if (changes.syncErrors !== undefined)
        await toggle('Sync errors').setChecked(changes.syncErrors);
      if (changes.summaryDay !== undefined) {
        await toggle('Send summary').setChecked(changes.summaryDay !== null);
        if (changes.summaryDay !== null) await number('Day of month').fill(changes.summaryDay);
      }
    },
    canChangeDetails: () => toggle('Sync errors').isEnabled(),
    save: () => press('Save'),
    restoreDefaults: () => press('Reset'),
    sendTest: () => press('Send test'),
    async outcome() {
      if (await failure.count()) return 'failed';
      return (await toolbar.locator('.text-success').count()) ? 'done' : 'none';
    },
    error: () => optionalText(failure),
  };
}
