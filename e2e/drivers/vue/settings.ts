import type { Page } from '@playwright/test';
import type {
  AppearanceChoice,
  AppSettings,
  LanguageChoice,
  SecretName,
  SettingsDriver,
  UpdateStatus,
} from '../contract/settings.ts';
import type { ShellDriver } from '../contract/shell.ts';
import { clean, optionalText, textOf } from '../text.ts';
import { choose } from './controls.ts';

type Tab = 'general' | 'connections' | 'advanced';
type Kind = 'select' | 'text' | 'number' | 'switch';

const fields: Record<keyof AppSettings, [Tab, Kind, label: string]> = {
  refreshSchedule: ['general', 'select', 'Refresh schedule'],
  customSchedule: ['advanced', 'text', 'Cron Schedule'],
  historyMonths: ['advanced', 'number', 'Transaction history (months)'],
  detailedCardCategories: ['advanced', 'switch', 'Isracard and Amex sectors (slower sync)'],
  aiProvider: ['connections', 'select', 'Provider'],
  aiModel: ['connections', 'select', 'Chat Model'],
  thinking: ['advanced', 'select', 'Thinking Level'],
  unknownMerchants: ['advanced', 'select', 'Unmatched transactions'],
  advisorSteps: ['advanced', 'number', 'Advisor work limit'],
  telegramUsers: ['advanced', 'text', 'Allowed User IDs'],
};
const secrets: Record<SecretName, [Tab, label: string]> = {
  'Anthropic key': ['connections', 'Anthropic Key'],
  'OpenAI key': ['connections', 'OpenAI Key'],
  'Telegram bot token': ['advanced', 'Bot Token'],
  'Master key': ['advanced', 'Master Key'],
};
// The two choices that stay readable while the language changes; both lists follow this order.
const languages: LanguageChoice[] = ['system', 'en', 'he'];
const appearances: AppearanceChoice[] = ['system', 'light', 'dark'];
const appearanceLabels = {
  language: [/^(System default|ברירת המחדל)/, /^(English|אנגלית)$/, /^(Hebrew|עברית)$/],
  appearance: [/^(Follow system|לפי המכשיר)$/, /^(Light|בהיר)$/, /^(Dark|כהה)$/],
};
const updateStates: [RegExp, UpdateStatus['state']][] = [
  [/^Checking/, 'checking'],
  [/ available$/, 'available'],
  [/^Downloading/, 'downloading'],
  [/ready to install$/, 'ready'],
  [/up to date$/, 'up to date'],
  [/^Update error/, 'failed'],
  [/^Updates are available in the installed/, 'unavailable'],
];

export function vueSettings(page: Page, shell: ShellDriver): SettingsDriver {
  const toolbar = page.locator('#toolbar-actions');
  const updates = page.locator('#settings-updates');
  const mobile = page.locator('#settings-mobile');
  const household = page.locator('#settings-household');
  const member = (name: string) =>
    household
      .locator('.household-member')
      .filter({ has: page.locator('span').getByText(name, { exact: true }) });
  const rules = household.locator('[data-household-section="rules"]');
  const phone = (name: string) =>
    mobile
      .locator('.justify-between')
      .filter({ has: page.locator('p.truncate').getByText(name, { exact: true }) });
  const demoSwitch = page.getByRole('switch', { name: 'Demo mode' });

  const show = (tab: Tab) => page.locator(`[data-settings-tab="${tab}"]`).click();
  const field = (kind: Kind, name: string) =>
    kind === 'select' || kind === 'switch'
      ? page.getByRole(kind === 'select' ? 'combobox' : 'switch', { name, exact: true })
      : page.getByLabel(name, { exact: true });

  async function pick(index: 0 | 1, option: number) {
    await show('general');
    await page.locator('#settings-general').getByRole('combobox').nth(index).click();
    await page.getByRole('option').nth(option).click();
  }
  async function picked(index: 0 | 1, labels: RegExp[]) {
    await show('general');
    const shown = await textOf(page.locator('#settings-general').getByRole('combobox').nth(index));
    return labels.findIndex((label) => label.test(shown));
  }
  /** Reads one setting from its tab. A saved key puts a check mark next to its provider. */
  async function read(key: keyof AppSettings) {
    const [tab, kind, label] = fields[key];
    await show(tab);
    const control = field(kind, label);
    if (key === 'thinking' && !(await control.count())) return null;
    if (kind === 'switch') return (await control.getAttribute('aria-checked')) === 'true';
    if (kind === 'select') return (await textOf(control)).replace(/ ✓$/, '');
    const value = await control.inputValue();
    return kind === 'number' ? Number(value) : value;
  }

  return {
    async open() {
      await shell.visit('/settings');
      // Waits for content: the loading text is also absent before the page itself has loaded.
      await page.locator('[data-settings-tab], .settings-page > [role="alert"]').first().waitFor();
    },
    loadError: () => optionalText(page.locator('.settings-page > [role="alert"]')),
    retryLoading: () => page.locator('.settings-page > [role="alert"] button').click(),

    setLanguage: (choice) => pick(0, languages.indexOf(choice)),
    language: async () => languages[await picked(0, appearanceLabels.language)]!,
    setAppearance: (choice) => pick(1, appearances.indexOf(choice)),
    appearance: async () => appearances[await picked(1, appearanceLabels.appearance)]!,
    isDark: () => page.evaluate(() => document.documentElement.dataset.theme === 'dark'),

    async settings() {
      const values: Partial<Record<keyof AppSettings, unknown>> = {};
      for (const key of Object.keys(fields) as (keyof AppSettings)[]) values[key] = await read(key);
      return values as unknown as AppSettings;
    },
    async change(changes) {
      for (const [key, value] of Object.entries(changes)) {
        if (value == null) continue;
        const [tab, kind, label] = fields[key as keyof AppSettings];
        await show(tab);
        const control = field(kind, label);
        if (kind === 'switch') await control.setChecked(value as boolean);
        else if (kind !== 'select') await control.fill(String(value));
        else {
          await control.click();
          await page
            .getByRole('option')
            .filter({ hasText: new RegExp(`^\\s*${escape(String(value))}\\s*✓?\\s*$`) })
            .click();
        }
      }
    },
    async enterSecret(name, value) {
      const [tab, label] = secrets[name];
      await show(tab);
      await page.getByLabel(label, { exact: true }).fill(value);
    },
    async secretHint(name) {
      const [tab, label] = secrets[name];
      await show(tab);
      const input = page.getByLabel(label, { exact: true });
      return (await input.inputValue()) || ((await input.getAttribute('placeholder')) ?? '');
    },
    async aiSignIn() {
      await show('connections');
      return textOf(page.locator('#settings-ai span', { hasText: /^\s*Auth:/ }).locator('strong'));
    },
    save: () => toolbar.getByRole('button').click(),
    async saveState() {
      const outcome = toolbar.locator('.text-success, .text-destructive');
      if (!(await outcome.count())) return 'none';
      return (await toolbar.locator('.text-destructive').count()) ? 'failed' : 'saved';
    },

    async members() {
      await show('general');
      const items = await household.locator('.household-member').evaluateAll((rows) =>
        rows.map((row) => {
          const [name, inactive] = [...row.children].map((part) => part.textContent ?? '');
          return { name: name!, active: !/Inactive/.test(inactive!) };
        }),
      );
      return items.map(({ name, active }) => ({ name: clean(name), active }));
    },
    async addMember(name) {
      await show('general');
      await household.getByLabel('New member name').last().fill(name);
      await household.getByRole('button', { name: 'Add member' }).click();
    },
    async renameMember(name, newName) {
      await show('general');
      await member(name).getByRole('button', { name: 'Rename' }).click();
      // The row being edited has no name to find it by; its field comes first.
      const input = household.locator('.household-member input');
      await input.fill(newName);
      await input.press('Enter');
    },
    async removeMember(name) {
      await show('general');
      await household.getByRole('button', { name: `Deactivate member: ${name}` }).click();
    },
    async activeRules() {
      await show('advanced');
      const items = await rules
        .getByRole('switch')
        .evaluateAll((switches) =>
          switches.map((item) => [
            item.getAttribute('aria-label') ?? '',
            item.getAttribute('aria-checked') ?? '',
          ]),
        );
      return items.filter(([, on]) => on === 'true').map(([name]) => name!);
    },
    async addRule({ name, descriptionContains, category, owner }) {
      await show('advanced');
      await rules.getByLabel('Rule name', { exact: true }).last().fill(name);
      await rules
        .getByLabel('Description contains', { exact: true })
        .last()
        .fill(descriptionContains ?? '');
      if (category) await choose(page, rules.getByLabel('Any category'), category);
      await choose(page, rules.getByLabel('Target owner'), owner === 'Shared' ? 'Together' : owner);
      await rules.getByRole('button', { name: 'Add rule' }).click();
    },
    async setRuleActive(name, active) {
      await show('advanced');
      // The switch follows only once the server answered.
      const toggle = rules.getByRole('switch', { name, exact: true });
      if ((await toggle.getAttribute('aria-checked')) !== String(active)) await toggle.click();
    },
    async deleteRule(name) {
      await show('advanced');
      await rules.getByRole('button', { name: `Delete rule: ${name}` }).click();
    },
    async applyRules() {
      await show('advanced');
      await rules.getByRole('button', { name: 'Apply rules' }).click();
    },
    async rulesApplied() {
      const message = await optionalText(rules.locator('.text-success'));
      return message === null ? null : Number.parseInt(message, 10);
    },

    showsSampleData: async () => (await page.locator('.demo-banner').count()) > 0,
    async setSampleData(on) {
      await show('advanced');
      // The switch follows only after the page was loaded again.
      if ((await demoSwitch.getAttribute('aria-checked')) !== String(on)) await demoSwitch.click();
    },
    async leaveSampleData() {
      // The page loads again; a blank page has no banner either, so wait for the load itself.
      await Promise.all([page.waitForEvent('load'), page.locator('.demo-banner button').click()]);
    },

    async updates() {
      const text = clean((await updates.locator('p.text-\\[12px\\]').allInnerTexts()).join());
      return {
        installed: await textOf(updates.locator('code')),
        state: updateStates.find(([pattern]) => pattern.test(text))?.[1] ?? 'none',
        version: text.match(/v(\d[\w.-]*)/)?.[1] ?? null,
        percent: text.includes('%') ? Number.parseInt(text.match(/(\d+)%/)![1]!, 10) : null,
      };
    },
    checkForUpdates: () => updates.getByRole('button', { name: 'Check Now' }).click(),
    installUpdate: () => updates.getByRole('button', { name: 'Install & Restart' }).click(),
    automaticUpdates: async () =>
      (await updates.getByRole('switch').getAttribute('aria-checked')) === 'true',
    setAutomaticUpdates: (on) => updates.getByRole('switch').setChecked(on),

    async mobileAccess() {
      await show('connections');
      const [connection, phones] = await Promise.all([
        textOf(mobile.locator('.text-\\[14px\\].items-center').first()),
        mobile.locator('.justify-between:has(p.truncate)').evaluateAll((rows) =>
          rows.map((row) => ({
            name: row.querySelector('p.truncate')?.textContent ?? '',
            note: row.querySelector('p.truncate + p')?.textContent ?? '',
          })),
        ),
      ]);
      const named = phones.map(({ name, note }) => ({ name: clean(name), note: clean(note) }));
      const waiting = (note: string) => note.startsWith('Approval expires');
      return {
        enabled: (await mobile.getByRole('switch').getAttribute('aria-checked')) === 'true',
        connection,
        requests: named.filter(({ note }) => waiting(note)).map(({ name }) => name),
        devices: named
          .filter(({ note }) => !waiting(note))
          .map(({ name, note }) => ({ name, revoked: note.startsWith('Revoked') })),
      };
    },
    async setMobileAccess(on) {
      await show('connections');
      // The switch follows only once the shell answered.
      const toggle = mobile.getByRole('switch');
      if ((await toggle.getAttribute('aria-checked')) !== String(on)) await toggle.click();
    },
    retryMobileAccess: () => mobile.getByRole('button', { name: 'Retry' }).click(),
    showPairingCode: () =>
      mobile.getByRole('button', { name: /^(Pair iPhone|Refresh code)$/ }).click(),
    pairingCodeShown: async () => (await mobile.locator('img').count()) > 0,
    approvePhone: (name) => phone(name).getByRole('button', { name: 'Approve' }).click(),
    rejectPhone: (name) => phone(name).getByRole('button', { name: 'Reject' }).click(),
    async revokePhone(name) {
      await phone(name).getByRole('button', { name: 'Revoke' }).click();
      await page.getByRole('alertdialog').getByRole('button', { name: 'Revoke access' }).click();
    },
  };
}

function escape(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
