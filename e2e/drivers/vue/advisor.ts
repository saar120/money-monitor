import type { Page } from '@playwright/test';
import type { AdvisorDriver, AdvisorState } from '../contract/advisor.ts';
import type { ShellDriver } from '../contract/shell.ts';
import { clean, optionalText, parseAmount } from '../text.ts';

export function vueAdvisor(page: Page, shell: ShellDriver): AdvisorDriver {
  const input = page.locator('.advisor-input');
  const failure = page.locator('.advisor-send-error');
  const chat = (title: string) =>
    page
      .locator('.history-row')
      .filter({ has: page.locator('.history-title').getByText(title, { exact: true }) })
      .first();
  const confirmation = page.getByRole('alertdialog');

  return {
    async open() {
      await shell.visit('/chat');
      await input.waitFor();
    },
    async messages() {
      const raw = await page.locator('.advisor-message').evaluateAll((items) =>
        items.map((item) => {
          const body = item.querySelector('.advisor-message-body')!.cloneNode(true) as Element;
          const chart = body.querySelector('.advisor-chart');
          const table = [...body.querySelectorAll('tr')].map((row) =>
            [...row.children].map((cell) => cell.textContent ?? ''),
          );
          for (const part of body.querySelectorAll('table, .advisor-chart')) part.remove();
          return {
            fromUser: item.matches('.advisor-message-user'),
            text: body.textContent ?? '',
            table,
            chart: chart && {
              title: chart.querySelector('.advisor-chart-title')?.textContent ?? '',
              // Named "groceries, ₪215.30".
              points: [...chart.querySelectorAll('button')].map(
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
            const [, label, amount] = name.match(/^(.*), (\D*[\d,.]+)$/)!;
            return { label: label!, value: parseAmount(amount!) };
          }),
        },
      }));
    },
    state: () =>
      page.locator('.advisor-composer').evaluate((composer): AdvisorState => {
        const error = composer.querySelector('.advisor-send-error');
        // Only a reply that is known to have failed offers the way to Settings.
        if (error) return error.querySelector('a') ? 'failed' : 'unresolved';
        return composer.querySelector('textarea')!.disabled ? 'answering' : 'ready';
      }),
    async activity() {
      const text = await optionalText(page.locator('.advisor-waiting').last());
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
    suggestions: async () => (await page.locator('.advisor-suggestion').allInnerTexts()).map(clean),
    askSuggestion: (question) => page.locator('.advisor-suggestion', { hasText: question }).click(),

    retry: () => failure.getByRole('button', { name: 'Try again' }).click(),
    checkForReply: () => failure.getByRole('button', { name: 'Retry' }).click(),
    openAiSettings: () => failure.getByRole('link').click(),

    chats: async () => (await page.locator('.history-title').allInnerTexts()).map(clean),
    currentChat: () => optionalText(page.locator('.history-row-active .history-title')),
    newChat: () => page.getByRole('button', { name: 'New chat', exact: true }).click(),
    openChat: (title) => chat(title).locator('.history-select').click(),
    async deleteChat(title) {
      // The button appears when the pointer is over the chat.
      await chat(title).hover();
      await chat(title).locator('.history-delete').click();
      await confirmation.getByRole('button', { name: 'Delete' }).click();
    },
    chatError: () =>
      optionalText(
        page
          .locator('.history-error, .advisor-session-error')
          .or(confirmation.locator('[role="alert"]')),
      ),
    retryChats: () => page.locator('.history-error').getByRole('button').click(),
  };
}
