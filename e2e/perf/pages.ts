import type { App } from '../drivers/app.ts';
import type { Destination } from '../drivers/contract/shell.ts';
import type { UiName } from '../drivers/index.ts';

export interface PerfPage {
  destination: Destination;
  /** Returns true once the destination has rendered real content via its driver. */
  ready(app: App): Promise<boolean>;
}

/**
 * Implemented pages measured for route changes.
 * As stage 3 ships each React screen, add one line under `react`.
 */
export const perfPages: Record<UiName, readonly PerfPage[]> = {
  react: [
    { destination: 'activity', ready: async (app) => (await app.activity.rows()).length > 0 },
  ],
  vue: [
    { destination: 'activity', ready: async (app) => (await app.activity.rows()).length > 0 },
    { destination: 'home', ready: async (app) => (await app.home.figures()).spending !== null },
    { destination: 'budgets', ready: async (app) => (await app.budgets.rows()).length > 0 },
    { destination: 'accounts', ready: async (app) => (await app.accounts.accounts()).length > 0 },
  ],
};

const LAUNCHPAD_CANDIDATES: readonly Destination[] = ['home', 'alerts', 'settings'];

/**
 * Picks a sidebar destination not in `pages` so every measured page starts with a true
 * first visit (lazy chunk and query cache cold).
 */
export function launchpadFor(pages: readonly PerfPage[]): Destination {
  const measured = new Set(pages.map((page) => page.destination));
  const choice = LAUNCHPAD_CANDIDATES.find((candidate) => !measured.has(candidate));
  if (!choice) throw new Error('No unused launchpad destination available for page change check');
  return choice;
}
