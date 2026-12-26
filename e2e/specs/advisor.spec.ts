import { ADVISOR_ANSWER } from '../backend/fake-ai.ts';
import type { AdvisorMessage } from '../drivers/contract/advisor.ts';
import type { Backend } from '../support/backend.ts';
import { expect, LAST_MONTH, test, THIS_MONTH } from '../support/test.ts';

const QUESTION = 'Where does my money go?';
const asked = (text: string): AdvisorMessage => ({ from: 'user', text, table: [], chart: null });
const answered: AdvisorMessage = {
  from: 'advisor',
  text: ADVISOR_ANSWER,
  table: [
    ['Category', 'Amount'],
    ['Groceries', '₪215.30'],
  ],
  chart: null,
};

test.describe('asking', () => {
  test('answers a question and keeps the conversation', async ({ app, backend }) => {
    await app.advisor.open();
    await backend.holdAi();
    await app.advisor.ask(QUESTION);
    await expect.poll(() => app.advisor.state()).toBe('answering');
    expect(await app.advisor.messages()).toEqual([asked(QUESTION)]);

    await backend.releaseAi();
    await expect.poll(() => app.advisor.messages()).toEqual([asked(QUESTION), answered]);
    await expect.poll(() => app.advisor.state()).toBe('ready');
    await app.advisor.ask('And last month?');
    const conversation = [asked(QUESTION), answered, asked('And last month?'), answered];
    await expect.poll(() => app.advisor.messages()).toEqual(conversation);
    await expect.poll(() => app.advisor.state()).toBe('ready');

    await app.shell.reload();
    await expect.poll(() => app.advisor.chats()).toEqual([QUESTION]);
    await app.advisor.openChat(QUESTION);
    await expect.poll(() => app.advisor.messages()).toEqual(conversation);
    expect(await savedQuestions(backend)).toEqual([QUESTION, 'And last month?']);
  });

  test('draws this month by category from the saved data', async ({ app, backend, ui, page }) => {
    const { summary } = await backend.get<{ summary: { category: string; totalAmount: number }[] }>(
      `/transactions/summary?groupBy=category&expensesOnly=true&startDate=${THIS_MONTH}-01&endDate=${THIS_MONTH}-31`,
    );
    const { categories } = await backend.get<{ categories: { name: string; label: string }[] }>(
      '/categories',
    );
    const labels = new Map(categories.map(({ name, label }) => [name, label]));
    labels.set('uncategorized', 'Uncategorized');
    const largest = summary
      .map(({ category, totalAmount }) => ({
        label: ui === 'react' ? (labels.get(category) ?? category) : category,
        value: Math.abs(totalAmount),
      }))
      .sort((a, b) => b.value - a.value)
      .slice(0, 8);

    await app.advisor.open();
    await app.advisor.ask('Show me a chart');
    await expect
      .poll(async () => (await app.advisor.messages()).at(-1))
      .toEqual({
        ...answered,
        chart: {
          title: expect.stringMatching(/2026-09|September 2026/),
          points: largest.map(({ label, value }) => ({ label, value: expect.closeTo(value, 2) })),
        },
      });
    await expect.poll(() => app.advisor.state()).toBe('ready');
    if (ui === 'react')
      for (const { label } of largest)
        await expect(page.locator('figure').getByText(label, { exact: true }).last()).toBeVisible();
    const drawn = await app.advisor.messages();

    await app.shell.reload();
    await app.advisor.openChat('Show me a chart');
    await expect.poll(() => app.advisor.messages()).toEqual(drawn);
  });

  test('draws spending month by month', async ({ app, backend, ui }) => {
    const { summary } = await backend.get<{ summary: { totalAmount: number }[] }>(
      `/transactions/summary?groupBy=month&expensesOnly=true&startDate=${LAST_MONTH}-01&endDate=${LAST_MONTH}-31`,
    );
    await app.advisor.open();
    await app.advisor.ask('What is the trend?');
    await expect
      .poll(async () => (await app.advisor.messages()).at(-1)?.chart?.points.map((p) => p.label))
      .toEqual(
        ui === 'react'
          ? ['April 2026', 'May 2026', 'June 2026', 'July 2026', 'August 2026', 'September 2026']
          : ['2026-04', '2026-05', '2026-06', '2026-07', LAST_MONTH, THIS_MONTH],
      );
    const { chart } = (await app.advisor.messages()).at(-1)!;
    expect(chart!.points.at(-2)!.value).toBeCloseTo(Math.abs(summary[0]!.totalAmount), 2);
  });

  test('sends a question of several lines only when it is complete', async ({ app, backend }) => {
    await app.advisor.open();
    await app.advisor.write('Compare these:');
    await app.advisor.writeNextLine('food');
    await app.advisor.writeNextLine('fun');
    const question = 'Compare these:\nfood\nfun';
    expect(await app.advisor.draft()).toBe(question);
    expect(await app.advisor.messages()).toEqual([]);

    await app.advisor.send();
    await expect.poll(() => app.advisor.messages()).toEqual([asked(question), answered]);
    expect(await app.advisor.draft()).toBe('');
    expect(await savedQuestions(backend)).toEqual([question]);
  });

  test('sends nothing when nothing is written', async ({ app, backend }) => {
    await app.advisor.open();
    await app.advisor.write('   ');
    await app.advisor.send();
    expect(await app.advisor.messages()).toEqual([]);
    expect((await backend.get<{ sessions: [] }>('/ai/sessions')).sessions).toEqual([]);
  });

  test('starts from a suggested question', async ({ app }) => {
    await app.advisor.open();
    const [suggestion] = await app.advisor.suggestions();
    await app.advisor.askSuggestion(suggestion!);
    await expect.poll(() => app.advisor.messages()).toEqual([asked(suggestion!), answered]);
  });

  test('never runs markup that arrives in an answer', async ({ app }) => {
    await app.advisor.open();
    await app.advisor.ask('Repeat the markup');
    // The page would be gone, and the guard reports scripts that were stopped only by the CSP.
    await expect
      .poll(async () => (await app.advisor.messages()).at(-1))
      .toMatchObject({ from: 'advisor', text: 'Safe words' });
    await expect.poll(() => app.advisor.state()).toBe('ready');
  });

  test('shows what it is doing while using a tool', async ({ app, backend }) => {
    const question = 'What is my net worth?';
    await app.advisor.open();
    await backend.holdAi();
    await backend.holdAiAfterTool();
    await app.advisor.ask(question);
    await expect.poll(() => app.advisor.activity()).toBe('thinking');

    await backend.releaseAi();
    await expect.poll(() => app.advisor.activity()).toBe('net-worth');

    await backend.releaseAiAfterTool();
    await expect.poll(() => app.advisor.messages()).toEqual([asked(question), answered]);
    await expect.poll(() => app.advisor.state()).toBe('ready');
    expect(await app.advisor.activity()).toBeNull();
    expect(await savedQuestions(backend)).toEqual([question]);
    expect(await replyStates(backend)).toEqual(['completed']);
  });
});

test.describe('leaving while a reply is on its way', () => {
  test('finds the answer that arrived in the meantime', async ({ app, backend }) => {
    await app.advisor.open();
    await backend.holdAi();
    await app.advisor.ask(QUESTION);
    await expect.poll(() => savedQuestions(backend)).toEqual([QUESTION]);

    await app.shell.goTo('activity');
    await expect.poll(() => app.shell.currentDestination()).toBe('activity');
    await backend.releaseAi();
    await expect.poll(() => replyStates(backend)).toEqual(['completed']);

    await app.shell.goTo('advisor');
    await expect.poll(() => app.shell.currentDestination()).toBe('advisor');
    await app.advisor.openChat(QUESTION);
    await expect.poll(() => app.advisor.messages()).toEqual([asked(QUESTION), answered]);
    expect(await app.advisor.state()).toBe('ready');
  });

  test('comes back before the answer and still gets it once', async ({ app, backend }) => {
    await app.advisor.open();
    await backend.holdAi();
    await app.advisor.ask(QUESTION);
    await expect.poll(() => savedQuestions(backend)).toEqual([QUESTION]);

    await app.shell.reload();
    await app.advisor.openChat(QUESTION);
    await expect.poll(() => app.advisor.messages()).toEqual([asked(QUESTION)]);
    expect(await app.advisor.state()).not.toBe('ready');

    await backend.releaseAi();
    await expect.poll(() => replyStates(backend)).toEqual(['completed']);
    await app.advisor.checkForReply();
    await expect.poll(() => app.advisor.messages()).toEqual([asked(QUESTION), answered]);
    await expect.poll(() => app.advisor.state()).toBe('ready');
    expect(await savedQuestions(backend)).toEqual([QUESTION]);
  });

  test('marks a cut-off reply as interrupted after the backend restarts', async ({
    app,
    backend,
  }) => {
    await app.advisor.open();
    await backend.holdAi();
    await app.advisor.ask(QUESTION);
    await expect.poll(() => savedQuestions(backend)).toEqual([QUESTION]);
    expect(await replyStates(backend)).toEqual(['generating']);

    await app.shell.goTo('activity');
    await expect.poll(() => app.shell.currentDestination()).toBe('activity');
    await backend.restart();

    expect((await savedChat(backend)).replies).toEqual([
      expect.objectContaining({ state: 'interrupted', error: 'generation_interrupted' }),
    ]);

    await app.advisor.open();
    await app.advisor.openChat(QUESTION);
    await expect.poll(() => app.advisor.messages()).toEqual([asked(QUESTION)]);
    expect(await app.advisor.state()).not.toBe('unresolved');

    await app.advisor.ask('Can you answer now?');
    await expect
      .poll(() => app.advisor.messages())
      .toEqual([asked(QUESTION), asked('Can you answer now?'), answered]);
    expect(await replyStates(backend)).toEqual(['interrupted', 'completed']);
  });
});

test.describe('when something fails', () => {
  test('gives the question back after a provider error and asks again', async ({ app }) => {
    const question = 'Would you fail once?';
    await app.advisor.open();
    await app.advisor.ask(question);
    await expect.poll(() => app.advisor.state()).toBe('failed');
    expect(await app.advisor.draft()).toBe(question);

    await app.advisor.retry();
    await expect.poll(async () => (await app.advisor.messages()).at(-1)).toEqual(answered);
    await expect.poll(() => app.advisor.state()).toBe('ready');
    expect(await app.advisor.draft()).toBe('');
  });

  test('asks once when the question never left', async ({ app, backend, guard, network }) => {
    // The app asks the server what became of the question, and learns that it never arrived.
    guard.expectFailure(/\/api\/ai\/sessions\/[\w-]+\/replies\/[\w-]+$/, 404);
    await app.advisor.open();
    await network.dropNextRequest('POST', /\/api\/ai\/chat$/);
    await app.advisor.ask(QUESTION);
    await expect.poll(() => app.advisor.state()).toBe('failed');
    expect(await app.advisor.draft()).toBe(QUESTION);

    await app.advisor.retry();
    await expect.poll(() => app.advisor.messages()).toEqual([asked(QUESTION), answered]);
    expect(await savedQuestions(backend)).toEqual([QUESTION]);
  });

  test('shows the answer when only the connection was lost', async ({ app, backend, network }) => {
    await app.advisor.open();
    await network.loseNextResponse('POST', /\/api\/ai\/chat$/);
    await app.advisor.ask(QUESTION);
    await expect.poll(() => app.advisor.messages()).toEqual([asked(QUESTION), answered]);
    await expect.poll(() => app.advisor.state()).toBe('ready');
    expect(await savedQuestions(backend)).toEqual([QUESTION]);
  });

  test('says when saved chats cannot load or open', async ({ app, backend, network }) => {
    await askElsewhere(backend, QUESTION);
    await network.failNextRequest('GET', /\/api\/ai\/sessions$/, 500);
    await app.advisor.open();
    await expect.poll(() => app.advisor.chatError()).not.toBeNull();
    await app.advisor.retryChats();
    await expect.poll(() => app.advisor.chats()).toEqual([QUESTION]);
    expect(await app.advisor.chatError()).toBeNull();

    await network.failNextRequest('GET', /\/api\/ai\/sessions\/[\w-]+$/, 500);
    await app.advisor.openChat(QUESTION);
    await expect.poll(() => app.advisor.chatError()).not.toBeNull();
    await app.advisor.openChat(QUESTION);
    await expect.poll(() => app.advisor.messages()).toEqual([asked(QUESTION), answered]);
    expect(await app.advisor.chatError()).toBeNull();
  });
});

test.describe('keeping several chats', () => {
  test.beforeEach(async ({ backend }) => {
    await askElsewhere(backend, 'Plan a holiday');
    await askElsewhere(backend, 'Plan a wedding');
  });

  test('lists the last used first and keeps a draft for each', async ({ app }) => {
    await app.advisor.open();
    await expect.poll(() => app.advisor.chats()).toEqual(['Plan a wedding', 'Plan a holiday']);
    await app.advisor.openChat('Plan a holiday');
    await expect.poll(() => app.advisor.currentChat()).toBe('Plan a holiday');
    await app.advisor.write('With the kids');

    await app.advisor.openChat('Plan a wedding');
    await expect.poll(() => app.advisor.currentChat()).toBe('Plan a wedding');
    expect(await app.advisor.draft()).toBe('');
    await app.advisor.write('With 80 guests');

    await app.advisor.openChat('Plan a holiday');
    await expect.poll(() => app.advisor.draft()).toBe('With the kids');
    await app.advisor.send();
    await expect
      .poll(() => app.advisor.messages())
      .toEqual([asked('Plan a holiday'), answered, asked('With the kids'), answered]);
    await expect.poll(() => app.advisor.chats()).toEqual(['Plan a holiday', 'Plan a wedding']);

    await app.advisor.openChat('Plan a wedding');
    await expect.poll(() => app.advisor.draft()).toBe('With 80 guests');
  });

  test('starts a new one next to them', async ({ app }) => {
    await app.advisor.open();
    await app.advisor.openChat('Plan a wedding');
    await expect.poll(async () => (await app.advisor.messages()).length).toBe(2);
    await app.advisor.newChat();
    await expect.poll(() => app.advisor.messages()).toEqual([]);

    await app.advisor.ask(QUESTION);
    await expect.poll(() => app.advisor.messages()).toEqual([asked(QUESTION), answered]);
    await expect
      .poll(() => app.advisor.chats())
      .toEqual([QUESTION, 'Plan a wedding', 'Plan a holiday']);
  });

  test('deletes only the chosen one, after a failure too', async ({ app, backend, network }) => {
    await app.advisor.open();
    await app.advisor.openChat('Plan a wedding');
    await expect.poll(() => app.advisor.currentChat()).toBe('Plan a wedding');

    await app.advisor.deleteChat('Plan a wedding');
    await expect.poll(() => app.advisor.chats()).toEqual(['Plan a holiday']);
    expect(await app.advisor.messages()).toEqual([]);
    expect(await app.advisor.currentChat()).toBeNull();

    await network.failNextRequest('DELETE', /\/api\/ai\/sessions\/[\w-]+$/, 500);
    await app.advisor.deleteChat('Plan a holiday');
    await expect.poll(() => app.advisor.chatError()).not.toBeNull();
    expect(await app.advisor.chats()).toEqual(['Plan a holiday']);
    expect(await savedQuestions(backend)).toEqual(['Plan a holiday']);
  });
});

test.describe('without an AI provider', () => {
  test.use({ world: 'firstRun' });

  test('leads to the settings, and answers once a key is saved', async ({ app, backend }) => {
    await backend.send('POST', '/settings', { ONBOARDING_COMPLETED: true });
    await app.advisor.open();
    await app.advisor.ask(QUESTION);
    await expect.poll(() => app.advisor.state()).toBe('failed');

    await app.advisor.openAiSettings();
    await expect.poll(() => app.shell.currentDestination()).toBe('settings');
    await app.settings.enterSecret('Anthropic key', 'e2e-new-key');
    await app.settings.save();
    await expect.poll(() => app.settings.saveState()).toBe('saved');

    await app.advisor.open();
    await app.advisor.ask('Can you answer now?');
    await expect
      .poll(() => app.advisor.messages())
      .toEqual([asked('Can you answer now?'), answered]);
  });
});

interface SavedChat {
  messages: { role: 'user' | 'assistant'; content: string }[];
  replies?: { state: string; error?: string }[];
}

/** The chat used last, as the server has it. */
async function savedChat(backend: Backend): Promise<SavedChat> {
  const { sessions } = await backend.get<{ sessions: { id: string }[] }>('/ai/sessions');
  if (!sessions[0]) return { messages: [] };
  return (await backend.get<{ session: SavedChat }>(`/ai/sessions/${sessions[0].id}`)).session;
}

async function savedQuestions(backend: Backend) {
  const { messages } = await savedChat(backend);
  return messages.filter(({ role }) => role === 'user').map(({ content }) => content);
}

async function replyStates(backend: Backend) {
  return (await savedChat(backend)).replies?.map(({ state }) => state);
}

/** Asks a question in a chat of its own, as another window would, and waits for the answer. */
async function askElsewhere(backend: Backend, message: string) {
  const { session } = await backend.send<{ session: { id: string } }>('POST', '/ai/sessions', {});
  const submissionId = crypto.randomUUID();
  const response = await fetch(`${backend.origin}/api/ai/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ sessionId: session.id, submissionId, message }),
  });
  expect(await response.text()).toContain('event: result');
}
