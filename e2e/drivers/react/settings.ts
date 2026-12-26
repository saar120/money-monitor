import type { Page, Locator } from '@playwright/test';
import type {
  AppSettings,
  SettingsDriver,
  SecretName,
  UpdateStatus,
  LanguageChoice,
  AppearanceChoice,
} from '../contract/settings.ts';
import type { ShellDriver } from '../contract/shell.ts';
import { optionalText, textOf } from '../text.ts';
import { choose } from './controls.ts';

const fields: Record<keyof AppSettings, [string, string]> = {
  refreshSchedule: ['syncing', 'schedule'],
  customSchedule: ['syncing', 'SCRAPE_CRON'],
  historyMonths: ['syncing', 'SCRAPE_START_DATE_MONTHS_BACK'],
  detailedCardCategories: ['syncing', 'ISRACARD_SECTORS'],
  aiProvider: ['advisor', 'AI_PROVIDER'],
  aiModel: ['advisor', 'AI_CHAT_MODEL'],
  thinking: ['advisor', 'AI_THINKING_LEVEL'],
  unknownMerchants: ['advisor', 'CATEGORIZATION_PROVIDER'],
  advisorSteps: ['advisor', 'AI_MAX_TURNS'],
  telegramUsers: ['telegram', 'TELEGRAM_ALLOWED_USERS'],
};
const secrets: Record<SecretName, [string, string]> = {
  'Anthropic key': ['advisor', 'ANTHROPIC_API_KEY'],
  'OpenAI key': ['advisor', 'OPENAI_API_KEY'],
  'Telegram bot token': ['telegram', 'TELEGRAM_BOT_TOKEN'],
  'Master key': ['data', 'CREDENTIALS_MASTER_KEY'],
};
async function toggle(control: Locator, on: boolean) {
  if (((await control.getAttribute('aria-checked')) === 'true') !== on) await control.click();
}
export function reactSettings(page: Page, shell: ShellDriver): SettingsDriver {
  const root = page.locator('#settings');
  const byId = (id: string) => root.locator(`#${id}`);
  const show = async (section: string) => {
    const link = root.locator(`[data-section="${section}"]`);
    if ((await link.getAttribute('aria-current')) !== 'page') await link.click();
    await root.locator(`[data-section="${section}"][aria-current="page"]`).waitFor();
  };
  const control = (id: string) => byId(id).getByRole('switch');
  const checked = async (id: string) => (await control(id).getAttribute('aria-checked')) === 'true';
  const row = (attribute: string, name: string) =>
    root.locator(`[data-${attribute}=${JSON.stringify(name)}]`);
  const button = (parent: Locator, name: string) =>
    parent.getByRole('button', { name, exact: true });
  /** By place, because the labels change with the language. */
  async function pickAt(id: string, index: number) {
    await byId(id).getByRole('combobox').click();
    await page.locator('[data-open] > [role="listbox"]').getByRole('option').nth(index).click();
  }
  async function secret(name: SecretName) {
    const [section, id] = secrets[name];
    await show(section);
    return byId(id);
  }
  const banner = page
    .getByText(/^(Viewing sample data|Sample data|Using sample data|Demo mode)$/i)
    .filter({ visible: true });
  return {
    async open() {
      await shell.visit('/settings');
      await root.locator('[data-section="general"],[role="alert"]').first().waitFor();
    },
    loadError: () => optionalText(root.getByRole('alert')),
    retryLoading: () => root.getByRole('alert').getByRole('button').click(),
    async setLanguage(choice) {
      await pickAt('language', ['system', 'en', 'he'].indexOf(choice));
    },
    language: async () => (await byId('language').getAttribute('data-value')) as LanguageChoice,
    async setAppearance(choice) {
      await pickAt('theme', ['system', 'light', 'dark'].indexOf(choice));
    },
    appearance: async () => (await byId('theme').getAttribute('data-value')) as AppearanceChoice,
    isDark: async () => (await page.locator('html').getAttribute('data-theme')) === 'dark',
    async settings() {
      const result: Partial<Record<keyof AppSettings, unknown>> = {};
      for (const key of Object.keys(fields) as (keyof AppSettings)[]) {
        const [section, id] = fields[key];
        await show(section);
        const field = byId(id);
        if (key === 'thinking' && !(await field.count())) result[key] = null;
        else if (key === 'detailedCardCategories') result[key] = await checked(id);
        else if (key === 'historyMonths' || key === 'advisorSteps')
          result[key] = Number(await field.inputValue());
        else if (key === 'customSchedule' || key === 'telegramUsers')
          result[key] = await field.inputValue();
        else result[key] = (await textOf(field.getByRole('combobox'))).replace(/ ✓$/, '');
      }
      return result as AppSettings;
    },
    async change(changes) {
      for (const [key, value] of Object.entries(changes)) {
        if (value == null) continue;
        const [section, id] = fields[key as keyof AppSettings];
        await show(section);
        const field = byId(id);
        if (typeof value === 'boolean') await toggle(control(id), value);
        else if (typeof value === 'number' || key === 'customSchedule' || key === 'telegramUsers')
          await field.fill(String(value));
        else {
          await field.getByRole('combobox').click();
          await page
            .locator('[data-open] > [role="listbox"]')
            .getByRole('option')
            .filter({ hasText: new RegExp(`^${value.replace(/[/+]/g, '\\$&')}( ✓)?$`) })
            .click();
        }
      }
    },
    async enterSecret(name, value) {
      await (await secret(name)).fill(value);
    },
    async secretHint(name) {
      const input = await secret(name);
      return (await input.inputValue()) || (await input.getAttribute('placeholder')) || '';
    },
    async aiSignIn() {
      await show('advisor');
      return byId('auth').innerText();
    },
    save: () => byId('save-settings').click(),
    async saveState() {
      if (await root.getByRole('alert').count()) return 'failed';
      return (await byId('settings-saved').count()) ? 'saved' : 'none';
    },
    async members() {
      await show('household');
      await byId('new-member').waitFor();
      return root.locator('[data-member]').evaluateAll((rows) =>
        rows.map((item) => ({
          name: item.getAttribute('data-member') ?? '',
          active: item.getAttribute('data-active') === 'true',
        })),
      );
    },
    async addMember(name) {
      await show('household');
      await byId('new-member').fill(name);
      await byId('new-member').press('Enter');
    },
    async renameMember(name, next) {
      await show('household');
      await button(row('member', name), 'Rename').click();
      await byId('rename').fill(next);
      await byId('rename').press('Enter');
    },
    async removeMember(name) {
      await show('household');
      await button(row('member', name), 'Remove').click();
    },
    async activeRules() {
      await show('household');
      await byId('apply').waitFor();
      return root
        .locator('[data-rule][data-enabled="true"]')
        .evaluateAll((rows) => rows.map((item) => item.getAttribute('data-rule') ?? ''));
    },
    async addRule(rule) {
      await show('household');
      await button(root, 'Add rule').click();
      await byId('rule-name').fill(rule.name);
      if (rule.descriptionContains)
        await root.locator('[name="description"]').fill(rule.descriptionContains);
      if (rule.category)
        await choose(page, byId('rule-category').getByRole('combobox'), rule.category);
      await choose(
        page,
        byId('rule-owner').getByRole('combobox'),
        rule.owner === 'Shared' ? 'Together' : rule.owner,
      );
      await button(byId('rule-form'), 'Save').click();
      await byId('rule-form').waitFor({ state: 'hidden' });
    },
    async setRuleActive(name, on) {
      await show('household');
      await toggle(row('rule', name).getByRole('switch'), on);
    },
    async deleteRule(name) {
      await show('household');
      await button(row('rule', name), 'Remove').click();
    },
    async applyRules() {
      await show('household');
      await byId('apply').click();
    },
    async rulesApplied() {
      return (await byId('applied').count())
        ? Number(await byId('applied').getAttribute('data-count'))
        : null;
    },
    showsSampleData: async () =>
      await banner.evaluateAll((nodes) => nodes.some((node) => !node.closest('#settings'))),
    async setSampleData(on) {
      await show('data');
      await toggle(control('demo'), on);
    },
    leaveSampleData: () => page.getByRole('button', { name: /^Exit( sample data)?$/ }).click(),
    async updates() {
      const update = byId('update');
      const state = await update.getAttribute('data-state');
      const percent = await update.getAttribute('data-percent');
      return {
        installed: await byId('installed').innerText(),
        state:
          state === 'idle'
            ? 'none'
            : state === 'error'
              ? 'failed'
              : state === 'up-to-date'
                ? 'up to date'
                : (state as UpdateStatus['state']),
        percent: percent === null ? null : Number(percent),
        version: await update.getAttribute('data-version'),
      };
    },
    checkForUpdates: () => byId('check').click(),
    installUpdate: () => byId('install').click(),
    automaticUpdates: () => checked('auto'),
    setAutomaticUpdates: (on) => toggle(control('auto'), on),
    async mobileAccess() {
      await show('iphone');
      return {
        enabled: await checked('mobile'),
        connection: await byId('connection').innerText(),
        requests: await root
          .locator('[data-request]')
          .evaluateAll((rows) => rows.map((item) => item.getAttribute('data-request') ?? '')),
        devices: await root.locator('[data-device]').evaluateAll((rows) =>
          rows.map((item) => ({
            name: item.getAttribute('data-device') ?? '',
            revoked: item.getAttribute('data-revoked') === 'true',
          })),
        ),
      };
    },
    async setMobileAccess(on) {
      await show('iphone');
      await toggle(control('mobile'), on);
    },
    retryMobileAccess: () => byId('retry-mobile').click(),
    showPairingCode: () => byId('pair').click(),
    pairingCodeShown: () => byId('pairing').isVisible(),
    approvePhone: (name) => button(row('request', name), 'Approve').click(),
    rejectPhone: (name) => button(row('request', name), 'Decline').click(),
    async revokePhone(name) {
      await button(row('device', name), 'Remove').click();
      await button(page.getByRole('alertdialog'), 'Remove').click();
    },
  };
}
