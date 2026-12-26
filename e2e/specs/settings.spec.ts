import { ADVISOR_ANSWER } from '../backend/fake-ai.ts';
import type { App } from '../drivers/app.ts';
import type { Backend } from '../support/backend.ts';
import { savedTransaction } from '../support/data.ts';
import { installedUpdate, reportUpdate, scanPairingCode } from '../support/desktop.ts';
import { expect, known, test } from '../support/test.ts';

test.describe('language and appearance', () => {
  test('apply at once and stay after a reload', async ({ app }) => {
    await app.settings.open();
    await app.settings.setLanguage('he');
    await expect.poll(() => app.shell.direction()).toBe('rtl');
    await app.settings.setAppearance('dark');
    await expect.poll(() => app.settings.isDark()).toBe(true);

    await app.shell.reload();
    expect(await app.shell.direction()).toBe('rtl');
    expect(await app.settings.isDark()).toBe(true);
    await expect.poll(() => app.settings.language()).toBe('he');
    expect(await app.settings.appearance()).toBe('dark');

    await app.settings.setLanguage('en');
    await expect.poll(() => app.shell.direction()).toBe('ltr');
    await app.settings.setAppearance('light');
    await expect.poll(() => app.settings.isDark()).toBe(false);
  });
});

test.describe('saving', () => {
  test('keeps a rejected custom schedule for correction', async ({ app, ui, page, guard }) => {
    test.skip(ui !== 'react', 'The React form displays the schedule error inline.');
    await app.settings.open();
    await app.settings.change({ refreshSchedule: 'Every day at 18:00' });
    await app.settings.change({ refreshSchedule: 'Custom schedule' });
    const cron = page.locator('#SCRAPE_CRON');
    await expect(cron).toHaveValue('0 18 * * *');
    await app.settings.change({ customSchedule: 'wrong' });
    guard.expectFailure(/\/api\/settings$/, 400);
    await app.settings.save();
    await expect(page.getByText('Invalid cron schedule', { exact: true })).toBeVisible();
    await expect(cron).toHaveValue('wrong');
  });

  test('keeps every kind of setting', async ({ app }) => {
    const changes = {
      refreshSchedule: 'Every day at 18:00',
      historyMonths: 6,
      detailedCardCategories: true,
      aiModel: 'Claude Opus 4.6',
      thinking: 'High',
      unknownMerchants: 'Review locally',
      advisorSteps: 12,
      telegramUsers: '4242',
    } as const;
    await app.settings.open();
    const before = await app.settings.settings();
    await app.settings.change(changes);
    await app.shell.reload();
    // Nothing is kept without saving.
    await expect.poll(() => app.settings.settings()).toEqual(before);

    await app.settings.change(changes);
    await saveSettings(app);
    await app.shell.reload();
    await expect
      .poll(() => app.settings.settings())
      .toEqual({ ...before, ...changes, customSchedule: '0 18 * * *' });
  });

  test('switches the Advisor to another provider', async ({ app, backend }) => {
    await app.settings.open();
    await app.settings.change({ aiProvider: 'OpenAI', aiModel: 'GPT-4.1' });
    await app.settings.enterSecret('OpenAI key', 'sk-e2e-openai-1234');
    await saveSettings(app);

    await app.shell.reload();
    await expect
      .poll(() => app.settings.settings())
      .toMatchObject({ aiProvider: 'OpenAI', aiModel: 'GPT-4.1' });
    expect(await app.settings.aiSignIn()).toBe('API Key');
    expect(await savedSettings(backend)).toMatchObject({
      AI_PROVIDER: 'openai',
      AI_CHAT_MODEL: 'gpt-4.1',
    });
  });

  test('never shows a saved secret again', async ({ app, backend, page }) => {
    const key = 'sk-ant-e2e-secret-9876';
    await app.settings.open();
    await app.settings.enterSecret('Anthropic key', key);
    await saveSettings(app);

    const answers: Promise<string>[] = [];
    const record = (response: {
      url(): string;
      headers(): Record<string, string>;
      text(): Promise<string>;
    }) => {
      if (
        response.url().includes('/api/') &&
        !response.headers()['content-type']?.includes('text/event-stream')
      )
        answers.push(response.text());
    };
    page.once('framenavigated', () => page.on('response', record));
    await app.shell.reload();
    await expect.poll(() => app.settings.secretHint('Anthropic key')).toBe('****9876');
    page.off('response', record);
    expect((await Promise.all(answers)).join()).not.toContain(key);

    // Saving again without typing the key does not replace it with its mask.
    await app.settings.change({ advisorSteps: 9 });
    await saveSettings(app);
    expect(await savedSettings(backend)).toMatchObject({
      ANTHROPIC_API_KEY: '****9876',
      AI_MAX_TURNS: 9,
    });
    await app.advisor.open();
    await app.advisor.ask('Still there?');
    await expect.poll(async () => (await app.advisor.messages()).at(-1)?.text).toBe(ADVISOR_ANSWER);
  });

  test('says when it failed and works the next time', async ({ app, backend, network }) => {
    await app.settings.open();
    await app.settings.change({ historyMonths: 9 });
    await network.failNextRequest('POST', /\/api\/settings$/, 500);
    await app.settings.save();
    await expect.poll(() => app.settings.saveState()).toBe('failed');
    expect(await savedSettings(backend)).toMatchObject({ SCRAPE_START_DATE_MONTHS_BACK: 3 });

    // What was changed is still there.
    await saveSettings(app);
    expect(await savedSettings(backend)).toMatchObject({ SCRAPE_START_DATE_MONTHS_BACK: 9 });
  });

  test('is not offered when the settings did not load', async ({ app, network, ui }) => {
    await app.accounts.open();
    await network.failNextRequest('GET', /\/api\/settings$/, 500);
    if (ui === 'react') {
      // The window already holds the settings here. A new one reads them twice while it starts.
      await network.failNextRequest('GET', /\/api\/settings$/, 500);
      await app.settings.open();
    } else await app.shell.goTo('settings');
    await expect.poll(() => app.settings.loadError()).not.toBeNull();
    await app.settings.retryLoading();
    await expect.poll(() => app.settings.loadError()).toBeNull();
    expect(await app.settings.settings()).toMatchObject({ historyMonths: 3 });
  });
});

test.describe('household', () => {
  const COFFEE = known.coffee.description;

  test('gains a person who can own purchases, and renames them everywhere', async ({ app }) => {
    await app.settings.open();
    await app.settings.addMember('Robin');
    await expect
      .poll(() => app.settings.members())
      .toEqual([
        { name: 'Member 1', active: true },
        { name: 'Member 2', active: true },
        { name: 'Robin', active: true },
      ]);

    await app.activity.open();
    await app.activity.openTransaction(COFFEE);
    await app.activity.edit({ owner: 'Robin' });
    await expect.poll(() => app.activity.saveState()).toBe('saved');

    await app.settings.open();
    await app.settings.renameMember('Robin', 'Robin Lee');
    await expect
      .poll(async () => (await app.settings.members()).map(({ name }) => name))
      .toContain('Robin Lee');
    await app.activity.open();
    await app.activity.openTransaction(COFFEE);
    await expect.poll(async () => (await app.activity.details())?.owner).toBe('Robin Lee');
  });

  test('keeps a person until their accounts are moved, and their purchases after', async ({
    app,
    guard,
    backend,
    page,
  }) => {
    const member2 = async () =>
      (await app.settings.members()).find(({ name }) => name === 'Member 2')?.active;
    await app.activity.open();
    await app.activity.openTransaction(COFFEE);
    await app.activity.edit({ owner: 'Member 2' });
    await expect.poll(() => app.activity.saveState()).toBe('saved');

    await app.settings.open();
    guard.expectFailure(/\/api\/members\/2$/, 409);
    const refused = page.waitForResponse((response) => response.status() === 409);
    await app.settings.removeMember('Member 2');
    await refused;
    await app.shell.reload();
    await expect.poll(member2).toBe(true);

    await app.accounts.open();
    await app.accounts.openAccount('Max Visa');
    await app.accounts.edit({ owner: 'Member 1' });
    await expect
      .poll(async () => (await app.accounts.accounts()).some(({ owner }) => owner === 'Member 2'))
      .toBe(false);
    await app.settings.open();
    await app.settings.removeMember('Member 2');
    await expect.poll(member2).toBe(false);
    await app.shell.reload();
    await expect.poll(member2).toBe(false);
    expect(await savedTransaction(backend, COFFEE)).toMatchObject({
      expenseOwnerType: 'member',
      expenseOwnerMemberId: 2,
    });
  });

  test('decides owners by rule, but never over a choice made by hand', async ({ app, backend }) => {
    const owner = async (description: string) =>
      (await savedTransaction(backend, description)).expenseOwnerType;
    await app.activity.open();
    await app.activity.openTransaction(known.books.description);
    await app.activity.edit({ owner: 'Member 2' });
    await expect.poll(() => app.activity.saveState()).toBe('saved');

    await app.settings.open();
    await app.settings.addRule({
      name: 'Moon',
      descriptionContains: 'paper moon',
      owner: 'Shared',
    });
    await expect.poll(() => app.settings.activeRules()).toEqual(['Moon']);
    // A new rule changes nothing by itself.
    expect(await owner(known.refund.description)).toBe('member');
    await app.settings.applyRules();
    await expect.poll(() => app.settings.rulesApplied()).toBeGreaterThan(0);
    expect(await owner(known.refund.description)).toBe('shared');
    expect(await owner(known.books.description)).toBe('member');
    expect(await owner(COFFEE)).toBe('member');

    await app.settings.setRuleActive('Moon', false);
    await expect.poll(() => app.settings.activeRules()).toEqual([]);
    await app.settings.applyRules();
    await expect.poll(() => owner(known.refund.description)).toBe('member');

    await app.settings.deleteRule('Moon');
    await expect.poll(() => savedRules(backend)).toEqual([]);
  });
});

test.describe('sample data', () => {
  test('stands apart from the real data', async ({ app, backend }) => {
    const realTotal = (
      await backend.get<{ pagination: { total: number } }>('/transactions?limit=1')
    ).pagination.total;
    await app.settings.open();
    expect(await app.settings.showsSampleData()).toBe(false);
    await app.settings.setSampleData(true);
    await expect.poll(() => app.settings.showsSampleData()).toBe(true);
    await app.settings.addMember('Guest');
    await expect.poll(() => app.settings.members()).toContainEqual({ name: 'Guest', active: true });

    await app.activity.open();
    await expect.poll(() => app.settings.showsSampleData()).toBe(true);
    await expect.poll(() => app.activity.count()).toBeGreaterThan(0);
    await app.activity.search(known.coffee.description);
    await expect.poll(() => app.activity.count()).toBe(0);

    await app.shell.goTo('home');
    await expect.poll(() => app.shell.currentDestination()).toBe('home');
    expect(await app.settings.showsSampleData()).toBe(true);

    await app.settings.leaveSampleData();
    await expect.poll(() => app.settings.showsSampleData()).toBe(false);
    expect(await backend.get<{ demoMode: boolean }>('/demo/status')).toEqual({ demoMode: false });
    expect(
      (await backend.get<{ pagination: { total: number } }>('/transactions?limit=1')).pagination
        .total,
    ).toBe(realTotal);
    expect(await savedTransaction(backend, known.coffee.description)).toMatchObject({
      chargedAmount: known.coffee.amount,
    });
    await app.settings.open();
    await expect
      .poll(async () => (await app.settings.members()).map(({ name }) => name))
      .toEqual(['Member 1', 'Member 2']);
  });

  test('stays real when the switch failed', async ({ app, backend, network }) => {
    await app.settings.open();
    await network.failNextRequest('POST', /\/api\/demo\/toggle$/, 500);
    await app.settings.setSampleData(true);
    await expect.poll(() => app.settings.saveState()).toBe('failed');
    expect(await app.settings.showsSampleData()).toBe(false);
    expect(await backend.get<{ demoMode: boolean }>('/demo/status')).toEqual({ demoMode: false });

    await app.shell.reload();
    await expect.poll(() => app.settings.members()).toHaveLength(2);
    expect(await app.settings.showsSampleData()).toBe(false);
    expect(await backend.get<{ demoMode: boolean }>('/demo/status')).toEqual({ demoMode: false });
  });
});

test.describe('updates', () => {
  test.use({ desktop: { platform: 'darwin', update: '10.0.0' } });

  test('are found, downloaded and installed', async ({ app, page }) => {
    const update = (state: string, percent: number | null = null) => ({
      installed: expect.stringContaining('9.9.9-e2e'),
      state,
      version: '10.0.0',
      percent,
    });
    await app.settings.open();
    await app.settings.checkForUpdates();
    await expect.poll(() => app.settings.updates()).toEqual(update('available'));
    await reportUpdate(page, { status: 'downloading', version: '10.0.0', percent: 40 });
    await expect
      .poll(() => app.settings.updates())
      .toMatchObject({
        installed: expect.stringContaining('9.9.9-e2e'),
        state: 'downloading',
        percent: 40,
      });

    // The download goes on while the user is elsewhere.
    await app.shell.goTo('budgets');
    await expect.poll(() => app.shell.currentDestination()).toBe('budgets');
    await reportUpdate(page, { status: 'ready', version: '10.0.0' });
    await app.shell.goTo('settings');
    await expect.poll(() => app.shell.currentDestination()).toBe('settings');
    await expect.poll(() => app.settings.updates()).toEqual(update('ready'));
    expect(await installedUpdate(page)).toBe(false);
    await app.settings.installUpdate();
    await expect.poll(() => installedUpdate(page)).toBe(true);
  });

  test('can be left to the user', async ({ app }) => {
    await app.settings.open();
    await expect.poll(() => app.settings.automaticUpdates()).toBe(true);
    await app.settings.setAutomaticUpdates(false);
    await app.shell.goTo('budgets');
    await expect.poll(() => app.shell.currentDestination()).toBe('budgets');
    await app.shell.goTo('settings');
    await expect.poll(() => app.shell.currentDestination()).toBe('settings');
    await expect.poll(() => app.settings.automaticUpdates()).toBe(false);
  });
});

test.describe('when the update check fails', () => {
  test.use({ desktop: { platform: 'win32', failedUpdateCheck: 'No connection' } });

  test('it can be repeated', async ({ app }) => {
    await app.settings.open();
    await app.settings.checkForUpdates();
    await expect.poll(async () => (await app.settings.updates()).state).toBe('failed');
    await app.settings.checkForUpdates();
    await expect.poll(async () => (await app.settings.updates()).state).toBe('up to date');
  });
});

test.describe('mobile access', () => {
  test.use({ desktop: { platform: 'darwin' } });

  test('pairs a phone after approval and ends its access', async ({ app, page }) => {
    const oldPhone = { name: 'Old iPhone', revoked: false };
    await app.settings.open();
    expect(await app.settings.mobileAccess()).toMatchObject({ enabled: false, requests: [] });
    await app.settings.setMobileAccess(true);
    await expect
      .poll(() => app.settings.mobileAccess())
      .toMatchObject({ enabled: true, devices: [oldPhone] });
    await app.settings.showPairingCode();
    await expect.poll(() => app.settings.pairingCodeShown()).toBe(true);

    await scanPairingCode(page, 'Stranger');
    await expect
      .poll(async () => (await app.settings.mobileAccess()).requests)
      .toEqual(['Stranger']);
    await app.settings.rejectPhone('Stranger');
    await expect
      .poll(() => app.settings.mobileAccess())
      .toMatchObject({ requests: [], devices: [oldPhone] });

    await scanPairingCode(page, 'Kitchen iPhone');
    await expect
      .poll(async () => (await app.settings.mobileAccess()).requests)
      .toEqual(['Kitchen iPhone']);
    await app.settings.approvePhone('Kitchen iPhone');
    await expect
      .poll(() => app.settings.mobileAccess())
      .toMatchObject({
        requests: [],
        devices: [oldPhone, { name: 'Kitchen iPhone', revoked: false }],
      });

    await app.settings.revokePhone('Old iPhone');
    await expect
      .poll(async () => (await app.settings.mobileAccess()).devices)
      .toEqual([
        { name: 'Old iPhone', revoked: true },
        { name: 'Kitchen iPhone', revoked: false },
      ]);
  });
});

test.describe('mobile access without Tailscale', () => {
  test.use({ desktop: { platform: 'darwin', tailscaleMissing: true } });

  test('says so and connects once it is there', async ({ app }) => {
    await app.settings.open();
    await app.settings.setMobileAccess(true);
    await expect
      .poll(async () => (await app.settings.mobileAccess()).connection)
      .toMatch(/Tailscale/);
    await app.settings.retryMobileAccess();
    await app.settings.showPairingCode();
    await expect.poll(() => app.settings.pairingCodeShown()).toBe(true);
  });
});

async function saveSettings(app: App) {
  await app.settings.save();
  await expect.poll(() => app.settings.saveState()).toBe('saved');
}

async function savedSettings(backend: Backend) {
  const { settings } = await backend.get<{ settings: Record<string, unknown> }>('/settings');
  return settings;
}

async function savedRules(backend: Backend) {
  const { rules } = await backend.get<{ rules: { name: string }[] }>('/ownership/rules');
  return rules.map(({ name }) => name);
}

test('refreshes the key hint and preserves it when typing is undone', async ({
  app,
  ui,
  backend,
}) => {
  test.skip(ui !== 'react', 'Immediate key hints are part of the React settings page.');
  await app.settings.open();
  await app.settings.enterSecret('Anthropic key', 'synthetic-secret-7744');
  await saveSettings(app);
  await expect.poll(() => app.settings.secretHint('Anthropic key')).toBe('****7744');
  await app.settings.enterSecret('Anthropic key', 'temporary');
  await app.settings.enterSecret('Anthropic key', '');
  await app.settings.change({ advisorSteps: 11 });
  await saveSettings(app);
  expect(await savedSettings(backend)).toMatchObject({ ANTHROPIC_API_KEY: '****7744' });
});
