import type { Page } from '@playwright/test';
import type { AccountProgress, SyncDriver, SyncSession, SyncState } from '../contract/sync.ts';
import type { ShellDriver } from '../contract/shell.ts';
import { clean, optionalText } from '../text.ts';

const progressLabels: Record<string, AccountProgress> = {
  Queued: 'waiting',
  'Syncing…': 'syncing',
  'Waiting for code…': 'needs code',
  'Waiting for sign-in…': 'needs sign-in',
};
const sessionStates: Record<string, SyncState> = {
  'Sync in progress': 'running',
  Completed: 'completed',
  Error: 'failed',
  Cancelled: 'cancelled',
};

export function vueSync(page: Page, shell: ShellDriver): SyncDriver {
  const accountRows = page.locator('.sync-account-row');
  const sessions = page.locator('.sync-session');
  // The Sync page shows a card, every other page a bar.
  const running = page.locator('.sync-running, .live-sync-bar:has(.live-sync-bar-elapsed)');
  const outcome = page.locator('.sync-outcome, .live-sync-bar:not(:has(.live-sync-bar-elapsed))');
  const challenge = (title: string) =>
    page.getByRole('dialog').filter({ has: page.locator(`h2:text("${title} — ")`) });
  const code = challenge('Verification code');
  const signIn = challenge('Sign in');
  const accountIn = async (dialog: typeof code) =>
    (await optionalText(dialog.getByRole('heading')))?.split(' — ')[1] ?? null;

  return {
    async open() {
      await shell.visit('/scraping');
      // Waits for content: the placeholders are also absent before the page itself has loaded.
      await page.locator('.sync-account-row, .sync-empty-inline, .ledger-notice').first().waitFor();
    },
    accounts: async () =>
      (
        await accountRows.evaluateAll((items) =>
          items.map((item) =>
            ['strong', '.sync-account-updated'].map(
              (part) => item.querySelector(part)?.textContent ?? '',
            ),
          ),
        )
      ).map(([name, updated]) => ({
        name: clean(name!),
        synced: clean(updated!) !== 'Not synced yet',
      })),
    canSync: () => page.getByRole('button', { name: 'Sync all accounts' }).isEnabled(),
    syncAll: () => page.getByRole('button', { name: 'Sync all accounts' }).click(),
    syncAccount: (name) =>
      page.getByRole('button', { name: `Sync account: ${name}`, exact: true }).click(),
    error: () => optionalText(page.locator('.sync-error > span')),

    async state() {
      const [look] = await page
        .locator('.sync-running, .sync-outcome, .live-sync-bar')
        .evaluateAll((items) =>
          items.map((item) =>
            item.matches('.sync-running, :has(.live-sync-bar-elapsed)')
              ? 'running'
              : item.className,
          ),
        );
      if (!look) return null;
      if (look === 'running') return 'running';
      if (/is-(completed|done)/.test(look)) return 'completed';
      return /is-error/.test(look) ? 'failed' : 'cancelled';
    },
    async progress() {
      const items = await page.locator('.sync-live-accounts > div').evaluateAll((entries) =>
        entries.map((entry) => ({
          name: entry.querySelector('strong')?.textContent ?? '',
          status: entry.querySelector('span')?.textContent ?? '',
          failed: Boolean(entry.querySelector('span.text-destructive')),
        })),
      );
      return Object.fromEntries(
        items.map(({ name, status, failed }) => [
          clean(name),
          failed ? 'failed' : (progressLabels[clean(status)] ?? 'done'),
        ]),
      );
    },
    async result() {
      const [raw] = await outcome.evaluateAll((items) =>
        items.map((item) => ({
          text: item.textContent ?? '',
          categorizationError: item.querySelector('span.text-destructive')?.textContent ?? null,
        })),
      );
      const text = clean(raw?.text ?? '');
      return {
        found: numberBefore(text, 'transactions'),
        added: numberBefore(text, 'new'),
        categorized: numberBefore(text, 'categorized'),
        categorizationError: raw?.categorizationError ? clean(raw.categorizationError) : null,
      };
    },
    dismissResult: () => page.locator('.sync-outcome-dismiss, .live-sync-bar-dismiss').click(),
    cancel: () => running.getByRole('button', { name: 'Cancel' }).click(),

    async history() {
      const items = await sessions.evaluateAll((entries) =>
        entries.map((entry) =>
          ['strong', 'small', '.sync-session-result'].map(
            (part) => entry.querySelector(part)?.textContent ?? '',
          ),
        ),
      );
      return items.map(([title, accounts, summary]) => {
        const [startedBy, state] = clean(title!).split(' · ');
        return {
          startedBy: startedBy as SyncSession['startedBy'],
          state: sessionStates[state!]!,
          accounts: accounts === 'No results' ? [] : clean(accounts!).split(', '),
          succeeded: numberBefore(summary!, 'succeeded'),
          failed: numberBefore(summary!, 'failed'),
          found: numberBefore(summary!, 'transactions'),
          added: numberBefore(summary!, 'new'),
        };
      });
    },
    async newestDetails() {
      const newest = sessions.first();
      const button = newest.getByRole('button');
      if ((await button.getAttribute('aria-expanded')) !== 'true') await button.click();
      const items = await newest.locator('.sync-session-logs > div').evaluateAll((logs) =>
        logs.map((log) => ({
          account: log.querySelector('strong')?.textContent ?? '',
          error: log.querySelector('span.text-destructive')?.textContent ?? null,
        })),
      );
      return items.map(({ account, error }) => ({
        account: clean(account),
        error: error && clean(error),
      }));
    },

    codeRequest: () => accountIn(code),
    async enterCode(value) {
      await code.getByLabel('Verification code', { exact: true }).fill(value);
      await code.getByRole('button', { name: 'Submit' }).click();
    },
    signInRequest: () => accountIn(signIn),
    confirmSignIn: () => signIn.getByRole('button', { name: 'Done' }).click(),
  };
}

/** The 3 in `3 new`, or 0 when it is not mentioned. */
function numberBefore(text: string, word: string): number {
  return Number(text.match(new RegExp(`(\\d+) ${word}`))?.[1] ?? 0);
}
