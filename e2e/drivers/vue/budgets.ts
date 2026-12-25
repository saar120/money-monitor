import type { Page } from '@playwright/test';
import type { BudgetsDriver } from '../contract/budgets.ts';
import type { ShellDriver } from '../contract/shell.ts';

export function vueBudgets(_page: Page, shell: ShellDriver): BudgetsDriver {
  return {
    open: () => shell.visit('/budgets'),
  };
}
