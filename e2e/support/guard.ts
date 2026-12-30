import { expect, type Page, type Response } from '@playwright/test';

export interface PageGuard {
  /** Declares a failed response the spec provokes, for example `/api/transactions/*\/review`. */
  expectFailure(path: RegExp, status: number): void;
  verify(): void;
}

/** Collects everything a healthy session must not produce, and reports it when the test ends. */
export function watchPage(page: Page, origin: string): PageGuard {
  const problems: string[] = [];
  const expected: { path: RegExp; status: number }[] = [];

  page.on('pageerror', (error) => problems.push(`Uncaught ${error.stack ?? error.message}`));
  page.on('console', (message) => {
    // Failed responses are judged below, with their URL.
    if (message.type() === 'error' && !message.text().startsWith('Failed to load resource'))
      problems.push(`Console error: ${message.text()}`);
  });
  page.on('request', (request) => {
    const url = request.url();
    if (/^https?:/.test(url) && !url.startsWith(origin)) problems.push(`Left the app: ${url}`);
  });
  const failures: Response[] = [];
  page.on('response', (response) => {
    if (response.status() >= 400) failures.push(response);
  });

  return {
    expectFailure: (path, status) => expected.push({ path, status }),
    verify() {
      for (const response of failures) {
        const { pathname } = new URL(response.url());
        const status = response.status();
        if (!expected.some((item) => item.status === status && item.path.test(pathname)))
          problems.push(`${response.request().method()} ${pathname} answered ${status}`);
      }
      expect(problems, 'The session stayed free of errors').toEqual([]);
    },
  };
}
