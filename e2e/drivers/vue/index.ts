import type { Page } from '@playwright/test';
import type { App } from '../app.ts';
import { vueAccounts } from './accounts.ts';
import { vueActivity } from './activity.ts';
import { vueAdvisor } from './advisor.ts';
import { vueAlerts } from './alerts.ts';
import { vueBudgets } from './budgets.ts';
import { vueCashFlow } from './cash-flow.ts';
import { vueCategories } from './categories.ts';
import { vueComparison } from './comparison.ts';
import { vueExplore } from './explore.ts';
import { vueHome } from './home.ts';
import { vueNetWorth } from './net-worth.ts';
import { vueReview } from './review.ts';
import { vueSettings } from './settings.ts';
import { vueSetup } from './setup.ts';
import { vueShell } from './shell.ts';
import { vueSubscriptions } from './subscriptions.ts';
import { vueSync } from './sync.ts';

export function createVueApp(page: Page, origin: string): App {
  const shell = vueShell(page, origin);
  return {
    shell,
    activity: vueActivity(page, shell),
    home: vueHome(page, shell),
    review: vueReview(page, shell),
    explore: vueExplore(page, shell),
    comparison: vueComparison(page, shell),
    cashFlow: vueCashFlow(page, shell),
    budgets: vueBudgets(page, shell),
    subscriptions: vueSubscriptions(page, shell),
    categories: vueCategories(page, shell),
    alerts: vueAlerts(page, shell),
    netWorth: vueNetWorth(page, shell),
    accounts: vueAccounts(page, shell),
    sync: vueSync(page, shell),
    advisor: vueAdvisor(page, shell),
    settings: vueSettings(page, shell),
    setup: vueSetup(page, shell),
  };
}
