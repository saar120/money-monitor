import type { Page } from '@playwright/test';
import type { HomeDriver, HomeFigures } from '../contract/home.ts';
import type { ShellDriver } from '../contract/shell.ts';
import { clean, optionalText, parseAmount, textOf } from '../text.ts';
import { choose } from './controls.ts';

export function reactHome(page: Page, shell: ShellDriver): HomeDriver {
  const main = page.getByRole('main', { includeHidden: true });
  const hero = main.locator('[data-home-hero-link], [data-home-hero-missing]');
  const figure = (name: string) => main.locator(`[data-home-figure="${name}"]`);
  const attention = (kind: string) => main.locator(`[data-home-attention^="${kind}"]`);
  const newSince = main.locator('[data-home-new-since]');
  const addAccount = main.getByRole('button', { name: 'Add account' });
  const monthButton = page.getByRole('button', { name: /, Choose month$/ });

  /** The whole amount of a part, or `null` when it is absent or says it is unknown. */
  async function amountIn(name: string) {
    const part = figure(name);
    if (!(await part.count())) return null;
    const whole = part.locator('.sr-only').first();
    return (await whole.count()) ? parseAmount(await textOf(whole)) : null;
  }

  async function heroAmount() {
    const rolling = main.locator('[data-home-hero-link] [data-amount]');
    if (!(await rolling.count())) return null;
    return parseAmount((await rolling.getAttribute('data-amount')) ?? '');
  }

  /** Whether the large figure is what the budgets still allow rather than what was spent. */
  const leftMode = async () =>
    (await main.locator('[data-home-hero-link][href^="/budgets"]').count()) > 0;
  const hasSpentFigure = async () => (await figure('spent').count()) > 0;

  const dayButton = (day: number) => main.locator(`[data-cal-day="${day}"]`);
  const showCalendar = () => main.getByRole('tab', { name: /^(Calendar|לוח שנה)$/ }).press('Enter');
  const slider = page.locator('.home-rewind[data-mode] [role=slider]');
  const clock = main.getByRole('button', { name: /^(Rewind|חזרה בזמן)$/ });
  return {
    async pointAtDay(day, pace = false) {
      if (!pace) return dayButton(day).hover();
      const card = main.locator('[data-home-board-card]');
      const box = await card.boundingBox();
      if (!box) throw new Error('Missing month card');
      await page.mouse.move(box.x + 30 + (day / 30) * (box.width - 60), box.y + box.height / 2);
    },
    async chooseDay(day, keyboard = false) {
      const button = dayButton(day);
      if (keyboard) await button.press('Space');
      else await button.click();
    },
    showCalendar,
    boardView: () => textOf(main.getByRole('tab', { selected: true })),
    showPace: () => main.getByText('Pace', { exact: true }).click(),
    startRewind: () => clock.click(),
    async rewindDay() {
      return slider.evaluateAll((nodes) =>
        nodes.length ? Number(nodes[0]?.getAttribute('aria-valuenow')) : null,
      );
    },
    rewindMotion: () =>
      page
        .locator('.home-rewind,.home-mark-inner')
        .evaluateAll((nodes) => nodes.map((node) => getComputedStyle(node).transitionDuration)),
    async dragToDay(day, days) {
      const box = await slider.boundingBox();
      if (!box) throw new Error('Missing rewind slider');
      const rtl = await slider.evaluate((node) => getComputedStyle(node).direction === 'rtl');
      const fraction = (day - 1) / (days - 1);
      await slider.hover();
      await page.mouse.down();
      await page.mouse.move(
        box.x + box.width * (rtl ? 1 - fraction : fraction),
        box.y + box.height / 2,
      );
      await page.mouse.up();
    },
    async viaShortcuts() {
      await page.keyboard.press('?');
      await page.getByText('חזרה בזמן לאורך החודש', { exact: true }).click();
    },
    rewindFocus: () => clock.evaluate((node) => node === document.activeElement),
    async searchWithSpace() {
      await page.keyboard.press('ControlOrMeta+k');
      const input = page.getByRole('dialog').getByRole('combobox');
      await input.fill('two');
      await input.press('Space');
      return input.inputValue();
    },
    async open(query = {}) {
      const search = new URLSearchParams(query).toString();
      await shell.visit(`/${search ? `?${search}` : ''}`);
      await main.locator('[data-home-board-card]').or(addAccount).first().waitFor();
    },
    async month() {
      const label = (await monthButton.getAttribute('aria-label')) ?? '';
      const date = new Date(`1 ${label.split(',')[0]} 12:00 UTC`);
      return date.toISOString().slice(0, 7);
    },
    previousMonth: () => page.getByRole('button', { name: 'Previous month' }).click(),
    showOwner: (owner) => choose(page, page.getByRole('combobox', { name: 'Whose money' }), owner),

    async figures(): Promise<HomeFigures> {
      await hero.first().waitFor();
      return {
        spending: (await hasSpentFigure()) ? await amountIn('spent') : await heroAmount(),
        income: await amountIn('income'),
        cashFlow: await amountIn('cashFlow'),
        netWorth: null,
      };
    },
    async comparedWithLastMonth() {
      const value = main.locator('[data-home-comparison]');
      return (await value.count())
        ? Number(await value.getAttribute('data-home-comparison'))
        : null;
    },
    async topCategories() {
      const value = await main
        .locator('[data-home-categories]')
        .getAttribute('data-home-categories');
      const rows = JSON.parse(value ?? '[]') as [string, number][];
      return rows.map(([category, amount]) => ({ category, amount }));
    },
    recentTransactions: () =>
      main.locator('[data-home-recent]').evaluateAll((items) =>
        items.map((item) => ({
          description: item.getAttribute('data-home-recent') ?? '',
          amount: Number(item.getAttribute('data-amount')),
        })),
      ),
    async attention() {
      const heading = await optionalText(main.locator('[data-home-review-heading]'));
      const added = await optionalText(newSince);
      return {
        toReview: Number.parseInt(heading ?? '', 10) || 0,
        budgets: (
          await attention('budget').evaluateAll((items) =>
            items.map((item) => item.getAttribute('data-name')),
          )
        ).map(clean),
        staleAccounts:
          (await attention('stale-account').count()) + (await attention('never-synced').count()),
        sinceLastVisit: added ? { transactions: Number.parseInt(added, 10), spent: null } : null,
        incomplete: (await main.locator('[data-home-failed-check]').count()) > 0,
      };
    },
    async spendingByDay(day) {
      await page.getByRole('tab', { name: 'Pace' }).click();
      const chart = main.getByRole('slider');
      await chart.press('Home');
      for (let current = 1; current < day; current++) await chart.press('ArrowRight');
      const [, amount] = (await chart.getAttribute('aria-valuetext'))!.split(': ');
      await chart.press('Escape');
      return parseAmount(amount!);
    },

    // The design has no budgets panel.
    openBudgets: () => main.locator('[data-home-hero-link]').click(),
    async leftInBudgets() {
      await hero.first().waitFor();
      return (await leftMode()) ? heroAmount() : null;
    },
    async stillComing() {
      await hero.first().waitFor();
      return amountIn('stillComing');
    },

    async openFigure(name) {
      if (name !== 'spending') return figure(name).click();
      if (await hasSpentFigure()) return figure('spent').click();
      await main.locator('[data-home-hero-link]').click();
    },
    // A plain click opens the category in Explore; with the command key, its transactions.
    openCategory: (category) =>
      main
        .getByRole('button', { name: new RegExp(`^${category}, `) })
        .click({ modifiers: ['ControlOrMeta'] }),
    async openRecentTransaction(description) {
      const row = main.locator(`[data-home-recent=${JSON.stringify(description)}]`).first();
      // The column lists as many days as fit; an older one is a click away on the calendar.
      if (!(await row.count())) await showCalendar();
      const days = main.locator('[data-cal-day]');
      for (let day = (await days.count()) - 1; day >= 0 && !(await row.count()); day--)
        await days.nth(day).click();
      await row.click();
    },
    async resolve(matter) {
      const targets = {
        review: main.locator('[data-home-review-heading]'),
        budgets: attention('budget'),
        staleAccounts: attention('stale-account').or(attention('never-synced')),
        sinceLastVisit: newSince,
      };
      await targets[matter].first().click();
    },
    reviewTransaction: (description) =>
      main.locator('[data-home-review-row]').getByRole('link', { name: description }).click(),

    failedToLoad: async () => (await main.getByRole('alert').count()) > 0,
    retryLoading: () => main.getByRole('alert').first().getByRole('button').click(),

    asksForFirstAccount: async () => (await addAccount.count()) > 0,
    addFirstAccount: () => addAccount.click(),
  };
}
