import type { Page } from '@playwright/test';
import type { SubscriptionsDriver } from '../contract/subscriptions.ts';
import type { ShellDriver } from '../contract/shell.ts';

export function vueSubscriptions(_page: Page, shell: ShellDriver): SubscriptionsDriver {
  return {
    open: () => shell.visit('/recurring-payments'),
  };
}
