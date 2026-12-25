import { z } from 'zod';
import type { ScrapeLog, ScrapeSession } from '../types.js';

export type { ScrapeLog, ScrapeSession };

export type ScrapeStage = 'scraping' | 'categorizing' | 'alerts' | 'cancelling';
export type ScrapeTrigger = 'manual' | 'scheduled' | 'single';

export interface ScrapeChallenge {
  accountId: number;
  challengeId: string;
  sessionId?: number;
}

export interface LiveAccountProgress {
  accountId: number;
  status: 'queued' | 'scraping' | 'done' | 'error';
  transactionsFound?: number;
  transactionsNew?: number;
  durationMs?: number;
  error?: string;
}

export type ScrapeEvent =
  | { type: 'connected' }
  | {
      type: 'session-started';
      sessionId: number;
      accountIds: number[];
      trigger: ScrapeTrigger;
      stage: ScrapeStage;
    }
  | {
      type: 'session-updated';
      sessionId: number;
      status: string;
      stage: ScrapeStage;
      revision: number;
      transactionsFound?: number;
      transactionsNew?: number;
      categorizedCount?: number;
      categorizationError?: string;
    }
  | {
      type: 'session-completed';
      sessionId: number;
      status: 'completed' | 'error' | 'cancelled';
      transactionsFound?: number;
      transactionsNew?: number;
      categorizedCount?: number;
      categorizationError?: string;
      error?: string;
    }
  | {
      type: 'account-scrape-started';
      sessionId: number;
      accountId: number;
    }
  | {
      type: 'account-scrape-done';
      sessionId: number;
      accountId: number;
      transactionsFound?: number;
      transactionsNew?: number;
      durationMs?: number;
      error?: string;
      errorType?: string;
    }
  | {
      type: 'account-scrape-error';
      sessionId: number;
      accountId: number;
      transactionsFound?: number;
      transactionsNew?: number;
      durationMs?: number;
      error?: string;
      errorType?: string;
    }
  | {
      type: 'otp-required';
      accountId: number;
      challengeId: string;
      sessionId?: number;
      message?: string;
    }
  | {
      type: 'manual-action-required';
      accountId: number;
      challengeId: string;
      sessionId?: number;
      message?: string;
    };

export type ScrapeEventType = ScrapeEvent['type'];

// ── Requests ──

export const otpSubmitSchema = z.object({
  challengeId: z.string().uuid(),
  accountId: z.coerce.number().int().positive(),
  code: z.string().min(1).max(20),
});
export type OtpSubmitInput = z.output<typeof otpSubmitSchema>;

export const manualConfirmSchema = z.object({
  challengeId: z.string().optional(),
});
export type ManualConfirmInput = {
  challengeId: string;
};

export const scrapeLogsQuerySchema = z.object({
  accountId: z.coerce.number().int().positive().optional(),
  limit: z.coerce.number().int().min(1).max(500).default(50),
});
export type ScrapeLogsQuery = Partial<z.output<typeof scrapeLogsQuerySchema>>;

export const scrapeSessionsQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(20),
  offset: z.coerce.number().int().min(0).default(0),
});
export type ScrapeSessionsQuery = Partial<z.output<typeof scrapeSessionsQuerySchema>>;

// ── Responses ──

export interface ScrapeLogEntry extends ScrapeLog {
  accountName: string;
  companyId: string;
}

export interface ScrapeSessionWithLogs extends ScrapeSession {
  logs: ScrapeLogEntry[];
}

export interface ActiveScrapeSession extends ScrapeSession {
  revision: number;
  stage: ScrapeStage;
  accountStates: Record<number, LiveAccountProgress>;
  logs: ScrapeLogEntry[];
}

export interface ScrapeChallenges {
  otp: ScrapeChallenge[];
  manual: ScrapeChallenge[];
}

export interface ScrapeSessionsResponse {
  sessions: ScrapeSessionWithLogs[];
  activeSessions: ActiveScrapeSession[];
  challenges: ScrapeChallenges;
}

export interface ScrapeSessionResponse {
  session: ScrapeSessionWithLogs;
}

export interface ScrapeLogsResponse {
  logs: ScrapeLog[];
}

export interface ScrapeTriggerResponse {
  sessionId: number;
}
