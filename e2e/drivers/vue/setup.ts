import type { Page } from '@playwright/test';
import type { SetupDriver } from '../contract/setup.ts';
import type { ShellDriver } from '../contract/shell.ts';

export function vueSetup(_page: Page, shell: ShellDriver): SetupDriver {
  return {
    open: () => shell.visit('/setup'),
  };
}
