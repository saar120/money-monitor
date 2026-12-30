import type { Page } from '@playwright/test';
import type { ShellDriver } from '../contract/shell.ts';
import type { SubscriptionsDriver } from '../contract/subscriptions.ts';
import { clean, optionalText, parseAmount } from '../text.ts';

export function reactSubscriptions(page: Page, shell: ShellDriver): SubscriptionsDriver {
  const main = page.getByRole('main');
  const root = main.locator('[data-subscriptions-page]');
  const loadAlert = main.locator('[role="alert"]:not([data-decision-alert])');
  const decisionAlert = root.locator('[data-decision-alert]');
  const calendar = root.getByRole('grid');
  const charges = root.locator('[data-charges-list] li[data-charge-row]');
  const accepted = root.locator('[data-subscriptions-list]');
  const suggested = root.locator('[data-subscriptions-suggestions]');
  const excluded = root.locator('[data-subscriptions-excluded]');
  const details = page.locator('[data-subscription-details]');

  const namesIn = async (section: typeof accepted) =>
    (await section.locator('[data-payment-name]').allTextContents()).map(clean);

  const suggestionCard = (name: string) =>
    suggested.locator(`[data-suggestion-card=${JSON.stringify(name)}]`);
  const acceptedRow = (name: string) =>
    accepted.locator(`[data-subscription-row=${JSON.stringify(name)}]`);
  const excludedRow = (name: string) =>
    excluded.locator(`[data-excluded-row=${JSON.stringify(name)}]`);

  return {
    async open() {
      await shell.visit('/recurring-payments');
      await root.or(loadAlert).first().waitFor({ state: 'attached' });
    },

    async estimate() {
      const box = root.locator('[data-subscriptions-estimate]');
      if ((await box.count()) === 0) return null;
      const [raw] = await box.evaluateAll((items) =>
        items.map((item) => ({
          monthly: item.querySelector('[data-estimate-monthly] .sr-only')?.textContent ?? '',
          yearly: item.querySelector('[data-estimate-yearly] .sr-only')?.textContent ?? '',
        })),
      );
      if (!raw?.monthly || !raw.yearly) return null;
      return { monthly: parseAmount(raw.monthly), yearly: parseAmount(raw.yearly) };
    },

    accepted: () => namesIn(accepted),
    suggested: () => namesIn(suggested),
    rejected: () => namesIn(excluded),

    failedToLoad: async () => (await root.count()) === 0 && (await loadAlert.count()) > 0,
    retryLoading: () => loadAlert.first().getByRole('button', { name: 'Retry' }).click(),

    async month() {
      const value = await root.locator('[data-cal-month]').getAttribute('data-cal-month');
      return value ?? '';
    },
    nextMonth: () => root.getByRole('button', { name: 'Next month' }).click(),
    previousMonth: () => root.getByRole('button', { name: 'Previous month' }).click(),
    canTurn: async () => ({
      back: await root.getByRole('button', { name: 'Previous month' }).isEnabled(),
      forward: await root.getByRole('button', { name: 'Next month' }).isEnabled(),
    }),
    async monthTotal() {
      const raw = await root
        .locator('[data-subscriptions-hero] [data-amount]')
        .first()
        .getAttribute('data-amount');
      return parseAmount(raw ?? '');
    },

    async charges() {
      const raw = await charges.evaluateAll((items) =>
        items.map((item) => ({
          name: item.querySelector('[data-charge-name]')?.textContent ?? '',
          amount: item.querySelector('.sr-only')?.textContent ?? '',
          date: item.getAttribute('data-charge-date') ?? '',
          charged: item.getAttribute('data-charge-status') === 'charged',
        })),
      );
      return raw.map((item) => ({
        name: clean(item.name),
        amount: parseAmount(item.amount),
        date: item.date,
        charged: item.charged,
      }));
    },

    async selectDay(date) {
      const day = Number(date.slice(8, 10));
      await calendar.locator(`button[data-day="${day}"]`).click();
    },

    openCharge: (name) =>
      charges
        .filter({ has: page.locator(`[data-charge-name] bdi:text-is(${JSON.stringify(name)})`) })
        .first()
        .getByRole('button')
        .click(),

    async openPayment(name) {
      const target = acceptedRow(name)
        .or(suggestionCard(name))
        .or(excludedRow(name))
        .first()
        .getByRole('button')
        .first();
      await target.click();
    },

    async payment() {
      const [raw] = await details.evaluateAll((items) =>
        items.map((item) => ({
          name: item.querySelector('[data-detail-name]')?.textContent ?? '',
          usual: item.querySelector('[data-detail-usual] .sr-only')?.textContent ?? '',
          annual: item.querySelector('[data-detail-annual] .sr-only')?.textContent ?? '',
          charges: [...item.querySelectorAll('[data-detail-charges] li .sr-only')].map(
            (part) => part.textContent ?? '',
          ),
        })),
      );
      if (!raw?.usual || !raw.annual) return null;
      return {
        name: clean(raw.name),
        usualAmount: parseAmount(raw.usual),
        perYear: parseAmount(raw.annual),
        charges: raw.charges.map((amount) => parseAmount(amount)),
      };
    },

    openNewestTransaction: () => details.locator('[data-detail-charges] a').first().click(),

    async closePayment() {
      const closeButton = details.getByRole('button', { name: 'Close' });
      if ((await closeButton.count()) > 0) {
        await closeButton.first().click();
      } else {
        await page.getByRole('button', { name: 'Close' }).last().click();
      }
    },

    accept: (name) =>
      suggestionCard(name)
        .getByRole('button', { name: `Include ${name}`, exact: true })
        .click(),

    async reject(name) {
      const card = suggestionCard(name);
      if ((await card.count()) > 0) {
        await card.getByRole('button', { name: `Not recurring: ${name}`, exact: true }).click();
        return;
      }
      const row = acceptedRow(name);
      await row.getByRole('button', { name: `Actions for ${name}`, exact: true }).click();
      await page.getByRole('menuitem', { name: 'Exclude', exact: true }).click();
    },

    async undoReject(name) {
      if ((await excluded.getAttribute('open')) === null) {
        await excluded.locator('summary').click();
      }
      await excludedRow(name)
        .getByRole('button', { name: `Undo excluding ${name}`, exact: true })
        .click();
    },

    decisionError: () => optionalText(decisionAlert.locator('span').first()),
    retryDecision: () => decisionAlert.getByRole('button', { name: 'Retry', exact: true }).click(),
  };
}
