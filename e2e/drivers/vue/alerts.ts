import type { Page } from '@playwright/test';
import type { AlertsDriver } from '../contract/alerts.ts';
import type { ShellDriver } from '../contract/shell.ts';

export function vueAlerts(_page: Page, shell: ShellDriver): AlertsDriver {
  return {
    open: () => shell.visit('/alerts'),
  };
}
