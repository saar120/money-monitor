import {
  pauseAlertEvaluations,
  resumeAlertEvaluations,
  drainAlertEvaluations,
} from '../telegram/alerts.js';
import {
  pauseTelegramDeliveries,
  resumeTelegramDeliveries,
  drainTelegramDeliveries,
} from '../telegram/delivery.js';
import { clearReplyImages } from '../ai/image-tools.js';
import { startTelegramBot, stopTelegramBot } from '../telegram/bot.js';
import { advisorReplies } from '../ai/advisor-replies.js';
import type { FastifyInstance } from 'fastify';
import type { ErrorBody } from '../shared/api/common.js';
import type { DemoStatusResponse, DemoToggleResponse } from '../shared/api/demo.js';
import { isDemoMode, swapToDemo, swapToReal } from '../db/connection.js';
import { seedDemoData } from '../db/demo-seed.js';
import {
  pauseScrapeAdmission,
  resumeScrapeAdmission,
  drainScrapeSessions,
} from '../scraper/session-manager.js';
import { drainPostImports } from '../services/post-import.js';
import { stopScheduler, startScheduler } from '../scraper/scheduler.js';

export async function demoRoutes(app: FastifyInstance) {
  let transition: Promise<void> | null = null;

  app.get<{ Reply: DemoStatusResponse }>('/api/demo/status', async () => {
    return { demoMode: isDemoMode() };
  });

  app.post<{ Reply: { 200: DemoToggleResponse; '4xx': ErrorBody } }>(
    '/api/demo/toggle',
    async (request, reply) => {
      const body = request.body as { enabled?: boolean } | null;
      const enabled = body?.enabled ?? !isDemoMode();

      if (transition)
        return reply.status(409).send({ error: 'A data-mode change is in progress.' });
      if (typeof enabled !== 'boolean')
        return reply.status(400).send({ error: 'enabled must be a boolean' });
      transition = (async () => {
        pauseScrapeAdmission();
        advisorReplies.pause();
        pauseAlertEvaluations();
        pauseTelegramDeliveries();
        stopScheduler();
        try {
          const replies = advisorReplies.drain(true);
          const telegram = Promise.resolve(stopTelegramBot());
          void telegram.catch(() => {});
          await drainScrapeSessions();
          await drainPostImports();
          await replies;
          await drainAlertEvaluations();
          await drainTelegramDeliveries();
          await telegram;
          clearReplyImages();
          if (enabled && !isDemoMode()) swapToDemo(seedDemoData);
          else if (!enabled && isDemoMode()) swapToReal();
        } finally {
          resumeScrapeAdmission();
          advisorReplies.resume();
          resumeAlertEvaluations();
          resumeTelegramDeliveries();
          await startTelegramBot();
          if (!isDemoMode()) startScheduler();
        }
      })();
      try {
        await transition;
      } finally {
        transition = null;
      }

      return { success: true, demoMode: isDemoMode() };
    },
  );
}
