import type { Page } from '@playwright/test';
import type { CashFlowDriver, MonthFlow } from '../contract/cash-flow.ts';
import type { ShellDriver } from '../contract/shell.ts';
import { optionalText, parseAmount } from '../text.ts';

export function vueCashFlow(page: Page, shell: ShellDriver): CashFlowDriver {
  const bars = page.locator('.cashflow-pair-group');
  const flow = page.locator('#chart-cashflow');
  // The whole page or only the diagram can fail, never both at once.
  const failure = page
    .locator('.ledger-notice[role="alert"]')
    .or(flow.locator('div:has(> .text-destructive)'));

  return {
    open: (month) => shell.visit(`/cash-flow${month ? `?month=${month}` : ''}`),
    async months() {
      const labels = await bars.evaluateAll((items) =>
        items.map((item) => item.getAttribute('aria-label')!),
      );
      return labels.map(monthFlow);
    },
    showMonths: (count) =>
      page
        .getByRole('group', { name: 'Time range' })
        .getByRole('button', { name: count === 12 ? '1Y' : `${count}M` })
        .click(),
    selectMonth: (month) => page.getByRole('button', { name: `${monthName(month)}:` }).click(),
    async selected() {
      const raw = await page.evaluate(() => {
        const text = (selector: string) =>
          document.querySelector(`.cashflow-page ${selector}`)?.textContent ?? '';
        const bar = document.querySelector('.cashflow-pair-group[aria-pressed="true"]');
        return (
          bar && {
            label: bar.getAttribute('aria-label')!,
            left: text('.cashflow-trend-summary strong'),
            change: text('.cashflow-trend-summary small'),
          }
        );
      });
      if (!raw) return null;
      const change = /\d/.test(raw.change) ? parseAmount(raw.change) : null;
      return {
        ...monthFlow(raw.label),
        left: parseAmount(raw.left),
        change: change && raw.change.includes('worse') ? -change : change,
      };
    },
    async period() {
      const [left, averageLeft, income, spent] = (
        await page
          .locator('.cashflow-range-summary strong')
          .evaluateAll((cells) => cells.map((cell) => cell.textContent ?? ''))
      ).map(parseAmount);
      return { income: income!, spent: spent!, left: left!, averageLeft: averageLeft! };
    },
    up: () => page.locator('.detail-back').click(),

    showsFlow: async () => (await flow.locator('canvas').count()) > 0,
    loadError: () => optionalText(failure),
    retryLoading: () => failure.getByRole('button', { name: 'Retry' }).click(),
  };
}

/** Reads `September 2026: Income ₪18,530.00, Spending ₪14,051.55`. */
function monthFlow(label: string): MonthFlow {
  const [, name, income, spent] = label.match(/^(.+): Income (.+), Spending (.+)$/)!;
  const date = new Date(`1 ${name} UTC`);
  return {
    month: date.toISOString().slice(0, 7),
    income: parseAmount(income!),
    spent: parseAmount(spent!),
  };
}

function monthName(month: string): string {
  return new Date(`${month}-01T00:00Z`).toLocaleDateString('en', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
}
