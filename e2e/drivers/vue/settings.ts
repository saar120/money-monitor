import type { Page } from '@playwright/test';
import type { SettingsDriver } from '../contract/settings.ts';
import type { ShellDriver } from '../contract/shell.ts';

export function vueSettings(_page: Page, shell: ShellDriver): SettingsDriver {
  return {
    open: () => shell.visit('/settings'),
  };
}
