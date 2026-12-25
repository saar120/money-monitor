import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { performance } from 'node:perf_hooks';
import {
  createDataDir,
  launchShell,
  removeDataDir,
  repoRoot,
} from '../../electron/testing/launch.ts';
import type { UiName } from '../drivers/index.ts';
import { waitPaintedAndIdle } from './browser.ts';
import { checkTimed, type MeasureResult } from './budgets.ts';

const SHELL_RUNS = 3;

/**
 * Measures cold desktop start from launching Electron to a usable first page,
 * using the isolated launcher in electron/testing/launch.ts.
 * Requires `npm run electron:prebuild` (or `MM_SHELL_EXECUTABLE`) beforehand.
 */
export async function measureDesktopStart(ui: UiName): Promise<MeasureResult> {
  if (!process.env.MM_SHELL_EXECUTABLE && !existsSync(join(repoRoot, 'electron/main.js'))) {
    throw new Error(
      'Missing compiled Electron main process (electron/main.js). Run "npm run electron:prebuild" first.',
    );
  }

  const samples: number[] = [];
  for (let run = 0; run < SHELL_RUNS; run++) {
    // Keep ONBOARDING_COMPLETED=false (createDataDir default) so the Electron main process
    // never attempts external exchange-rate or bank requests during startup.
    const dataDir = await createDataDir({
      SCRAPE_CRON: '0 0 1 1 *',
      AUTO_UPDATE_ENABLED: 'false',
    });
    let shell: Awaited<ReturnType<typeof launchShell>> | undefined;
    try {
      const startedAt = performance.now();
      shell = await launchShell({ dataDir, ui });
      await shell.page
        .locator('main h1, .setup-shell, #root > *, #app > *')
        .first()
        .waitFor({ state: 'visible' });
      await waitPaintedAndIdle(shell.page);
      samples.push(performance.now() - startedAt);
    } finally {
      await shell?.quit();
      await removeDataDir(dataDir);
    }
  }

  return checkTimed('shell:start', 'Desktop start (Electron)', samples, 'desktopStartMs');
}
