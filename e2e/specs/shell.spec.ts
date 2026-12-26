import type { App } from '../drivers/app.ts';
import type { Destination } from '../drivers/contract/shell.ts';
import { createApp } from '../drivers/index.ts';
import { savedTransaction } from '../support/data.ts';
import { sendDesktopCommand } from '../support/desktop.ts';
import { expect, known, LAST_MONTH, test, THIS_MONTH } from '../support/test.ts';

const destinations: Destination[] = [
  'home',
  'activity',
  'explore',
  'advisor',
  'review',
  'budgets',
  'subscriptions',
  'net-worth',
  'accounts',
  'alerts',
  'settings',
];

const { books, market } = known;

test.describe('navigation and addresses', () => {
  test('opens every page from the navigation, marks it as current, titles it and names its controls', async ({
    app,
    backend,
  }) => {
    test.slow();
    await app.shell.visit('/');
    for (const destination of destinations) {
      await app.shell.goTo(destination);
      await expect.poll(() => app.shell.currentDestination()).toBe(destination);
      await expect.poll(() => app.shell.title()).not.toBe('');
      await expect.poll(() => app.shell.busy(), destination).toBe(false);
      expect(await app.shell.unnamedControls(), destination).toEqual([]);
    }

    for (const path of ['/categories', '/scraping']) {
      await app.shell.visit(path);
      await expect.poll(() => app.shell.title()).not.toBe('');
      await expect.poll(() => app.shell.busy(), path).toBe(false);
      expect(await app.shell.unnamedControls(), path).toEqual([]);
    }

    // Detail pages keep their parent section marked as current and carry their own title.
    const [asset] = await backend.get<{ id: number }[]>('/assets');
    const detailPages: [path: string, parent: Destination][] = [
      ['/cash-flow', 'explore'],
      ['/explore/monthly-comparison', 'explore'],
      ['/explore/category/groceries', 'explore'],
      [`/explore/merchant/${encodeURIComponent(market.description)}`, 'explore'],
      [`/net-worth/assets/${asset!.id}`, 'net-worth'],
    ];
    for (const [path, parent] of detailPages) {
      await app.shell.visit(path);
      await expect.poll(() => app.shell.currentDestination()).toBe(parent);
      await expect.poll(() => app.shell.title()).not.toBe('');
      await expect.poll(() => app.shell.busy(), path).toBe(false);
      expect(await app.shell.unnamedControls(), path).toEqual([]);
    }

    // Dialogs and editors that the drivers can open also name every visible control.
    await app.budgets.open();
    await app.budgets.startNew();
    await expect.poll(() => app.budgets.form()).not.toBeNull();
    expect(await app.shell.unnamedControls(), 'new budget dialog').toEqual([]);
    await app.budgets.cancel();

    const [firstBudget] = await app.budgets.rows();
    await app.budgets.startEditing(firstBudget!.name);
    await expect.poll(() => app.budgets.form()).not.toBeNull();
    expect(await app.shell.unnamedControls(), 'edit budget dialog').toEqual([]);
    await app.budgets.cancel();

    await app.shell.visit('/accounts?add=1');
    await expect.poll(() => app.shell.busy()).toBe(false);
    expect(await app.shell.unnamedControls(), 'add account dialog').toEqual([]);
    await app.shell.press('Escape');
    const [firstAccount] = await app.accounts.accounts();
    await app.accounts.openAccount(firstAccount!.name);
    await expect.poll(() => app.accounts.details()).not.toBeNull();
    expect(await app.shell.unnamedControls(), 'account details').toEqual([]);

    await app.categories.open();
    await app.categories.startNew();
    await expect.poll(() => app.categories.form()).not.toBeNull();
    expect(await app.shell.unnamedControls(), 'new category editor').toEqual([]);

    await app.activity.open();
    await app.activity.openTransaction(books.description);
    await expect.poll(() => app.activity.details()).not.toBeNull();
    expect(await app.shell.unnamedControls(), 'activity details').toEqual([]);

    await app.subscriptions.open();
    await app.subscriptions.openPayment(known.subscription.name);
    await expect.poll(() => app.subscriptions.payment()).not.toBeNull();
    expect(await app.shell.unnamedControls(), 'subscription details').toEqual([]);
  });

  test('the Review badge follows reviews made in Activity and in Review', async ({ app }) => {
    const [workshop] = known.review;
    const start = known.review.length + 1;

    await app.home.open();
    await expect.poll(() => app.shell.reviewBadge()).toBe(start);

    await app.shell.goTo('activity');
    await expect.poll(() => app.shell.currentDestination()).toBe('activity');
    await expect.poll(() => app.shell.busy()).toBe(false);
    await app.activity.openTransaction(workshop.description);
    await app.activity.confirmReview();
    await expect.poll(() => app.shell.reviewBadge()).toBe(start - 1);

    await app.shell.goTo('review');
    await expect.poll(() => app.review.current()).not.toBeNull();
    await app.review.confirm();
    await expect.poll(() => app.shell.reviewBadge()).toBe(start - 2);

    await app.review.undo();
    await expect.poll(() => app.shell.reviewBadge()).toBe(start - 1);

    for (let remaining = start - 1; remaining > 0; remaining--) {
      await expect.poll(() => app.review.current()).not.toBeNull();
      const current = (await app.review.current())!;
      if (!current.ready) await app.review.choose({ category: 'Shopping' });
      await app.review.confirm();
      await expect.poll(() => app.shell.reviewBadge()).toBe(remaining - 1);
    }
  });

  test('shows the same live signs on every page, together with the page', async ({ app }) => {
    await app.shell.visit('/');
    const signs = await app.shell.navigationNames();
    expect(signs).toContainEqual(expect.stringMatching(/^Review, \d+ to review$/));
    expect(signs).toContainEqual(expect.stringMatching(/^Budgets, \d+% used/));
    expect(signs).toContainEqual(expect.stringContaining(known.subscription.name));

    // Each is opened from nothing and read once, without waiting for signs that come later.
    for (const path of ['/transactions', '/recurring-payments', '/explore', '/settings']) {
      await app.shell.visit(path);
      expect(await app.shell.navigationNames(), path).toEqual(signs);
    }
  });

  test('redirects old addresses and keeps their query', async ({ app, backend }) => {
    const legacy: [from: string, to: string, query: Record<string, string>][] = [
      ['/insights/advanced', '/insights', { month: LAST_MONTH }],
      ['/transactions/advanced', '/transactions', { month: LAST_MONTH, category: 'groceries' }],
      ['/accounts/advanced', '/accounts', { add: '1' }],
      ['/categories/advanced', '/categories', { view: 'rules' }],
    ];
    for (const [from, to, query] of legacy) {
      const search = new URLSearchParams(query).toString();
      await app.shell.visit(`${from}?${search}`);
      await expect.poll(() => app.shell.location().pathname).toBe(to);
      for (const [key, value] of Object.entries(query))
        expect(app.shell.location().searchParams.get(key)).toBe(value);
    }

    // An old link to a specific transaction beyond the first page still opens its details.
    const { transactions } = await backend.get<{
      transactions: { id: number; description: string }[];
    }>('/transactions?limit=1&offset=70');
    const older = transactions[0]!;
    await app.shell.visit(`/transactions/advanced?transactionId=${older.id}`);
    await expect.poll(() => app.shell.location().pathname).toBe('/transactions');
    await expect
      .poll(async () => (await app.activity.details())?.description)
      .toBe(older.description);
  });

  test('keeps navigation working on an unknown address', async ({ app }) => {
    await app.shell.visit('/no-such-page');
    expect(app.shell.location().pathname).toBe('/no-such-page');
    await expect.poll(() => app.shell.currentDestination()).toBeNull();
    expect(await app.shell.title()).toBe('Page not found');

    await app.shell.goTo('home');
    await expect.poll(() => app.shell.currentDestination()).toBe('home');
    await expect.poll(() => app.shell.location().pathname).toBe('/');
  });
});

// Electron's minimum window is 800x520 (MIN_SIZE in electron/window-state.ts).
for (const { width, height, theme } of [
  { width: 1280, height: 800, theme: 'light' as const },
  { width: 1280, height: 800, theme: 'dark' as const },
  { width: 800, height: 520, theme: 'light' as const },
  { width: 800, height: 520, theme: 'dark' as const },
]) {
  test.describe(`Hebrew layout at ${width}x${height} in ${theme}`, () => {
    test.use({ viewport: { width, height }, language: 'he', theme });

    test('renders every page right to left without horizontal overflow', async ({
      app,
      backend,
    }) => {
      test.slow(); // More than twenty pages, one after another.
      const assets = await backend.get<{ id: number }[]>('/assets');
      const routes = [
        '/',
        '/transactions',
        '/explore',
        '/explore/category/groceries',
        `/explore/merchant/${encodeURIComponent(market.description)}`,
        '/explore/monthly-comparison',
        '/cash-flow',
        '/chat',
        '/insights',
        '/budgets',
        '/recurring-payments',
        '/net-worth',
        ...assets.map((asset) => `/net-worth/assets/${asset.id}`),
        '/accounts',
        '/categories',
        '/alerts',
        '/scraping',
        '/settings',
      ];

      for (const route of routes) {
        await app.shell.visit(route);
        await expect.poll(() => app.shell.busy(), route).toBe(false);
        expect(await app.shell.direction(), route).toBe('rtl');
        expect(await app.shell.theme(), route).toBe(theme);
        expect(await app.shell.title(), route).not.toBe('');
        expect(await app.shell.overflows(), route).toBe(false);
        expect(await app.shell.unnamedControls(), route).toEqual([]);
      }
    });
  });
}

test.describe('keyboard only', () => {
  test('reaches Activity, searches, changes a category and returns focus to the row', async ({
    app,
    backend,
  }) => {
    await app.shell.visit('/');
    await expect.poll(() => app.shell.busy()).toBe(false);

    await tabUntil(app, (name) => name === 'Activity');
    await app.shell.press('Enter');
    await expect.poll(() => app.shell.currentDestination()).toBe('activity');
    await expect.poll(() => app.shell.busy()).toBe(false);

    await tabUntil(app, () => app.activity.searchFocused());
    await app.shell.type(books.description);
    await expect.poll(async () => (await app.activity.rows()).length).toBe(1);

    await tabUntil(app, () => app.activity.rowFocused(books.description));
    await app.shell.press('Enter');
    await expect
      .poll(async () => (await app.activity.details())?.description)
      .toBe(books.description);
    const before = (await app.activity.details())!.category;

    await tabUntil(app, (name) => name === 'Category');
    await app.shell.press('Enter');
    await expect.poll(() => app.shell.focused()).toBe(before);
    await app.shell.press('ArrowDown');
    await expect.poll(() => app.shell.focused()).not.toBe(before);
    await app.shell.press('Enter');
    await expect.poll(async () => (await app.activity.details())?.category).not.toBe(before);
    const updated = (await app.activity.details())!.category;
    await expect.poll(() => app.activity.saveState()).toBe('saved');
    expect((await savedTransaction(backend, books.description)).category).not.toBe('shopping');

    await app.shell.press('Escape');
    await expect.poll(() => app.activity.details()).toBeNull();
    await expect.poll(() => app.activity.rowFocused(books.description)).toBe(true);
    expect((await app.activity.rows())[0]?.category).toBe(updated);
  });

  test('adds a budget with a dialog and keeps focus inside until it closes', async ({
    app,
    backend,
  }) => {
    await app.budgets.open();

    await tabUntil(app, (name) => name === 'New budget');
    await app.shell.press('Enter');
    await expect.poll(() => app.budgets.form()).not.toBeNull();

    // Focus moves into the dialog and wraps inside it instead of leaking behind.
    await expect.poll(() => app.shell.focusInDialog()).toBe(true);
    const firstFocused = await app.shell.focused();
    expect(firstFocused).not.toBe('');
    for (let step = 0; step < 4; step++) {
      await app.shell.press('Shift+Tab');
      expect(await app.shell.focusInDialog()).toBe(true);
      expect(await app.shell.focused()).not.toBe('New budget');
    }

    // Pressing Escape closes the dialog and returns focus to its opener.
    await app.shell.press('Escape');
    await expect.poll(() => app.budgets.form()).toBeNull();
    await expect.poll(() => app.shell.focused()).toBe('New budget');

    // Reopen and submit a new budget entirely by keyboard.
    await app.shell.press('Enter');
    await expect.poll(() => app.budgets.form()).not.toBeNull();
    await expect.poll(() => app.shell.focusInDialog()).toBe(true);

    await tabUntil(app, (name) => name === 'Name');
    await app.shell.type('Keyboard books');
    await tabUntil(app, (name) => name.startsWith('Amount'));
    await app.shell.type('350');
    await tabUntil(app, (name) => name === 'Shopping');
    await app.shell.press('Space');
    await tabUntil(app, (name) => name === 'Create budget');
    await app.shell.press('Enter');

    await expect.poll(() => app.budgets.form()).toBeNull();
    await expect.poll(() => app.shell.focused()).toBe('New budget');
    await expect
      .poll(async () => (await app.budgets.rows()).map((row) => row.name))
      .toContain('Keyboard books');
    const { budgets } = await backend.get<{ budgets: { name: string; amount: number }[] }>(
      '/budgets',
    );
    expect(budgets).toContainEqual(
      expect.objectContaining({ name: 'Keyboard books', amount: 350 }),
    );
  });
});

for (const { platform, modifier } of [
  { platform: 'darwin' as const, modifier: 'Meta' },
  { platform: 'win32' as const, modifier: 'Control' },
]) {
  test.describe(`desktop shortcuts on ${platform}`, () => {
    test.use({ desktop: { platform } });

    test('switch primary views, search Activity, open Settings and stay quiet in inputs and dialogs', async ({
      app,
      page,
    }) => {
      await app.home.open();

      await app.shell.press(`${modifier}+2`);
      await expect.poll(() => app.shell.currentDestination()).toBe('activity');
      await expect.poll(() => app.shell.busy()).toBe(false);

      await expect.poll(async () => (await app.activity.rows()).length).toBeGreaterThan(0);
      // Find focuses search, and typing there does not trigger view shortcuts.
      await app.shell.press(`${modifier}+f`);
      await expect.poll(() => app.activity.searchFocused()).toBe(true);
      await app.shell.type(books.description);
      await expect.poll(async () => (await app.activity.rows()).length).toBe(1);
      await app.shell.press(`${modifier}+1`);
      expect(await app.shell.currentDestination()).toBe('activity');
      await app.shell.press('Escape');
      await expect.poll(() => app.activity.searchFocused()).toBe(true);
      await expect.poll(() => app.activity.month()).toBe(THIS_MONTH);

      // Leave the input so global shortcuts apply again.
      await app.shell.press('Tab');
      await app.shell.press(`${modifier}+4`);
      await expect.poll(() => app.shell.currentDestination()).toBe('explore');
      await app.shell.press(`${modifier}+5`);
      await expect.poll(() => app.shell.currentDestination()).toBe('advisor');
      await expect.poll(() => app.advisor.state()).toBe('ready');
      // Advisor focuses its composer, where navigation shortcuts are suppressed.
      await expect.poll(() => app.shell.focused()).toBe('Ask the Advisor');
      await app.shell.press('Tab');
      await app.shell.press(`${modifier}+1`);
      await expect.poll(() => app.shell.currentDestination()).toBe('home');

      // An open dialog blocks view shortcuts.
      await app.budgets.open();
      await app.budgets.startNew();
      await expect.poll(() => app.budgets.form()).not.toBeNull();
      await app.shell.press(`${modifier}+1`);
      expect(app.shell.location().pathname).toBe('/budgets');
      await app.shell.press('Escape');

      // The desktop menu Settings command (Cmd/Ctrl+,) opens Settings.
      await sendDesktopCommand(page, 'settings');
      await expect.poll(() => app.shell.currentDestination()).toBe('settings');
    });
  });
}

test.describe('theme and language persistence', () => {
  test('choices survive a restart, and system follows the OS scheme and locale', async ({
    app,
    backend,
    browser,
    page,
  }) => {
    await app.settings.open();
    await app.settings.setLanguage('he');
    await app.settings.setAppearance('dark');

    await expect.poll(() => app.shell.direction()).toBe('rtl');
    await expect.poll(() => app.shell.theme()).toBe('dark');
    const restarted = await browser.newPage({ storageState: await page.context().storageState() });
    try {
      const next = createApp(restarted, backend.origin);
      await next.shell.visit('/');
      await expect.poll(() => next.shell.direction()).toBe('rtl');
      await expect.poll(() => next.shell.theme()).toBe('dark');
    } finally {
      await restarted.close();
    }

    // Switching appearance to system follows live OS theme changes.
    await app.settings.setAppearance('system');
    await app.settings.setLanguage('system');

    await page.emulateMedia({ colorScheme: 'dark' });
    await expect.poll(() => app.shell.theme()).toBe('dark');
    await page.emulateMedia({ colorScheme: 'light' });
    await expect.poll(() => app.shell.theme()).toBe('light');

    // A restarted window with system preferences follows the OS scheme and locale.
    const hebrewDark = await browser.newContext({
      locale: 'he-IL',
      colorScheme: 'dark',
      storageState: await page.context().storageState(),
    });
    try {
      const fresh = await hebrewDark.newPage();
      const next = createApp(fresh, backend.origin);
      await next.shell.visit('/');
      await expect.poll(() => next.shell.direction()).toBe('rtl');
      await expect.poll(() => next.shell.theme()).toBe('dark');

      await fresh.emulateMedia({ colorScheme: 'light' });
      await expect.poll(() => next.shell.theme()).toBe('light');
    } finally {
      await hebrewDark.close();
    }
  });
});

test.describe('losing the server', () => {
  test('reports the outage and recovers once the server returns', async ({ app, network }) => {
    await app.home.open();
    await expect.poll(async () => (await app.home.figures()).spending).toBeGreaterThan(0);

    const reconnect = await network.disconnect();
    await app.shell.goTo('budgets');
    // Home already loaded this month's budgets. Request a month outside the cache.
    await app.budgets.previousMonth();
    await expect.poll(() => app.budgets.failedToLoad()).toBe(true);

    await reconnect();
    await app.budgets.retryLoading();
    await expect.poll(() => app.budgets.failedToLoad()).toBe(false);
    await expect.poll(async () => (await app.budgets.rows()).length).toBeGreaterThan(0);

    // Also recovers on Home when the server drops during navigation back.
    const disconnectAgain = await network.disconnect();
    await app.shell.goTo('home');
    await app.home.previousMonth();
    await expect.poll(() => app.home.failedToLoad()).toBe(true);

    await disconnectAgain();
    await app.home.retryLoading();
    await expect.poll(() => app.home.failedToLoad()).toBe(false);
    await expect.poll(async () => (await app.home.figures()).spending).toBeGreaterThan(0);
  });
});

/** Presses Tab until `reached` returns true, bounded to avoid spinning. */
async function tabUntil(
  app: App,
  reached: (name: string) => boolean | Promise<boolean>,
  limit = 80,
) {
  for (let step = 0; step < limit; step++) {
    if (await reached(await app.shell.focused())) return;
    await app.shell.press('Tab');
  }
  throw new Error(
    `Did not reach target control within ${limit} Tabs (at "${await app.shell.focused()}")`,
  );
}

test('command palette restores focus and opens a destination by keyboard', async ({
  app,
  page,
}) => {
  await app.shell.visit('/');
  const home = page.getByRole('navigation').getByRole('link', { name: 'Home', exact: true });
  await home.focus();
  const input = page.getByRole('dialog').getByRole('combobox');
  for (let index = 0; index < 10; index++) {
    await page.keyboard.press('ControlOrMeta+k');
    await expect(input).toBeFocused();
    await input.press('Escape');
    await expect(home).toBeFocused();
  }
  await page.keyboard.press('ControlOrMeta+k');
  await input.fill('budgets');
  await input.press('ArrowDown');
  await input.press('ArrowUp');
  await input.press('Enter');
  await expect.poll(() => app.shell.location().pathname).toBe('/budgets');
});

test('palette finds and opens a merchant beyond the first page', async ({ app, page, backend }) => {
  await app.shell.visit('/');
  const { transactions } = await backend.get<{ transactions: { description: string }[] }>(
    '/transactions?search=Paper%20Moon&limit=1',
  );
  const target =
    transactions[0]?.description === books.description
      ? known.refund.description
      : books.description;
  await page.route('**/api/transactions?*', async (route) => {
    const url = new URL(route.request().url());
    if (url.searchParams.get('search') === 'Paper Moon') url.searchParams.set('limit', '1');
    await route.continue({ url: url.href });
  });
  await page.keyboard.press('ControlOrMeta+k');
  await page.getByRole('dialog').getByRole('combobox').fill('Paper Moon');
  await page.getByRole('option', { name: target, exact: true }).click();
  await expect
    .poll(() => decodeURIComponent(app.shell.location().pathname))
    .toBe(`/explore/merchant/${target}`);
});
