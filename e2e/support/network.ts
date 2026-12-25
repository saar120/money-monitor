import type { Page, Route } from '@playwright/test';
import type { PageGuard } from './guard.ts';

export interface HeldResponse {
  /** Resolves once the matching request reached the server and its reply is waiting. */
  arrived: Promise<void>;
  /** Delivers the held reply to the app and waits until Playwright finishes fulfilling it. */
  release(): Promise<void>;
}

/** Breaks one request at the network edge; everything after it works again. */
export interface Network {
  /** The next matching request never reaches the server. */
  dropNextRequest(method: string, path: RegExp): Promise<void>;
  /** The server saves the next matching request, but the app never hears back. */
  loseNextResponse(method: string, path: RegExp): Promise<void>;
  /** The server handles the next matching request, but its reply waits until it is released. */
  holdResponse(method: string, path: RegExp): Promise<HeldResponse>;
  /** The server answers the next matching request with this error. */
  failNextRequest(method: string, path: RegExp, status: number): Promise<void>;
  /** Cuts off every request to the server until the returned function restores it. */
  disconnect(): Promise<() => Promise<void>>;
}

export function controlNetwork(page: Page, guard: PageGuard): Network {
  async function once(method: string, path: RegExp, handle: (route: Route) => Promise<void>) {
    let used = false;
    await page.route(
      (url) => path.test(url.pathname),
      async (route) => {
        if (used || route.request().method() !== method) return route.fallback();
        used = true;
        await handle(route);
      },
    );
  }
  return {
    dropNextRequest: (method, path) => once(method, path, (route) => route.abort('failed')),
    loseNextResponse: (method, path) =>
      once(method, path, async (route) => {
        await route.fetch();
        await route.abort('failed');
      }),
    async holdResponse(method, path) {
      const { promise: arrived, resolve: markArrived } = Promise.withResolvers<void>();
      const { promise: released, resolve: release } = Promise.withResolvers<void>();
      const { promise: delivered, resolve: markDelivered } = Promise.withResolvers<void>();
      await once(method, path, async (route) => {
        const response = await route.fetch();
        markArrived();
        await released;
        await route.fulfill({ response });
        markDelivered();
      });
      return {
        arrived,
        async release() {
          release();
          await delivered;
          await page.evaluate(
            () =>
              new Promise<void>((done) =>
                requestAnimationFrame(() => requestAnimationFrame(() => done())),
              ),
          );
        },
      };
    },
    async failNextRequest(method, path, status) {
      guard.expectFailure(path, status);
      await once(method, path, (route) =>
        route.fulfill({ status, json: { error: 'Something went wrong', code: 'test_failure' } }),
      );
    },
    async disconnect() {
      const api = (url: URL) => url.pathname.startsWith('/api/');
      const block = (route: Route) => route.abort('connectionrefused');
      await page.route(api, block);
      return () => page.unroute(api, block);
    },
  };
}
