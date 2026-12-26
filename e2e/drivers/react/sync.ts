import type { Page } from '@playwright/test';
import type { AccountProgress, SyncDriver, SyncSession, SyncState } from '../contract/sync.ts';
import type { ShellDriver } from '../contract/shell.ts';
import { clean, optionalText } from '../text.ts';

const progress: Record<string, AccountProgress> = {
  queued: 'waiting',
  scraping: 'syncing',
  'waiting-otp': 'needs code',
  'waiting-login': 'needs sign-in',
  done: 'done',
  error: 'failed',
};
function state(value: string): SyncState {
  if (value === 'running' || value === 'cancelled' || value === 'completed') return value;
  return 'failed';
}
function count(text: string | null | undefined) {
  return Number(text?.match(/\d+/)?.[0] ?? 0);
}

export function reactSync(page: Page, shell: ShellDriver): SyncDriver {
  const content = page.locator('[data-sync-page]');
  const all = content.getByRole('button', { name: 'Sync all', exact: true });
  const sessions = content.locator('[data-session]');
  const outcome = content.locator('[data-outcome]');
  const dock = page.locator('[data-dock-outcome]');
  const code = page.getByRole('dialog', { name: 'Enter verification code' });
  const login = page.getByRole('dialog', { name: /^Sign in to / });
  async function showResult() {
    if (!(await outcome.count())) await dock.click();
    await outcome.waitFor();
  }
  return {
    async open() {
      await shell.visit('/scraping');
      await content.waitFor();
    },
    async accounts() {
      const rows = await content.locator('[data-sync-account]').evaluateAll((nodes) =>
        nodes.map((node) => ({
          name: node.querySelector('bdi')?.textContent ?? '',
          synced: Boolean(node.querySelector('time[datetime]')),
        })),
      );
      return rows.map((row) => ({ ...row, name: clean(row.name) }));
    },
    canSync: async () => (await all.isVisible()) && (await all.isEnabled()),
    syncAll: () => all.click(),
    syncAccount: (name) =>
      content.getByRole('button', { name: `Sync account: ${name}`, exact: true }).click(),
    error: () => optionalText(content.getByRole('alert').locator('span').first()),
    async state() {
      const [value] = await page
        .locator(
          '[data-progress], [data-outcome], [data-dock-running], [data-dock-outcome], [data-code-account]',
        )
        .evaluateAll((nodes) =>
          nodes.map(
            (node) =>
              node.getAttribute('data-outcome') ??
              node.getAttribute('data-dock-outcome') ??
              'running',
          ),
        );
      return value ? state(value) : null;
    },
    async progress() {
      const rows = await content.locator('[data-stage]').evaluateAll((nodes) =>
        nodes.map((node) => ({
          name: node.querySelector('bdi')?.textContent ?? '',
          stage: node.getAttribute('data-stage') ?? '',
        })),
      );
      const statuses: Record<string, AccountProgress> = {};
      for (const { name, stage } of rows) {
        const status = progress[stage];
        if (!status) throw new Error(`Unknown sync stage: ${stage}`);
        statuses[clean(name)] = status;
      }
      return statuses;
    },
    async result() {
      await showResult();
      const number = async (key: string) =>
        count(await optionalText(outcome.locator(`[data-${key}]`)));
      return {
        found: await number('found'),
        added: await number('added'),
        categorized: await number('categorized'),
        categorizationError: await optionalText(outcome.locator('[data-categorization-error]')),
      };
    },
    async dismissResult() {
      await showResult();
      await outcome.getByRole('button', { name: 'Dismiss' }).click();
      await outcome.waitFor({ state: 'hidden' });
    },
    async cancel() {
      const panel = (await content.count()) ? content : page;
      // The sidebar shows the button only under the pointer or with focus inside.
      if (panel === page) await page.locator('[data-dock-running]').hover();
      await panel.getByRole('button', { name: 'Cancel sync', exact: true }).click();
    },
    async history() {
      const rows = await sessions.evaluateAll((nodes) =>
        nodes.map((node) => {
          const read = (key: string) => node.querySelector(`[data-${key}]`)?.textContent;
          return {
            startedBy: read('trigger'),
            status: node.getAttribute('data-session') ?? '',
            accounts: Array.from(
              node.querySelectorAll('button bdi:not([dir])'),
              (item) => item.textContent ?? '',
            ),
            succeeded: read('ok'),
            failed: read('failed'),
            found: read('found'),
            added: read('added'),
          };
        }),
      );
      return rows.map((row) => ({
        startedBy: clean(row.startedBy ?? '') as SyncSession['startedBy'],
        state: state(row.status),
        accounts: row.accounts.map(clean),
        succeeded: count(row.succeeded),
        failed: count(row.failed),
        found: count(row.found),
        added: count(row.added),
      }));
    },
    async newestDetails() {
      const newest = sessions.first();
      const button = newest.getByRole('button');
      if ((await button.getAttribute('aria-expanded')) !== 'true') await button.click();
      const rows = await newest.locator('[data-log]').evaluateAll((nodes) =>
        nodes.map((node) => ({
          account: node.querySelector('bdi')?.textContent ?? '',
          error: node.querySelector('[data-reason]')?.textContent ?? null,
        })),
      );
      return rows.map((row) => ({
        account: clean(row.account),
        error: row.error && clean(row.error),
      }));
    },
    async codeRequest() {
      const input = code.getByLabel('Verification code', { exact: true });
      return (await input.isVisible()) ? input.getAttribute('data-code-account') : null;
    },
    async enterCode(value) {
      await code.getByLabel('Verification code', { exact: true }).fill(value);
      await code.getByRole('button', { name: 'Submit' }).click();
    },
    signInRequest: async () =>
      (await optionalText(login.getByRole('heading')))?.replace(/^Sign in to /, '') ?? null,
    confirmSignIn: () => login.getByRole('button', { name: 'Done' }).click(),
  };
}
