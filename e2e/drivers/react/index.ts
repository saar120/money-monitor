import type { Page } from '@playwright/test';
import type { App } from '../app.ts';
import { reactActivity } from './activity.ts';
import { reactBudgets } from './budgets.ts';
import { reactNetWorth } from './net-worth.ts';
import { reactAccounts } from './accounts.ts';
import { reactSync } from './sync.ts';
import { reactSetup } from './setup.ts';
import { reactShell } from './shell.ts';
import { reactSubscriptions } from './subscriptions.ts';

function unimplemented<T extends object>(area: string): T {
  return new Proxy({} as T, {
    get(_target, property) {
      if (property === 'then' || typeof property === 'symbol') return undefined;
      throw new Error(`${area} has no React driver yet`);
    },
  });
}

export function createReactApp(page: Page, origin: string): App {
  const shell = reactShell(page, origin);
  return {
    shell,
    activity: reactActivity(page, shell),
    home: unimplemented('home'),
    review: unimplemented('review'),
    explore: unimplemented('explore'),
    comparison: unimplemented('comparison'),
    cashFlow: unimplemented('cashFlow'),
    budgets: reactBudgets(page, shell),
    subscriptions: reactSubscriptions(page, shell),
    categories: unimplemented('categories'),
    alerts: unimplemented('alerts'),
    netWorth: reactNetWorth(page, shell),
    accounts: reactAccounts(page, shell),
    sync: reactSync(page, shell),
    advisor: unimplemented('advisor'),
    settings: unimplemented('settings'),
    setup: reactSetup(page),
  };
}
