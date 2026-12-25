import type { Page } from '@playwright/test';
import type { CashFlowDriver } from '../contract/cash-flow.ts';
import type { ShellDriver } from '../contract/shell.ts';

export function vueCashFlow(_page: Page, shell: ShellDriver): CashFlowDriver {
  return {
    open: () => shell.visit('/cash-flow'),
  };
}
