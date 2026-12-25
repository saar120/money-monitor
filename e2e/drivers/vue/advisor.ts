import type { Page } from '@playwright/test';
import type { AdvisorDriver } from '../contract/advisor.ts';
import type { ShellDriver } from '../contract/shell.ts';

export function vueAdvisor(_page: Page, shell: ShellDriver): AdvisorDriver {
  return {
    open: () => shell.visit('/chat'),
  };
}
