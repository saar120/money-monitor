import { reactCashFlow } from './cash-flow.ts';
import { reactComparison } from './comparison.ts';
import { reactExplore } from './explore.ts';
import { reactAdvisor } from './advisor.ts';
import type { Page } from '@playwright/test';
import type { App } from '../app.ts';
import { reactCategories } from './categories.ts';
import { reactAlerts } from './alerts.ts';
import { reactActivity } from './activity.ts';
import { reactBudgets } from './budgets.ts';
import { reactReview } from './review.ts';
import { reactNetWorth } from './net-worth.ts';
import { reactAccounts } from './accounts.ts';
import { reactSync } from './sync.ts';
import { reactSettings } from './settings.ts';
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
    review: reactReview(page, shell),
    explore: reactExplore(page, shell),
    comparison: reactComparison(page, shell),
    cashFlow: reactCashFlow(page, shell),
    budgets: reactBudgets(page, shell),
    subscriptions: reactSubscriptions(page, shell),
    categories: reactCategories(page, shell),
    alerts: reactAlerts(page, shell),
    netWorth: reactNetWorth(page, shell),
    accounts: reactAccounts(page, shell),
    sync: reactSync(page, shell),
    advisor: reactAdvisor(page, shell),
    settings: reactSettings(page, shell),
    setup: reactSetup(page),
  };
}
