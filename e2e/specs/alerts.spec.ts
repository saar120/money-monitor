import type { App } from '../drivers/app.ts';
import { telegram } from '../backend/world.ts';
import type { Backend } from '../support/backend.ts';
import { expect, test } from '../support/test.ts';

const SETTINGS = /\/api\/alerts\/settings$/;
const defaults = {
  enabled: true,
  largeCharge: '500',
  unusualChange: '30',
  syncErrors: true,
  summaryDay: '1',
};
const changed = {
  enabled: true,
  largeCharge: '1250',
  unusualChange: '45',
  syncErrors: false,
  summaryDay: '12',
};

test.describe('choosing alerts', () => {
  test('keeps the choices, and goes back to the defaults', async ({ app, backend }) => {
    await app.alerts.open();
    expect(await app.alerts.settings()).toEqual(defaults);
    await app.alerts.change(changed);
    await app.alerts.save();
    await expect.poll(() => app.alerts.outcome()).toBe('done');
    expect(await savedSettings(backend)).toEqual({
      enabled: true,
      largeChargeThreshold: 1250,
      unusualSpendingPercent: 45,
      reportScrapeErrors: false,
      monthlySummary: { enabled: true, dayOfMonth: 12 },
    });

    await app.shell.reload();
    await expect.poll(() => app.alerts.settings()).toEqual(changed);

    await app.alerts.restoreDefaults();
    await expect.poll(() => app.alerts.settings()).toEqual(defaults);
    await app.shell.reload();
    await expect.poll(() => app.alerts.settings()).toEqual(defaults);
  });

  test('turns off the summary, or everything', async ({ app, backend }) => {
    await app.alerts.open();
    await app.alerts.change({ summaryDay: null });
    expect(await app.alerts.canChangeDetails()).toBe(true);
    await app.alerts.change({ enabled: false });
    expect(await app.alerts.canChangeDetails()).toBe(false);
    await app.alerts.save();
    await expect.poll(() => app.alerts.outcome()).toBe('done');
    expect(await savedSettings(backend)).toMatchObject({
      enabled: false,
      monthlySummary: { enabled: false },
    });

    await app.shell.reload();
    await expect
      .poll(() => app.alerts.settings())
      .toEqual({ ...defaults, enabled: false, summaryDay: null });
  });

  test('keeps the choices when saving fails', async ({ app, backend, network }) => {
    await app.alerts.open();
    await app.alerts.change(changed);
    await network.failNextRequest('PATCH', SETTINGS, 500);
    await app.alerts.save();

    await expect.poll(() => app.alerts.outcome()).toBe('failed');
    expect(await app.alerts.settings()).toEqual(changed);
    expect(await savedSettings(backend)).toMatchObject({ largeChargeThreshold: 500 });

    await app.alerts.save();
    await expect.poll(() => app.alerts.outcome()).toBe('done');
    expect(await savedSettings(backend)).toMatchObject({ largeChargeThreshold: 1250 });
  });

  test('comes back after it could not load', async ({ app, network }) => {
    await network.failNextRequest('GET', SETTINGS, 500);
    await app.alerts.open();
    expect(await app.alerts.failedToLoad()).toBe(true);
    // Defaults would look like the saved choices.
    expect(await app.alerts.settings()).toBeNull();

    await app.alerts.retryLoading();
    await expect.poll(() => app.alerts.settings()).toEqual(defaults);
    expect(await app.alerts.failedToLoad()).toBe(false);
  });
});

test.describe('alerts on Telegram', () => {
  test('a test alert arrives once the bot is set up', async ({ app, backend, guard }) => {
    guard.expectFailure(/\/api\/alerts\/test$/, 500);
    await app.alerts.open();
    await app.alerts.sendTest();
    await expect.poll(() => app.alerts.outcome()).toBe('failed');
    expect(await app.alerts.error()).toBeTruthy();

    await connectBot(app, backend);
    // The bot answers the first message, and from then on knows where to write.
    await expect.poll(() => messages(backend)).toHaveLength(1);

    await app.alerts.open();
    await app.alerts.sendTest();
    await expect.poll(() => app.alerts.outcome()).toBe('done');
    expect(messages(backend)).toHaveLength(2);
    expect(messages(backend)[1]).toContain('Test alert');
  });
});

/** Enters the bot in the settings; a restart of the server then connects it. */
async function connectBot(app: App, backend: Backend) {
  await app.settings.open();
  await app.settings.enterSecret('Telegram bot token', telegram.token);
  await app.settings.change({ telegramUsers: String(telegram.userId) });
  await app.settings.save();
  await expect.poll(() => app.settings.saveState()).toBe('saved');
  // Leaving the sample data, which is off already, restarts the bot and changes nothing else.
  await backend.send('POST', '/demo/toggle', { enabled: false });
}

/** What the bot wrote to its owner. */
function messages(backend: Backend): string[] {
  return (
    backend.log().match(new RegExp(`\\[Fake Telegram\\] to ${telegram.userId}: .*`, 'g')) ?? []
  );
}

function savedSettings(backend: Backend) {
  return backend.get('/alerts/settings');
}

test.describe('choosing alerts', () => {
  test('checks limits before saving and discards the draft', async ({ app, page }, info) => {
    test.skip(info.project.name !== 'react');
    await app.alerts.open();
    for (const change of [
      { largeCharge: '' },
      { largeCharge: '-1' },
      { unusualChange: '201' },
      { summaryDay: '1.5' },
      { summaryDay: '29' },
    ]) {
      await app.alerts.change(change);
      await expect(page.getByRole('button', { name: 'Save', exact: true })).toBeDisabled();
      await page.getByRole('button', { name: 'Discard', exact: true }).click();
      expect(await app.alerts.settings()).toEqual(defaults);
    }
  });
});
