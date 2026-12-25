import type { Page } from '@playwright/test';
import type { SubscriptionsDriver } from '../contract/subscriptions.ts';
import type { ShellDriver } from '../contract/shell.ts';
import { clean, optionalText, parseAmount } from '../text.ts';

export function vueSubscriptions(page: Page, shell: ShellDriver): SubscriptionsDriver {
  const content = page.locator('.subscriptions-page');
  // Copies of the page fly by while it turns; only this one is live.
  const sheet = page.locator('.calendar-pad > .calendar-page');
  const listed = page.locator('.calendar-list li');
  const accepted = content.locator('section[aria-label="Subscriptions"]');
  const suggested = content.locator('section[aria-label="Review recurring payments"]');
  const rejected = content.locator(':scope > details');
  const dialog = page.getByRole('dialog');
  const alert = content.locator(':scope > [role="alert"]');
  const loadError = content.getByRole('button', { name: 'Try again' });

  const names = async (list: typeof accepted) =>
    (await list.locator('.list-row strong').allTextContents()).map(clean);
  const row = (name: string) =>
    content
      .locator('div.list-row')
      .filter({ has: page.locator(`strong bdi:text-is(${JSON.stringify(name)})`) });

  return {
    async open() {
      await shell.visit('/recurring-payments');
      await sheet.or(loadError).or(suggested).first().waitFor();
    },
    async estimate() {
      const amounts = await accepted.locator('.subscription-total dd').allTextContents();
      return amounts.length
        ? { monthly: parseAmount(amounts[0]!), yearly: parseAmount(amounts[1]!) }
        : null;
    },
    accepted: () => names(accepted),
    suggested: () => names(suggested),
    rejected: () => names(rejected),
    failedToLoad: async () => (await loadError.count()) > 0,
    retryLoading: () => loadError.click(),

    async month() {
      // `September 2026`
      const title = clean(await sheet.locator('h2').textContent());
      return `${title.slice(-4)}-${monthNumber(title)}`;
    },
    nextMonth: () => sheet.getByLabel('Next month').click(),
    previousMonth: () => sheet.getByLabel('Previous month').click(),
    canTurn: async () => ({
      back: await sheet.getByLabel('Previous month').isEnabled(),
      forward: await sheet.getByLabel('Next month').isEnabled(),
    }),
    monthTotal: async () =>
      parseAmount((await page.locator('.calendar-amounts > span').getAttribute('aria-label'))!),
    async charges() {
      const year = clean(await sheet.locator('h2').textContent()).slice(-4);
      const raw = await listed.evaluateAll((items) =>
        items.map((item) => ({
          name: item.querySelector('strong')?.textContent ?? '',
          amount: item.querySelector('.list-row-amount')?.textContent ?? '',
          date: item.querySelector('small')?.textContent ?? '',
          charged: item.querySelector('small [aria-label="Charged"]') !== null,
        })),
      );
      return raw.map(({ name, amount, date, charged }) => ({
        name: clean(name),
        amount: parseAmount(amount),
        // `Sunday 20 Sept`
        date: `${year}-${monthNumber(date)}-${date.match(/\d+/)![0].padStart(2, '0')}`,
        charged,
      }));
    },
    async selectDay(date) {
      const day = new Date(`${date}T00:00:00Z`).toLocaleDateString('en-GB', {
        day: 'numeric',
        month: 'long',
        timeZone: 'UTC',
      });
      await sheet.locator(`button[aria-label^="${day},"]`).click();
    },

    openCharge: (name) => listed.filter({ hasText: name }).first().getByRole('button').click(),
    openPayment: (name) => row(name).locator('.list-row-main').click(),
    async payment() {
      const [raw] = await dialog.evaluateAll((items) =>
        items.map((item) => ({
          name: item.querySelector('h2 bdi')?.textContent ?? '',
          figures: [...item.querySelectorAll('.grid .text-lg')].map((part) => part.textContent),
          charges: [...item.querySelectorAll('section .list-row-amount')].map(
            (part) => part.textContent,
          ),
        })),
      );
      if (!raw?.figures.length) return null;
      return {
        name: clean(raw.name),
        usualAmount: parseAmount(raw.figures[0]!),
        perYear: parseAmount(raw.figures[1]!),
        charges: raw.charges.map((charge) => parseAmount(charge!)),
      };
    },
    openNewestTransaction: () => dialog.locator('section a').first().click(),
    closePayment: () => dialog.getByRole('button', { name: 'Close' }).click(),

    accept: (name) => row(name).getByRole('button', { name: 'Include', exact: true }).click(),
    reject: (name) =>
      row(name)
        .getByRole('button', { name: /^(Not recurring|Exclude: .*)$/ })
        .click(),
    async undoReject(name) {
      if ((await rejected.getAttribute('open')) === null) await rejected.locator('summary').click();
      await row(name).getByRole('button', { name: 'Undo' }).click();
    },
    decisionError: () => optionalText(alert),
    retryDecision: () => alert.getByRole('button', { name: 'Retry' }).click(),
  };
}

const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** The number of the month named in the text, as `09`. */
function monthNumber(text: string): string {
  return String(months.findIndex((name) => text.includes(name)) + 1).padStart(2, '0');
}
