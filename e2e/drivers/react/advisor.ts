import type { Page } from '@playwright/test';
import type { AdvisorDriver, AdvisorState } from '../contract/advisor.ts';
import type { ShellDriver } from '../contract/shell.ts';
import { clean, optionalText, parseAmount } from '../text.ts';

export function reactAdvisor(page: Page, shell: ShellDriver): AdvisorDriver {
  const input = page.locator('[data-advisor] textarea');
  const failure = page.locator('[data-composer]');
  const chat = (title: string) =>
    page
      .locator('[data-chat-row]:visible')
      .filter({ has: page.getByRole('button', { name: title, exact: true }) })
      .first();
  const confirmation = page.getByRole('alertdialog');

  async function history() {
    const toggle = page.getByRole('button', { name: 'Chat history' });
    if ((await toggle.isVisible()) && !(await page.locator('[data-history]:visible').count()))
      await toggle.click();
  }
  return {
    async open() {
      await shell.visit('/chat');
      await input.waitFor();
    },
    async messages() {
      const raw = await page.locator('[data-message]').evaluateAll((items) =>
        items.map((item) => {
          const body = item.cloneNode(true) as Element;
          const chart = body.querySelector('figure');
          const table = [...body.querySelectorAll('tr')].map((row) =>
            [...row.children].map((cell) => cell.textContent ?? ''),
          );
          for (const part of body.querySelectorAll('table, figure')) part.remove();
          return {
            fromUser: item.matches('[data-message="user"]'),
            text: body.textContent ?? '',
            table,
            chart: chart && {
              title: chart.querySelector('figcaption')?.textContent ?? '',
              // Named "groceries, ₪215.30".
              points: [...chart.querySelectorAll('button[aria-pressed]')].map(
                (point) => point.getAttribute('aria-label') ?? '',
              ),
            },
          };
        }),
      );
      return raw.map(({ fromUser, text, table, chart }) => ({
        from: fromUser ? ('user' as const) : ('advisor' as const),
        text: fromUser ? text.trim() : clean(text),
        table: table.map((row) => row.map(clean)),
        chart: chart && {
          title: clean(chart.title),
          points: chart.points.map((name) => {
            const [, label = '', amount = ''] = name.match(/^(.*), (\D*[\d,.]+)$/) ?? [];
            return { label, value: parseAmount(amount) };
          }),
        },
      }));
    },
    state: async () => (await failure.getAttribute('data-composer')) as AdvisorState,
    async activity() {
      const text = await optionalText(page.locator('[data-activity]').last());
      if (!text) return null;
      if (/Reviewing your finances/i.test(text)) return 'thinking';
      if (/Calculating net worth/i.test(text)) return 'net-worth';
      return 'other';
    },

    async ask(question) {
      await input.fill(question);
      await input.press('Enter');
    },
    write: (text) => input.fill(text),
    async writeNextLine(text) {
      await input.press('End');
      await input.press('Shift+Enter');
      await input.pressSequentially(text);
    },
    send: () => input.press('Enter'),
    draft: () => input.inputValue(),
    suggestions: async () => (await page.locator('[data-suggestion]').allInnerTexts()).map(clean),
    askSuggestion: (question) => page.locator('[data-suggestion]', { hasText: question }).click(),

    retry: () => failure.getByRole('button', { name: 'Try again' }).click(),
    async checkForReply() {
      const button = failure.getByRole('button', { name: 'Retry' });
      if (await button.isVisible()) await button.click();
    },
    openAiSettings: () => failure.getByRole('link').click(),

    chats: async () => {
      await history();
      return (await page.locator('[data-chat-title]:visible').allInnerTexts()).map(clean);
    },
    currentChat: () => optionalText(page.locator('[data-chat-title][aria-current]').first()),
    newChat: async () => {
      await history();
      await page.getByRole('button', { name: 'New chat', exact: true }).click();
    },
    openChat: async (title) => {
      await history();
      await chat(title).locator('[data-chat-title]').click();
    },
    async deleteChat(title) {
      // The button appears when the pointer is over the chat.
      await history();
      await chat(title).hover();
      await chat(title).locator('button[aria-label]').click();
      await confirmation.getByRole('button', { name: 'Delete' }).click();
    },
    chatError: () =>
      optionalText(
        page
          .locator('[data-history] [role=alert], [data-open-error] [role=alert]')
          .or(confirmation.locator('[role="alert"]')),
      ),
    retryChats: () => page.locator('[data-history] [role=alert]').getByRole('button').click(),
  };
}
