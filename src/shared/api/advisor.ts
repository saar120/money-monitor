import { z } from 'zod';
import type { Transaction } from '../types.js';

// ── Charts & Replies ──

export const advisorChartSchema = z.object({
  kind: z.enum(['bar', 'line']),
  title: z.string().min(1).max(100),
  currencyCode: z.literal('ILS'),
  points: z
    .array(z.object({ label: z.string().min(1).max(60), value: z.number().finite() }))
    .min(1)
    .max(24),
});
export type AdvisorChart = z.infer<typeof advisorChartSchema>;

export type AdvisorReplyState = 'generating' | 'completed' | 'failed' | 'interrupted' | 'cancelled';

export interface AdvisorReply {
  type: 'reply';
  id: string;
  sessionId: string;
  clientId: string;
  questionDigest: string;
  state: AdvisorReplyState;
  acceptedAt: string;
  finishedAt?: string;
  text?: string;
  chart?: AdvisorChart;
  error?: string;
}

export interface AdvisorSessionSummary {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
}

export interface AdvisorSessionMeta extends AdvisorSessionSummary {
  type: 'meta';
}

export interface AdvisorSessionMessage {
  type: 'message';
  id?: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
  chart?: AdvisorChart;
}

export interface AdvisorSession {
  meta: AdvisorSessionMeta;
  messages: AdvisorSessionMessage[];
  replies?: AdvisorReply[];
}

export type AdvisorChatEvent =
  | { type: 'accepted'; replyId: string; state?: AdvisorReplyState }
  | { type: 'text_delta'; text: string }
  | { type: 'status'; text: string }
  | { type: 'chart'; chart: AdvisorChart }
  | { type: 'result'; replyId?: string; text: string }
  | { type: 'error'; replyId?: string; text: string };

// ── Requests ──

export const createAdvisorSessionSchema = z.object({
  id: z.string().uuid().optional(),
});
export type CreateAdvisorSessionInput = z.input<typeof createAdvisorSessionSchema>;

export const sessionChatSchema = z.object({
  submissionId: z.string().uuid().optional(),
  sessionId: z.string().uuid(),
  message: z.string().min(1).max(10000),
});
export type SessionChatInput = z.input<typeof sessionChatSchema>;

export const categorizeSchema = z.object({
  batchSize: z.number().int().min(1).max(500).default(50),
});
export type CategorizeInput = Partial<z.input<typeof categorizeSchema>>;

export const recategorizeSchema = z.object({
  startDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  endDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  ids: z.array(z.number().int().positive()).min(1).max(200).optional(),
  contextToken: z.string().min(1).max(64).optional(),
});
export type RecategorizeInput = z.input<typeof recategorizeSchema>;

// ── Responses ──

export interface AdvisorSessionsResponse {
  sessions: AdvisorSessionSummary[];
}

export interface AdvisorSessionCreatedResponse {
  session: AdvisorSessionMeta;
}

export interface AdvisorSessionResponse {
  session: AdvisorSession;
}

export interface AdvisorReplyResponse {
  reply: AdvisorReply;
}

export interface CategorizeResponse {
  categorized: number;
}

export interface RecategorizeByIdsResponse {
  categorized: number;
  transactions: Transaction[];
  contextToken: string;
}

export type RecategorizeResponse = CategorizeResponse | RecategorizeByIdsResponse;
