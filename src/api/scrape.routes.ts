import type { FastifyInstance } from 'fastify';
import { eq, desc, inArray } from 'drizzle-orm';
import { db, isDemoMode } from '../db/connection.js';
import { accounts, scrapeLogs, scrapeSessions } from '../db/schema.js';
import type { ErrorBody, SuccessResponse } from '../shared/api/common.js';
import {
  otpSubmitSchema,
  scrapeLogsQuerySchema,
  scrapeSessionsQuerySchema,
  type ScrapeEvent,
  type ScrapeLogEntry,
  type ScrapeLogsResponse,
  type ScrapeSessionResponse,
  type ScrapeSessionsResponse,
  type ScrapeTriggerResponse,
} from '../shared/api/sync.js';
import { parseIntParam, validateBody, validateQuery } from './helpers.js';
import { addSseClient, removeSseClient } from './sse.js';
import { pendingOtpChallenges, submitOtp } from '../scraper/otp-bridge.js';
import {
  pendingManualActionChallenges,
  confirmManualAction,
} from '../scraper/manual-action-bridge.js';
import {
  cancelSession,
  hasActiveSessions,
  getActiveSessions,
  getUniqueActiveAccounts,
  runScrapeSession,
} from '../scraper/session-manager.js';
import type { ScrapeLog } from '../shared/types.js';

type AccountInfo = { id: number; displayName: string; companyId: string };

function loadAccountMap() {
  const allAccounts = db
    .select({ id: accounts.id, displayName: accounts.displayName, companyId: accounts.companyId })
    .from(accounts)
    .all();
  return new Map(allAccounts.map((a) => [a.id, a]));
}

function enrichLogsWithAccountNames(
  logs: ScrapeLog[],
  accountMap: Map<number, AccountInfo>,
): ScrapeLogEntry[] {
  return logs.map((log) => {
    const account = accountMap.get(log.accountId);
    return {
      ...log,
      accountName: account?.displayName ?? 'Unknown',
      companyId: account?.companyId ?? '',
    };
  });
}

export async function scrapeRoutes(app: FastifyInstance) {
  // ─── SSE endpoint ───

  app.get('/api/scrape/events', (request, reply) => {
    reply.hijack();
    const res = reply.raw;

    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-store',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    });

    // Send connected event only to this client
    const connected: ScrapeEvent = { type: 'connected' };
    res.write(`data: ${JSON.stringify(connected)}\n\n`);
    addSseClient(res);

    const heartbeat = setInterval(() => {
      res.write(':\n\n');
    }, 30_000);

    request.raw.on('close', () => {
      clearInterval(heartbeat);
      removeSseClient(res);
    });
  });

  // ─── OTP submit ───

  app.post<{ Reply: { 200: SuccessResponse; '4xx': ErrorBody } }>(
    '/api/scrape/otp',
    async (request, reply) => {
      const data = validateBody(otpSubmitSchema, request.body, reply);
      if (!data) return;

      const { accountId, code, challengeId } = data;
      const accepted = submitOtp(accountId, code, challengeId);

      if (!accepted) {
        return reply.status(404).send({ error: 'No pending OTP request for this account' });
      }

      return { success: true };
    },
  );

  // ─── Manual login confirm ───

  app.post<{
    Params: { accountId: string };
    Reply: { 200: SuccessResponse; '4xx': ErrorBody };
  }>('/api/scrape/manual-confirm/:accountId', async (request, reply) => {
    const accountId = parseIntParam(request.params.accountId, 'account ID', reply);
    if (accountId === null) return;

    const body = request.body as { challengeId?: string } | null;
    const accepted = confirmManualAction(accountId, undefined, body?.challengeId);
    if (!accepted) {
      return reply.status(404).send({ error: 'No pending manual login for this account' });
    }

    return { success: true };
  });

  // ─── Scrape single account (fire-and-forget) ───

  app.post<{
    Params: { accountId: string };
    Reply: { 202: ScrapeTriggerResponse; '4xx': ErrorBody };
  }>('/api/scrape/:accountId', async (request, reply) => {
    if (isDemoMode()) return reply.status(400).send({ error: 'Scraping is disabled in demo mode' });
    const accountId = parseIntParam(request.params.accountId, 'account ID', reply);
    if (accountId === null) return;

    const account = db.select().from(accounts).where(eq(accounts.id, accountId)).get();
    if (!account) return reply.status(404).send({ error: 'Account not found' });

    if (hasActiveSessions()) {
      return reply.status(429).send({ error: 'A scrape is already in progress' });
    }

    const { session } = runScrapeSession('single', [account]);
    return reply.status(202).send({ sessionId: session.id });
  });

  // ─── Scrape all accounts (fire-and-forget) ───

  app.post<{ Reply: { 202: ScrapeTriggerResponse; '4xx': ErrorBody } }>(
    '/api/scrape/all',
    async (_request, reply) => {
      if (isDemoMode())
        return reply.status(400).send({ error: 'Scraping is disabled in demo mode' });
      if (hasActiveSessions()) {
        return reply.status(429).send({ error: 'A scrape is already in progress' });
      }

      const uniqueAccounts = getUniqueActiveAccounts();
      const { session } = runScrapeSession('manual', uniqueAccounts);
      return reply.status(202).send({ sessionId: session.id });
    },
  );

  // ─── Cancel session ───

  app.post<{
    Params: { sessionId: string };
    Reply: { 200: SuccessResponse; '4xx': ErrorBody };
  }>('/api/scrape/cancel/:sessionId', async (request, reply) => {
    const sessionId = parseIntParam(request.params.sessionId, 'session ID', reply);
    if (sessionId === null) return;

    const cancelled = cancelSession(sessionId);
    if (!cancelled) return reply.status(404).send({ error: 'No active session found' });

    return { success: true };
  });

  // ─── List sessions ───

  app.get<{ Reply: { 200: ScrapeSessionsResponse; '4xx': ErrorBody } }>(
    '/api/scrape/sessions',
    async (request, reply) => {
      const data = validateQuery(scrapeSessionsQuerySchema, request.query, reply);
      if (!data) return;
      const { limit, offset } = data;

      const sessions = db
        .select()
        .from(scrapeSessions)
        .orderBy(desc(scrapeSessions.startedAt))
        .limit(limit)
        .offset(offset)
        .all();

      const accountMap = loadAccountMap();
      const sessionIds = sessions.map((s) => s.id);

      const logsBySession = new Map<number, ScrapeLog[]>();
      if (sessionIds.length > 0) {
        const allLogs = db
          .select()
          .from(scrapeLogs)
          .where(inArray(scrapeLogs.sessionId, sessionIds))
          .all();
        for (const log of allLogs) {
          if (log.sessionId == null) continue;
          const list = logsBySession.get(log.sessionId);
          if (list) list.push(log);
          else logsBySession.set(log.sessionId, [log]);
        }
      }

      const sessionsWithLogs = sessions.map((session) => ({
        ...session,
        logs: enrichLogsWithAccountNames(logsBySession.get(session.id) ?? [], accountMap),
      }));

      const activeSessionsList = getActiveSessions().map((a) => ({
        ...a.session,
        revision: a.revision,
        stage: a.stage,
        accountStates: a.accountStates,
        logs: [],
      }));

      return {
        sessions: sessionsWithLogs,
        activeSessions: activeSessionsList,
        challenges: { otp: pendingOtpChallenges(), manual: pendingManualActionChallenges() },
      };
    },
  );

  // ─── Single session detail ───

  app.get<{
    Params: { id: string };
    Reply: { 200: ScrapeSessionResponse; '4xx': ErrorBody };
  }>('/api/scrape/sessions/:id', async (request, reply) => {
    const id = parseIntParam(request.params.id, 'session ID', reply);
    if (id === null) return;

    const session = db.select().from(scrapeSessions).where(eq(scrapeSessions.id, id)).get();
    if (!session) return reply.status(404).send({ error: 'Session not found' });

    const logs = db.select().from(scrapeLogs).where(eq(scrapeLogs.sessionId, id)).all();

    return {
      session: { ...session, logs: enrichLogsWithAccountNames(logs, loadAccountMap()) },
    };
  });

  // ─── Scrape logs ───

  app.get<{ Reply: { 200: ScrapeLogsResponse; '4xx': ErrorBody } }>(
    '/api/scrape/logs',
    async (request, reply) => {
      const data = validateQuery(scrapeLogsQuerySchema, request.query, reply);
      if (!data) return;
      const { accountId, limit } = data;

      const logs =
        accountId !== undefined
          ? db
              .select()
              .from(scrapeLogs)
              .where(eq(scrapeLogs.accountId, accountId))
              .orderBy(desc(scrapeLogs.startedAt))
              .limit(limit)
              .all()
          : db.select().from(scrapeLogs).orderBy(desc(scrapeLogs.startedAt)).limit(limit).all();

      return { logs };
    },
  );
}
