import { eq, and, inArray } from 'drizzle-orm';
import { db } from '../db/connection.js';
import { accounts, scrapeSessions } from '../db/schema.js';
import type { Account, ScrapeSession } from '../shared/types.js';
import { scrapeAccount } from './scraper.service.js';
import type { ScrapeResult } from './scraper.service.js';
import { broadcastSseEvent, type ScrapeStage } from '../api/sse.js';
import {
  enqueuePostImport,
  runPostImport,
  type PostImportResult,
} from '../services/post-import.js';

export interface LiveAccountProgress {
  accountId: number;
  status: 'queued' | 'scraping' | 'done' | 'error';
  transactionsFound?: number;
  transactionsNew?: number;
  durationMs?: number;
  error?: string;
}

interface ActiveSession {
  session: ScrapeSession;
  abortController: AbortController;
  /** Promise that resolves when the session completes */
  promise: Promise<void>;
  revision: number;
  stage: ScrapeStage;
  accountStates: Record<number, LiveAccountProgress>;
}

const activeSessions = new Map<number, ActiveSession>();

export function getActiveSessions(): ActiveSession[] {
  return Array.from(activeSessions.values());
}

function createSession(
  trigger: 'manual' | 'scheduled' | 'single',
  accountIds: number[],
): { session: ScrapeSession; abortController: AbortController } {
  const session = db
    .insert(scrapeSessions)
    .values({
      trigger,
      status: 'running',
      accountIds: JSON.stringify(accountIds),
      startedAt: new Date().toISOString(),
    })
    .returning()
    .get();

  const abortController = new AbortController();
  return { session, abortController };
}

function registerActiveSession(
  session: ScrapeSession,
  abortController: AbortController,
  promise: Promise<void>,
  accountIds: number[],
): void {
  const accountStates: Record<number, LiveAccountProgress> = {};
  for (const id of accountIds) {
    accountStates[id] = { accountId: id, status: 'queued' };
  }
  activeSessions.set(session.id, {
    session,
    abortController,
    promise,
    revision: 1,
    stage: 'scraping',
    accountStates,
  });
}

function completeSession(sessionId: number, status: 'completed' | 'error' | 'cancelled'): void {
  const active = activeSessions.get(sessionId);
  if (active?.abortController.signal.aborted) status = 'cancelled';
  db.update(scrapeSessions)
    .set({ status, completedAt: new Date().toISOString() })
    .where(eq(scrapeSessions.id, sessionId))
    .run();
  activeSessions.delete(sessionId);
}

export function cancelSession(sessionId: number): boolean {
  const active = activeSessions.get(sessionId);
  if (!active) return false;

  active.session.status = 'cancelling';
  active.stage = 'cancelling';
  active.revision++;
  active.abortController.abort();
  db.update(scrapeSessions)
    .set({ status: 'cancelling' })
    .where(eq(scrapeSessions.id, sessionId))
    .run();
  broadcastSseEvent({
    type: 'session-updated',
    sessionId,
    status: 'cancelling',
    stage: 'cancelling',
    revision: active.revision,
  });
  return true;
}

export function hasActiveSessions(): boolean {
  return activeSessions.size > 0;
}

export function getUniqueActiveAccounts(): Account[] {
  const activeAccounts = db
    .select()
    .from(accounts)
    .where(and(eq(accounts.isActive, true), eq(accounts.manualScrapeOnly, false)))
    .all();
  const seen = new Set<string>();
  const unique: Account[] = [];
  for (const account of activeAccounts) {
    if (!seen.has(account.credentialsRef)) {
      seen.add(account.credentialsRef);
      unique.push(account);
    }
  }
  return unique;
}

export function runScrapeSession(
  trigger: 'manual' | 'scheduled' | 'single',
  accountsToScrape: Account[],
): { session: ScrapeSession } {
  if (hasActiveSessions() || !accepting)
    throw new Error('A scrape is already in progress or admission is paused');
  const accountIds = accountsToScrape.map((a) => a.id);
  const { session, abortController } = createSession(trigger, accountIds);
  broadcastSseEvent({
    type: 'session-started',
    sessionId: session.id,
    accountIds,
    trigger,
    stage: 'scraping',
  });

  const promise = Promise.resolve().then(async () => {
    const allResults: ScrapeResult[] = [];
    const categorizePending: Promise<PostImportResult | void>[] = [];
    try {
      let hasError = false;
      const active = activeSessions.get(session.id);
      for (const account of accountsToScrape) {
        if (abortController.signal.aborted) break;
        if (active) {
          active.accountStates[account.id] = { accountId: account.id, status: 'scraping' };
        }
        broadcastSseEvent({
          type: 'account-scrape-started',
          sessionId: session.id,
          accountId: account.id,
        });
        const { results, categorizePending: pending } = await scrapeAccount(
          account,
          session.id,
          abortController.signal,
        );
        if (pending) categorizePending.push(pending);
        for (const result of results) {
          allResults.push(result);
          if (!result.success) hasError = true;
          if (active) {
            active.accountStates[result.accountId] = {
              accountId: result.accountId,
              status: result.success ? 'done' : 'error',
              transactionsFound: result.transactionsFound,
              transactionsNew: result.transactionsNew,
              durationMs: result.durationMs,
              error: result.error,
            };
          }
          broadcastSseEvent({
            type: result.success ? 'account-scrape-done' : 'account-scrape-error',
            sessionId: session.id,
            accountId: result.accountId,
            transactionsFound: result.transactionsFound,
            transactionsNew: result.transactionsNew,
            durationMs: result.durationMs,
            error: result.error,
            errorType: result.errorType,
          });
        }
      }
      const transactionsFound = allResults.reduce((sum, r) => sum + (r.transactionsFound ?? 0), 0);
      const transactionsNew = allResults.reduce((sum, r) => sum + (r.transactionsNew ?? 0), 0);
      if (active && !abortController.signal.aborted) {
        active.session.status = 'finalizing';
        active.stage = categorizePending.length && transactionsNew > 0 ? 'categorizing' : 'alerts';
        broadcastSseEvent({
          type: 'session-updated',
          sessionId: session.id,
          status: 'finalizing',
          stage: active.stage,
          transactionsFound,
          transactionsNew,
          revision: ++active.revision,
        });
      }
      const enrichment = await Promise.allSettled(categorizePending);
      let categorizedCount = 0;
      const categorizationErrors: string[] = [];
      for (const settled of enrichment) {
        if (settled.status === 'fulfilled') {
          if (settled.value && typeof settled.value.categorized === 'number') {
            categorizedCount += settled.value.categorized;
          }
        } else {
          hasError = true;
          const reason = settled.reason;
          categorizationErrors.push(reason instanceof Error ? reason.message : String(reason));
        }
      }
      const categorizationError = categorizationErrors[0];
      if (!abortController.signal.aborted && allResults.length) {
        if (active) {
          active.stage = 'alerts';
          broadcastSseEvent({
            type: 'session-updated',
            sessionId: session.id,
            status: 'finalizing',
            stage: 'alerts',
            transactionsFound,
            transactionsNew,
            categorizedCount,
            categorizationError,
            revision: ++active.revision,
          });
        }
        const notificationJob = enqueuePostImport(
          `scrape-session:${session.id}:alerts`,
          [],
          allResults,
        );
        await runPostImport(notificationJob, abortController.signal);
      }
      const finalStatus = abortController.signal.aborted
        ? 'cancelled'
        : hasError
          ? 'error'
          : 'completed';
      completeSession(session.id, finalStatus);
      broadcastSseEvent({
        type: 'session-completed',
        sessionId: session.id,
        status: finalStatus,
        transactionsFound,
        transactionsNew,
        categorizedCount,
        ...(categorizationError ? { categorizationError, error: categorizationError } : {}),
      });
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : String(err);
      console.error(`[Scrape] Session ${session.id} failed:`, errorMessage);
      await Promise.allSettled(categorizePending);
      const status = abortController.signal.aborted ? 'cancelled' : 'error';
      completeSession(session.id, status);
      broadcastSseEvent({
        type: 'session-completed',
        sessionId: session.id,
        status,
        error: errorMessage,
      });
    } finally {
      await Promise.allSettled(categorizePending);
      activeSessions.delete(session.id);
    }
  });

  registerActiveSession(session, abortController, promise, accountIds);
  return { session };
}

let accepting = true;
export function pauseScrapeAdmission() {
  accepting = false;
}
export function resumeScrapeAdmission() {
  accepting = true;
}
export async function drainScrapeSessions(cancel = true) {
  const sessions = getActiveSessions();
  if (cancel) for (const active of sessions) cancelSession(active.session.id);
  await Promise.allSettled(sessions.map((active) => active.promise));
}
export function recoverInterruptedScrapes() {
  db.update(scrapeSessions)
    .set({ status: 'interrupted', completedAt: new Date().toISOString() })
    .where(inArray(scrapeSessions.status, ['running', 'cancelling', 'finalizing']))
    .run();
}
