import type { Destination } from '../drivers/contract/shell.ts';
import type { Backend } from '../support/backend.ts';
import { expect, test } from '../support/test.ts';

test.use({ world: 'firstRun' });

test.describe('first-run setup', () => {
  test('sends a new install to setup from any address and finishes to Home', async ({
    app,
    backend,
  }) => {
    for (const path of ['/', '/transactions', '/budgets', '/settings']) {
      await app.shell.visit(path);
      await expect.poll(() => app.setup.isOpen()).toBe(true);
      expect(app.shell.location().pathname).toBe('/setup');
      expect(await app.setup.step()).toBe(1);
    }

    await app.setup.next();
    await expect.poll(() => app.setup.step()).toBe(2);
    await app.setup.back();
    await expect.poll(() => app.setup.step()).toBe(1);
    await app.setup.next();
    await expect.poll(() => app.setup.step()).toBe(2);

    await app.setup.finish('later');
    await expect.poll(() => app.setup.isOpen()).toBe(false);
    await expect.poll(() => app.shell.currentDestination()).toBe('home');
    expect(app.shell.location().pathname).toBe('/');
    expect(await settingsState(backend)).toMatchObject({
      needsSetup: false,
      settings: expect.objectContaining({ ONBOARDING_COMPLETED: true }),
    });

    // Reloading afterwards stays in the app instead of returning to setup.
    await app.shell.reload();
    await expect.poll(() => app.shell.currentDestination()).toBe('home');
    expect(await app.setup.isOpen()).toBe(false);
  });

  test('survives a reload in the middle and can finish into adding a first account', async ({
    app,
    backend,
  }) => {
    await app.shell.visit('/explore');
    await expect.poll(() => app.setup.isOpen()).toBe(true);

    await app.setup.setLanguage('he');
    await expect.poll(() => app.shell.direction()).toBe('rtl');
    await app.setup.next();
    await expect.poll(() => app.setup.step()).toBe(2);

    // Reloading mid-setup keeps the language choice and still requires finishing setup.
    await app.shell.reload();
    await expect.poll(() => app.setup.isOpen()).toBe(true);
    await expect.poll(() => app.setup.step()).toBe(1);
    expect(await app.shell.direction()).toBe('rtl');
    expect(await settingsState(backend)).toMatchObject({ needsSetup: true });

    await app.setup.next();
    await expect.poll(() => app.setup.step()).toBe(2);
    await app.setup.finish('add account');

    await expect.poll(() => app.setup.asksForAccount()).toBe(true);
    expect(app.shell.location().pathname).toBe('/accounts');
    expect(app.shell.location().searchParams.get('add')).toBe('1');
    expect(await app.shell.direction()).toBe('rtl');
    expect(await settingsState(backend)).toMatchObject({
      needsSetup: false,
      settings: expect.objectContaining({ ONBOARDING_COMPLETED: true, APP_LANGUAGE: 'he' }),
    });
  });

  test('says when finishing setup failed and lets the user try again', async ({
    app,
    backend,
    network,
  }) => {
    await app.shell.visit('/');
    await expect.poll(() => app.setup.isOpen()).toBe(true);
    await app.setup.next();
    await expect.poll(() => app.setup.step()).toBe(2);

    await network.failNextRequest('POST', /\/api\/settings$/, 500);
    await app.setup.finish('later');
    await expect.poll(() => app.setup.error()).not.toBeNull();
    expect(await app.setup.isOpen()).toBe(true);
    expect(await app.setup.step()).toBe(2);
    expect(await settingsState(backend)).toMatchObject({ needsSetup: true });

    await app.setup.finish('later');
    await expect.poll(() => app.setup.isOpen()).toBe(false);
    await expect.poll(() => app.shell.currentDestination()).toBe('home');
    expect(await settingsState(backend)).toMatchObject({ needsSetup: false });
  });
});

test.describe('sample data after setup', () => {
  test('shows sample data and the banner on every page, then restores empty real data', async ({
    app,
    backend,
    ui,
  }) => {
    await app.shell.visit('/');
    await expect.poll(() => app.setup.isOpen()).toBe(true);
    await app.setup.next();
    await app.setup.finish('later');
    await expect.poll(() => app.shell.currentDestination()).toBe('home');

    expect(await transactionCount(backend)).toBe(0);
    expect(await accountCount(backend)).toBe(0);
    expect(await demoStatus(backend)).toBe(false);

    await app.settings.open();
    await app.settings.setSampleData(true);
    await expect.poll(() => app.settings.showsSampleData()).toBe(true);
    expect(await demoStatus(backend)).toBe(true);
    expect(await transactionCount(backend)).toBeGreaterThan(0);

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
      'categories',
      'alerts',
      'sync',
      'settings',
    ];
    for (const destination of destinations) {
      // React opens Categories from Explore and Settings; it has no place of its own in the sidebar.
      if (ui === 'react' && destination === 'categories') continue;
      await app.shell.goTo(destination);
      await expect.poll(() => app.shell.currentDestination()).toBe(destination);
      expect(await app.settings.showsSampleData()).toBe(true);
    }

    await app.settings.leaveSampleData();
    await expect.poll(() => app.settings.showsSampleData()).toBe(false);
    expect(await demoStatus(backend)).toBe(false);
    expect(await transactionCount(backend)).toBe(0);
    expect(await accountCount(backend)).toBe(0);
    expect(await settingsState(backend)).toMatchObject({ needsSetup: false, demoMode: false });
  });
});

async function settingsState(backend: Backend) {
  return backend.get<{
    needsSetup: boolean;
    demoMode: boolean;
    settings: Record<string, unknown>;
  }>('/settings');
}

async function demoStatus(backend: Backend) {
  return (await backend.get<{ demoMode: boolean }>('/demo/status')).demoMode;
}

async function transactionCount(backend: Backend) {
  return (await backend.get<{ pagination: { total: number } }>('/transactions?limit=1')).pagination
    .total;
}

async function accountCount(backend: Backend) {
  return (await backend.get<{ accounts: unknown[] }>('/accounts')).accounts.length;
}
