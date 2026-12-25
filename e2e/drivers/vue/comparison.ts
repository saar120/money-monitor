import type { Page } from '@playwright/test';
import type { ComparisonDriver } from '../contract/comparison.ts';
import type { ShellDriver } from '../contract/shell.ts';

export function vueComparison(_page: Page, shell: ShellDriver): ComparisonDriver {
  return {
    open: () => shell.visit('/explore/monthly-comparison'),
  };
}
