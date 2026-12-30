import type { Page } from '@playwright/test';
import type { AlertsDriver } from '../contract/alerts.ts';
import type { ShellDriver } from '../contract/shell.ts';
import { optionalText } from '../text.ts';
export function reactAlerts(page: Page, shell: ShellDriver): AlertsDriver {
  const main = page.getByRole('main');
  const toggle = (name: string) => main.getByRole('switch', { name, exact: true });
  const number = (name: string) => main.getByRole('spinbutton', { name, exact: true });
  const charge = number('Large charge (₪)');
  const change = number('Unusual change (%)');
  const day = number('Day');
  const enabled = toggle('Alerts on');
  const errors = toggle('Sync errors');
  const summary = toggle('On');
  const failed = main
    .getByRole('alert')
    .filter({ has: page.getByRole('button', { name: 'Retry' }) });
  const result = main.locator('[data-result]');
  const press = (name: string) => page.getByRole('button', { name, exact: true }).click();
  return {
    async open() {
      await shell.visit('/alerts');
      await enabled.or(failed).waitFor();
    },
    failedToLoad: () => failed.isVisible(),
    retryLoading: () => press('Retry'),
    async settings() {
      if (!(await enabled.isVisible())) return null;
      return {
        enabled: await enabled.isChecked(),
        largeCharge: await charge.inputValue(),
        unusualChange: await change.inputValue(),
        syncErrors: await errors.isChecked(),
        summaryDay: (await summary.isChecked()) ? await day.inputValue() : null,
      };
    },
    async change(values) {
      if (values.enabled !== undefined) await enabled.setChecked(values.enabled);
      if (values.largeCharge !== undefined) await charge.fill(values.largeCharge);
      if (values.unusualChange !== undefined) await change.fill(values.unusualChange);
      if (values.syncErrors !== undefined) await errors.setChecked(values.syncErrors);
      if (values.summaryDay !== undefined) {
        await summary.setChecked(values.summaryDay !== null);
        if (values.summaryDay !== null) await day.fill(values.summaryDay);
      }
    },
    canChangeDetails: () => errors.isEnabled(),
    save: () => press('Save'),
    async restoreDefaults() {
      await press('More');
      await page.getByRole('menuitem', { name: 'Reset' }).click();
      await page.getByRole('alertdialog').getByRole('button', { name: 'Reset' }).click();
    },
    sendTest: () => press('Send test'),
    async outcome() {
      if (!(await result.count())) return 'none';
      return (await result.getAttribute('role')) === 'alert' ? 'failed' : 'done';
    },
    error: () => optionalText(main.locator('[data-result][role="alert"]')),
  };
}
