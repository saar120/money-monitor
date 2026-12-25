import { randomUUID } from 'node:crypto';
import { rmSync, mkdirSync, writeFileSync, existsSync } from 'node:fs';
import Fastify from 'fastify';
import { afterAll, expect, it, vi } from 'vitest';
import { aiRoutes } from './ai.routes.js';
import { getSession } from '../ai/sessions.js';

const { dir, chat, categorizeTransactionsByIds } = await vi.hoisted(async () => ({
  dir: (await import('node:path')).join(
    (await import('node:os')).tmpdir(),
    `mm-desktop-advisor-${Math.random().toString(36).slice(2)}`,
  ),
  chat: vi.fn(),
  categorizeTransactionsByIds: vi.fn(),
}));
vi.mock('../paths.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../paths.js')>()),
  sessionsDir: dir,
}));
vi.mock('../ai/agent.js', () => ({
  chat,
  batchCategorize: vi.fn(),
  recategorize: vi.fn(),
  categorizeTransactionsByIds,
}));

afterAll(() => rmSync(dir, { recursive: true, force: true }));

it('streams and saves a valid desktop Advisor chart', async () => {
  const chart = {
    kind: 'bar',
    title: 'Spending by category',
    currencyCode: 'ILS',
    points: [{ label: 'Groceries', value: 420 }],
  };
  chat.mockImplementation(async function* () {
    yield { type: 'chart', chart };
    yield { type: 'result', text: 'Here is your spending.' };
  });
  const app = Fastify({ logger: false });
  await app.register(aiRoutes);
  try {
    const created = await app.inject({ method: 'POST', url: '/api/ai/sessions' });
    const id = created.json().session.id as string;
    const response = await app.inject({
      method: 'POST',
      url: '/api/ai/chat',
      payload: { submissionId: randomUUID(), sessionId: id, message: 'Show my spending' },
    });
    expect(response.statusCode).toBe(200);
    expect(response.body).toContain('event: chart');
    expect(getSession(id)?.messages).toMatchObject([
      { role: 'user', content: 'Show my spending' },
      { role: 'assistant', content: 'Here is your spending.', chart },
    ]);
    chat.mockImplementation(async function* () {
      yield { type: 'chart', chart };
      yield { type: 'result', text: '' };
    });
    const chartOnly = await app.inject({
      method: 'POST',
      url: '/api/ai/chat',
      payload: { submissionId: randomUUID(), sessionId: id, message: 'Show a chart only' },
    });
    expect(chartOnly.body).toContain('event: chart');
    expect(getSession(id)?.messages.at(-1)).toMatchObject({
      role: 'assistant',
      content: '',
      chart,
    });
  } finally {
    await app.close();
  }
});

it('keeps an accepted failed question and replays its terminal reply without sending again', async () => {
  const app = Fastify({ logger: false });
  await app.register(aiRoutes);
  try {
    const id = (await app.inject({ method: 'POST', url: '/api/ai/sessions' })).json().session.id;
    const submissionId = randomUUID();
    chat.mockClear();
    chat.mockImplementation(async function* () {
      yield { type: 'error', text: 'Provider unavailable' };
    });
    const send = () =>
      app.inject({
        method: 'POST',
        url: '/api/ai/chat',
        payload: { sessionId: id, submissionId, message: 'Show my spending' },
      });
    expect((await send()).body).toContain('event: error');
    expect((await send()).body).toContain('event: error');
    expect(chat).toHaveBeenCalledTimes(1);
    expect(getSession(id)?.messages).toMatchObject([{ role: 'user', content: 'Show my spending' }]);
    const outcome = await app.inject({
      method: 'GET',
      url: `/api/ai/sessions/${id}/replies/${submissionId}`,
    });
    expect(outcome.json().reply.state).toBe('failed');
  } finally {
    await app.close();
  }
});

it('recategorizes specific transaction IDs when ids are supplied', async () => {
  categorizeTransactionsByIds.mockResolvedValue({
    categorized: 2,
    transactions: [
      { id: 10, category: 'groceries' },
      { id: 12, category: 'dining' },
    ],
  });
  const app = Fastify({ logger: false });
  await app.register(aiRoutes);
  try {
    const response = await app.inject({
      method: 'POST',
      url: '/api/ai/recategorize',
      payload: { ids: [10, 12] },
    });
    expect(response.statusCode).toBe(200);
    expect(categorizeTransactionsByIds).toHaveBeenCalledWith([10, 12], undefined);
    expect(response.json()).toEqual({
      categorized: 2,
      transactions: [
        { id: 10, category: 'groceries' },
        { id: 12, category: 'dining' },
      ],
    });

    const contextError = Object.assign(new Error('Data context changed'), {
      code: 'context_changed',
    });
    categorizeTransactionsByIds.mockRejectedValueOnce(contextError);
    const conflict = await app.inject({
      method: 'POST',
      url: '/api/ai/recategorize',
      payload: { ids: [10], contextToken: 'db-1' },
    });
    expect(conflict.statusCode).toBe(409);
    expect(categorizeTransactionsByIds).toHaveBeenLastCalledWith([10], 'db-1');
    expect(conflict.json()).toEqual({
      error: 'Data context changed',
      code: 'context_changed',
    });
  } finally {
    await app.close();
  }
});

it('rejects encoded traversal without reading or deleting files outside sessions', async () => {
  mkdirSync(dir, { recursive: true });
  const victim = `${dir}-outside.jsonl`;
  writeFileSync(victim, JSON.stringify({ type: 'meta', id: 'synthetic', title: 'private' }) + '\n');
  const app = Fastify();
  await app.register(aiRoutes);
  try {
    const name = victim
      .split('/')
      .at(-1)!
      .replace(/\.jsonl$/, '');
    for (const method of ['GET', 'DELETE'] as const) {
      const response = await app.inject({ method, url: `/api/ai/sessions/..%2F${name}` });
      expect(response.statusCode).toBe(400);
      expect(response.body).not.toContain('private');
      expect(existsSync(victim)).toBe(true);
    }
    expect(getSession(`../${name}`)).toBeNull();
  } finally {
    await app.close();
    rmSync(victim, { force: true });
  }
});
