import type { FastifyReply } from 'fastify';
import { createHash } from 'node:crypto';
import { advisorChartSchema, type AdvisorChart, type AdvisorReply } from '../shared/api/advisor.js';
import type { ChatEvent, ChatMessage } from './agent.js';
import { getSession, listSessions, updateSession, type Session } from './sessions.js';

export type ReplyOperation = AdvisorReply;
export interface ReplyStore {
  get(id: string): Session | null;
  update(id: string, change: (session: Session) => Session): Session | null;
  list(): { id: string }[];
}
export class ReplyAdmissionError extends Error {
  readonly code:
    | 'not_found'
    | 'reply_in_progress'
    | 'submission_id_reused'
    | 'reply_storage_failed'
    | 'stopping';
  constructor(code: ReplyAdmissionError['code']) {
    super(code);
    this.code = code;
  }
}
export type ReplyGenerator = (
  history: ChatMessage[],
  context: { replyId: string; signal: AbortSignal },
) => AsyncIterable<ChatEvent>;
export type ReplyHandle = {
  operation: ReplyOperation;
  completion: Promise<ReplyOperation>;
  subscribe(listener: (event: ChatEvent) => void): () => void;
};
export function createAdvisorReplies(store: ReplyStore) {
  const active = new Map<string, ReplyHandle & { controller: AbortController }>();
  let accepting = true;
  function read(sessionId: string, replyId: string) {
    const reply = store.get(sessionId)?.replies?.find((reply) => reply.id === replyId) ?? null;
    if (reply?.state === 'generating' && !active.has(sessionId)) {
      const interrupted: ReplyOperation = {
        ...reply,
        state: 'interrupted',
        finishedAt: new Date().toISOString(),
        error: 'generation_interrupted',
      };
      if (
        !store.update(sessionId, (session) => ({
          ...session,
          replies: session.replies?.map((item) => (item.id === replyId ? interrupted : item)),
        }))
      )
        throw new ReplyAdmissionError('reply_storage_failed');
      return interrupted;
    }
    return reply;
  }
  function start(
    sessionId: string,
    input: { id: string; clientId: string; message: string },
    generate: ReplyGenerator,
  ): ReplyHandle {
    const session = store.get(sessionId);
    if (!session) throw new ReplyAdmissionError('not_found');
    const digest = createHash('sha256').update(input.message).digest('hex');
    const prior = session.replies?.find((reply) => reply.id === input.id);
    if (prior) {
      if (prior.clientId !== input.clientId || prior.questionDigest !== digest)
        throw new ReplyAdmissionError('submission_id_reused');
      const running = active.get(sessionId);
      if (running?.operation.id === prior.id) return running;
      const outcome = read(sessionId, prior.id);
      if (!outcome) throw new ReplyAdmissionError('not_found');
      return {
        operation: outcome,
        completion: Promise.resolve(outcome),
        subscribe: () => () => {},
      };
    }
    if (!accepting) throw new ReplyAdmissionError('stopping');
    if (active.has(sessionId) || active.size >= 2)
      throw new ReplyAdmissionError('reply_in_progress');
    const now = new Date().toISOString();
    const operation: ReplyOperation = {
      type: 'reply',
      id: input.id,
      sessionId,
      clientId: input.clientId,
      questionDigest: digest,
      state: 'generating',
      acceptedAt: now,
    };
    const previous = session.replies?.at(-1);
    const last = session.messages.at(-1);
    const retry =
      previous &&
      previous.state !== 'completed' &&
      previous.state !== 'generating' &&
      last?.role === 'user' &&
      last.id === `${previous.id}:user` &&
      last.content === input.message;
    const history = [
      ...(retry ? session.messages.slice(0, -1) : session.messages).map(({ role, content }) => ({
        role,
        content,
      })),
      { role: 'user' as const, content: input.message },
    ];
    const accepted = store.update(sessionId, (value) => ({
      ...value,
      meta: {
        ...value.meta,
        updatedAt: now,
        title:
          value.meta.title === 'New chat'
            ? input.message.length > 60
              ? `${input.message.slice(0, 57)}...`
              : input.message
            : value.meta.title,
      },
      messages: [
        ...(retry ? value.messages.slice(0, -1) : value.messages),
        {
          type: 'message',
          id: `${input.id}:user`,
          role: 'user',
          content: input.message,
          timestamp: now,
        },
      ],
      replies: [...(value.replies ?? []), operation],
    }));
    if (!accepted) throw new ReplyAdmissionError('reply_storage_failed');
    const listeners = new Set<(event: ChatEvent) => void>();
    const controller = new AbortController();
    const emit = (event: ChatEvent) => {
      for (const listener of listeners) {
        try {
          listener(event);
        } catch {
          /* An observer does not own generation. */
        }
      }
    };
    const completion = Promise.resolve()
      .then(async () => {
        let text = '';
        let chart: AdvisorChart | undefined;
        let state: ReplyOperation['state'] = 'failed';
        let error: string | undefined = 'generation_ended_without_result';
        try {
          const iterator = generate(history, {
            replyId: input.id,
            signal: controller.signal,
          })[Symbol.asyncIterator]();
          const cancelled = new Promise<null>((resolve) => {
            controller.signal.addEventListener('abort', () => resolve(null), { once: true });
          });
          try {
            while (true) {
              const next = controller.signal.aborted
                ? null
                : await Promise.race([iterator.next(), cancelled]);
              if (!next || controller.signal.aborted) {
                state = 'cancelled';
                error = 'generation_cancelled';
                break;
              }
              if (next.done) break;
              const event = next.value;
              if (event.type === 'error') {
                error = /authentication|api[ _-]?key|unauthorized|invalid credentials|401/i.test(
                  event.text,
                )
                  ? 'authentication_failed'
                  : 'generation_failed';
                break;
              }
              if (event.type === 'result') {
                text = event.text;
                state = 'completed';
                error = undefined;
                break;
              }
              if (event.type === 'chart') {
                const parsed = advisorChartSchema.safeParse(event.chart);
                if (!parsed.success) continue;
                chart = parsed.data;
              }
              emit(event);
            }
          } finally {
            void iterator.return?.().catch(() => {});
          }
        } catch {
          state = controller.signal.aborted ? 'cancelled' : 'failed';
          error = state === 'cancelled' ? 'generation_cancelled' : 'generation_failed';
        }
        const finishedAt = new Date().toISOString();
        const outcome: ReplyOperation = {
          ...operation,
          state,
          finishedAt,
          ...(state === 'completed' ? { text, ...(chart ? { chart } : {}) } : {}),
          ...(error ? { error } : {}),
        };
        if (
          !store.update(sessionId, (value) => ({
            ...value,
            meta: { ...value.meta, updatedAt: finishedAt },
            messages:
              state === 'completed'
                ? [
                    ...value.messages,
                    {
                      type: 'message',
                      id: `${input.id}:assistant`,
                      role: 'assistant',
                      content: text,
                      timestamp: finishedAt,
                      ...(chart ? { chart } : {}),
                    },
                  ]
                : value.messages,
            replies: value.replies?.map((reply) => (reply.id === input.id ? outcome : reply)),
          }))
        )
          throw new ReplyAdmissionError('reply_storage_failed');
        return outcome;
      })
      .finally(() => {
        if (active.get(sessionId)?.operation.id === input.id) active.delete(sessionId);
        listeners.clear();
      });
    const handle = {
      operation,
      controller,
      completion,
      subscribe(listener: (event: ChatEvent) => void) {
        listeners.add(listener);
        return () => {
          listeners.delete(listener);
        };
      },
    };
    active.set(sessionId, handle);
    void completion.catch(() => {});
    return handle;
  }
  return {
    read,
    start,
    async cancel(sessionId: string, replyId: string) {
      const running = active.get(sessionId);
      if (running?.operation.id !== replyId) return read(sessionId, replyId);
      running.controller.abort();
      return running.completion;
    },
    busy: (id: string) => active.has(id),
    async whenIdle(id: string) {
      while (active.has(id)) await active.get(id)!.completion.catch(() => {});
    },
    pause() {
      accepting = false;
    },
    resume() {
      accepting = true;
    },
    async drain(cancel = false) {
      const runs = [...active.values()];
      if (cancel) runs.forEach((run) => run.controller.abort());
      await Promise.allSettled(runs.map((run) => run.completion));
    },
    recover() {
      for (const session of store.list())
        for (const reply of store.get(session.id)?.replies ?? [])
          if (reply.state === 'generating') read(session.id, reply.id);
    },
  };
}
export const advisorReplies = createAdvisorReplies({
  get: getSession,
  update: updateSession,
  list: listSessions,
});

export async function streamAdvisorOperation(
  reply: FastifyReply,
  handle: ReplyHandle,
  serverId?: string,
) {
  reply.hijack();
  reply.raw.writeHead(200, {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-store',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
    ...(serverId ? { 'X-Money-Monitor-Server-Id': serverId } : {}),
  });
  const emit = (type: string, data: unknown) => {
    if (!reply.raw.destroyed && !reply.raw.writableEnded)
      reply.raw.write(`event: ${type}\ndata: ${JSON.stringify(data)}\n\n`);
  };
  emit('accepted', { replyId: handle.operation.id, state: handle.operation.state });
  const detach = handle.subscribe((event) =>
    emit(event.type, event.type === 'chart' ? { chart: event.chart } : { text: event.text }),
  );
  reply.raw.once('close', detach);
  try {
    const outcome = await handle.completion;
    if (outcome.chart) emit('chart', { chart: outcome.chart });
    emit(outcome.state === 'completed' ? 'result' : 'error', {
      replyId: outcome.id,
      text:
        outcome.state === 'completed'
          ? (outcome.text ?? '')
          : 'The advisor could not finish this reply.',
    });
  } catch {
    emit('error', {
      replyId: handle.operation.id,
      text: 'Reply outcome could not be saved. Check the conversation again.',
    });
  } finally {
    detach();
    reply.raw.removeListener('close', detach);
    if (!reply.raw.destroyed) reply.raw.end();
  }
}
