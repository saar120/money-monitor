import type { AnyRoute } from '@tanstack/react-router';
import { router } from './router';

/**
 * Loads the code of every page, one at a time while nothing else is happening, so opening a
 * page for the first time never waits for its code.
 */
export function preloadPages(): void {
  const stop = router.subscribe('onRendered', () => {
    stop();
    void loadWhileIdle();
  });
}

async function loadWhileIdle(): Promise<void> {
  for (const route of Object.values(router.routesById) as AnyRoute[]) {
    await new Promise((resolve) => requestIdleCallback(resolve));
    try {
      await router.loadRouteChunk(route);
    } catch {
      // Opening the page tries again and shows the error there.
    }
  }
}
