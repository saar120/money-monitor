import {
  advisorReplies,
  ReplyAdmissionError,
  streamAdvisorOperation,
} from '../ai/advisor-replies.js';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { chat, batchCategorize, recategorize, categorizeTransactionsByIds } from '../ai/agent.js';
import {
  categorizeSchema,
  createAdvisorSessionSchema,
  recategorizeSchema,
  sessionChatSchema,
  type AdvisorReplyResponse,
  type AdvisorSessionCreatedResponse,
  type AdvisorSessionResponse,
  type AdvisorSessionsResponse,
  type CategorizeResponse,
  type RecategorizeResponse,
} from '../shared/api/advisor.js';
import type { DeletedResponse, ErrorBody } from '../shared/api/common.js';
import { validateBody } from './helpers.js';
import { createSession, getSession, listSessions, deleteSession } from '../ai/sessions.js';

export async function aiRoutes(app: FastifyInstance) {
  // ── Session CRUD ───────────────────────────────────────────────────────

  app.get<{ Reply: AdvisorSessionsResponse }>('/api/ai/sessions', async () => {
    return { sessions: listSessions() };
  });

  app.post<{ Reply: { 200: AdvisorSessionCreatedResponse; '4xx': ErrorBody } }>(
    '/api/ai/sessions',
    async (request, reply) => {
      const parsed = createAdvisorSessionSchema.safeParse(request.body ?? {});
      if (!parsed.success) return reply.code(400).send({ error: 'Invalid session ID' });
      const meta = createSession(parsed.data.id);
      return { session: meta };
    },
  );

  app.get<{
    Params: { id: string };
    Reply: { 200: AdvisorSessionResponse; '4xx': ErrorBody };
  }>('/api/ai/sessions/:id', async (request, reply) => {
    const { id } = request.params;
    if (!z.uuid().safeParse(id).success)
      return reply.code(400).send({ error: 'Invalid session ID' });
    const session = getSession(id);
    if (!session) return reply.status(404).send({ error: 'Session not found' });
    return { session };
  });

  app.delete<{
    Params: { id: string };
    Reply: { 200: DeletedResponse; '4xx': ErrorBody };
  }>('/api/ai/sessions/:id', async (request, reply) => {
    const { id } = request.params;
    if (!z.uuid().safeParse(id).success)
      return reply.code(400).send({ error: 'Invalid session ID' });
    if (advisorReplies.busy(id))
      return reply.code(409).send({ error: 'This chat is still receiving a reply.' });
    const deleted = deleteSession(id);
    if (!deleted) return reply.status(404).send({ error: 'Session not found' });
    return { deleted: true };
  });

  // ── Chat (session-based) ──────────────────────────────────────────────

  app.get<{
    Params: { id: string; replyId: string };
    Reply: { 200: AdvisorReplyResponse; '4xx': ErrorBody };
  }>('/api/ai/sessions/:id/replies/:replyId', async (request, reply) => {
    if (
      !z.uuid().safeParse(request.params.id).success ||
      !z.uuid().safeParse(request.params.replyId).success
    )
      return reply.code(400).send({ error: 'Invalid reply ID' });
    const operation = advisorReplies.read(request.params.id, request.params.replyId);
    return operation ? { reply: operation } : reply.code(404).send({ error: 'Reply not found' });
  });
  app.post<{
    Params: { id: string; replyId: string };
    Reply: { 200: AdvisorReplyResponse; '4xx': ErrorBody };
  }>('/api/ai/sessions/:id/replies/:replyId/cancel', async (request, reply) => {
    if (
      !z.uuid().safeParse(request.params.id).success ||
      !z.uuid().safeParse(request.params.replyId).success
    )
      return reply.code(400).send({ error: 'Invalid reply ID' });
    const operation = await advisorReplies.cancel(request.params.id, request.params.replyId);
    return operation ? { reply: operation } : reply.code(404).send({ error: 'Reply not found' });
  });
  app.post('/api/ai/chat', async (request, reply) => {
    const data = validateBody(sessionChatSchema, request.body, reply);
    if (!data) return;
    if (!data.submissionId)
      return reply
        .code(426)
        .send({ code: 'update_required', error: 'Update Money Monitor to send a question.' });
    try {
      const operation = advisorReplies.start(
        data.sessionId,
        { id: data.submissionId, clientId: 'desktop', message: data.message },
        (history, context) => chat(history, undefined, context),
      );
      return await streamAdvisorOperation(reply, operation);
    } catch (cause) {
      if (cause instanceof ReplyAdmissionError)
        return reply
          .code(
            cause.code === 'not_found' ? 404 : cause.code === 'reply_storage_failed' ? 500 : 409,
          )
          .send({ error: cause.message, code: cause.code });
      throw cause;
    }
  });

  // ── Categorization (unchanged) ────────────────────────────────────────

  app.post<{ Reply: { 200: CategorizeResponse; '4xx': ErrorBody; 500: ErrorBody } }>(
    '/api/ai/categorize',
    async (request, reply) => {
      const data = validateBody(categorizeSchema, request.body ?? {}, reply);
      if (!data) return;

      try {
        return await batchCategorize(data.batchSize);
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Categorization failed';
        return reply.status(500).send({ error: message });
      }
    },
  );

  app.post<{ Reply: { 200: RecategorizeResponse; '4xx': ErrorBody; 500: ErrorBody } }>(
    '/api/ai/recategorize',
    async (request, reply) => {
      const data = validateBody(recategorizeSchema, request.body ?? {}, reply);
      if (!data) return;

      try {
        return data.ids
          ? await categorizeTransactionsByIds(data.ids, data.contextToken)
          : await recategorize(data.startDate, data.endDate);
      } catch (err) {
        if (err instanceof Error && (err as { code?: string }).code === 'context_changed') {
          return reply.status(409).send({ error: err.message, code: 'context_changed' });
        }
        const message = err instanceof Error ? err.message : 'Recategorization failed';
        return reply.status(500).send({ error: message });
      }
    },
  );
}
