import type { AccountsDriver } from './contract/accounts.ts';
import type { ActivityDriver } from './contract/activity.ts';
import type { AdvisorDriver } from './contract/advisor.ts';
import type { AlertsDriver } from './contract/alerts.ts';
import type { BudgetsDriver } from './contract/budgets.ts';
import type { CashFlowDriver } from './contract/cash-flow.ts';
import type { CategoriesDriver } from './contract/categories.ts';
import type { ComparisonDriver } from './contract/comparison.ts';
import type { ExploreDriver } from './contract/explore.ts';
import type { HomeDriver } from './contract/home.ts';
import type { NetWorthDriver } from './contract/net-worth.ts';
import type { ReviewDriver } from './contract/review.ts';
import type { SettingsDriver } from './contract/settings.ts';
import type { SetupDriver } from './contract/setup.ts';
import type { ShellDriver } from './contract/shell.ts';
import type { SubscriptionsDriver } from './contract/subscriptions.ts';
import type { SyncDriver } from './contract/sync.ts';

/**
 * The app in the user's words. Specs use only this; each UI implements it once.
 * Reads return plain values, so specs can wait on them with `expect.poll`.
 */
export interface App {
  shell: ShellDriver;
  activity: ActivityDriver;
  home: HomeDriver;
  review: ReviewDriver;
  explore: ExploreDriver;
  comparison: ComparisonDriver;
  cashFlow: CashFlowDriver;
  budgets: BudgetsDriver;
  subscriptions: SubscriptionsDriver;
  categories: CategoriesDriver;
  alerts: AlertsDriver;
  netWorth: NetWorthDriver;
  accounts: AccountsDriver;
  sync: SyncDriver;
  advisor: AdvisorDriver;
  settings: SettingsDriver;
  setup: SetupDriver;
}
