import type {
  AdvisorChart,
  AdvisorChatEvent,
  AdvisorReply,
  AdvisorReplyResponse,
  AdvisorReplyState,
  AdvisorSession,
  AdvisorSessionCreatedResponse,
  AdvisorSessionMessage,
  AdvisorSessionMeta,
  AdvisorSessionResponse,
  AdvisorSessionsResponse,
  AdvisorSessionSummary,
  CategorizeInput,
  CategorizeResponse,
  CreateAdvisorSessionInput,
} from '@shared/api/advisor';
import type { DeletedResponse } from '@shared/api/common';
import type { SseFrame } from '@shared/sse-parser';
import { mutationOptions, queryOptions } from '@tanstack/react-query';
import { readEvents } from './events';
import { http, send } from './http';
import { queryClient } from './query-client';
import { refresh } from './resources';

export type {
  AdvisorChart,
  AdvisorChatEvent,
  AdvisorReply,
  AdvisorReplyState,
  AdvisorSession,
  AdvisorSessionMessage,
  AdvisorSessionMeta,
  AdvisorSessionSummary,
};

export const advisorQueries = {
  sessions: () =>
    queryOptions({
      queryKey: ['advisor', 'sessions'],
      queryFn: ({ signal }) => http.get<AdvisorSessionsResponse>('/ai/sessions', { signal }),
      select: ({ sessions }) => sessions,
    }),

  session: (id: string) =>
    queryOptions({
      queryKey: ['advisor', 'session', id],
      queryFn: ({ signal }) => http.get<AdvisorSessionResponse>(`/ai/sessions/${id}`, { signal }),
      select: ({ session }) => session,
    }),

  /** Reads the saved state of a running or finished reply by id. */
  reply: (sessionId: string, replyId: string) =>
    queryOptions({
      queryKey: ['advisor', 'reply', sessionId, replyId],
      queryFn: ({ signal }) =>
        http.get<AdvisorReplyResponse>(`/ai/sessions/${sessionId}/replies/${replyId}`, { signal }),
      select: ({ reply }) => reply,
    }),
};

export const createAdvisorSession = mutationOptions({
  mutationFn: (body: CreateAdvisorSessionInput = {}) =>
    http.post<AdvisorSessionCreatedResponse>('/ai/sessions', body),
  meta: { changes: ['advisor'] },
});

export const deleteAdvisorSession = mutationOptions({
  mutationFn: (id: string) => http.delete<DeletedResponse>(`/ai/sessions/${id}`),
  meta: { changes: ['advisor'] },
});

/** Runs AI categorization on a batch of uncategorized transactions. */
export const categorizeTransactions = mutationOptions({
  mutationFn: (body: CategorizeInput = {}) => http.post<CategorizeResponse>('/ai/categorize', body),
  meta: { changes: ['transactions'] },
});

/** Re-runs AI categorization across a date range. */
export const recategorizeTransactions = mutationOptions({
  mutationFn: (body: { startDate?: string; endDate?: string } = {}) =>
    http.post<CategorizeResponse>('/ai/recategorize', body),
  meta: { changes: ['transactions'] },
});

// ── Streaming chat ──

const VALID_REPLY_STATES = new Set<string>([
  'generating',
  'completed',
  'failed',
  'interrupted',
  'cancelled',
]);

/** Turns one SSE frame from `/api/ai/chat` into a typed advisor event, or `null` if unrecognized. */
export function parseAdvisorEvent(frame: SseFrame): AdvisorChatEvent | null {
  let payload: unknown;
  try {
    payload = JSON.parse(frame.data);
  } catch {
    return null;
  }
  if (!payload || typeof payload !== 'object') return null;
  const record = payload as Record<string, unknown>;

  switch (frame.event) {
    case 'accepted':
      if (typeof record.replyId !== 'string') return null;
      return {
        type: 'accepted',
        replyId: record.replyId,
        ...(typeof record.state === 'string' && VALID_REPLY_STATES.has(record.state)
          ? { state: record.state as AdvisorReplyState }
          : {}),
      };
    case 'text_delta':
    case 'status':
      return typeof record.text === 'string' ? { type: frame.event, text: record.text } : null;
    case 'result':
    case 'error':
      if (typeof record.text !== 'string') return null;
      return {
        type: frame.event,
        text: record.text,
        ...(typeof record.replyId === 'string' ? { replyId: record.replyId } : {}),
      };
    case 'chart':
      if (!record.chart || typeof record.chart !== 'object') return null;
      return { type: 'chart', chart: record.chart as AdvisorChart };
    default:
      return null;
  }
}

export interface AskAdvisorParams {
  sessionId: string;
  message: string;
  /**
   * Stable id for this question. Repeating the same `submissionId` with the same message
   * reattaches to a still-running reply or replays a finished one instead of asking twice.
   */
  submissionId?: string;
  signal?: AbortSignal;
}

/**
 * Sends a question (or reopens an existing reply with the same `submissionId`) and yields typed
 * reply events. Aborting `signal` stops reading immediately; a stream that ends without a terminal
 * `result` or `error` event throws so the caller can reopen or poll `advisorQueries.reply`.
 */
export async function* askAdvisor({
  sessionId,
  message,
  submissionId = crypto.randomUUID(),
  signal,
}: AskAdvisorParams): AsyncGenerator<AdvisorChatEvent> {
  const response = await send('POST', '/ai/chat', {
    body: { sessionId, message, submissionId },
    signal,
  });

  let terminal = false;
  let accepted = false;
  try {
    for await (const frame of readEvents(response)) {
      const event = parseAdvisorEvent(frame);
      if (!event) continue;
      if (event.type === 'accepted') accepted = true;
      if (event.type === 'result' || event.type === 'error') terminal = true;
      yield event;
    }
    if (!terminal && !signal?.aborted) {
      throw new Error('Reply outcome unknown');
    }
  } finally {
    if (accepted || terminal) {
      void refresh(queryClient, 'advisor', 'transactions', 'categories');
    }
  }
}

/** Fetches the latest state of a running or finished reply directly from the server. */
export async function readAdvisorReply(sessionId: string, replyId: string): Promise<AdvisorReply> {
  const { reply } = await queryClient.query({
    queryKey: ['advisor', 'reply', sessionId, replyId],
    queryFn: ({ signal }) =>
      http.get<AdvisorReplyResponse>(`/ai/sessions/${sessionId}/replies/${replyId}`, { signal }),
    staleTime: 0,
  });
  return reply;
}

export const cancelAdvisorReply = mutationOptions({
  mutationFn: ({ sessionId, replyId }: { sessionId: string; replyId: string }) =>
    http.post<AdvisorReplyResponse>(`/ai/sessions/${sessionId}/replies/${replyId}/cancel`, {}),
  meta: { changes: ['advisor'], showsOwnError: true },
});
