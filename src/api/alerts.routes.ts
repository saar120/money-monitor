import type { FastifyInstance } from 'fastify';
import type { AlertSettings, TestAlertResponse } from '../shared/api/alerts.js';
import type { ErrorBody } from '../shared/api/common.js';
import {
  updateAlertSettings,
  getDefaultSettings,
  getPublicSettings,
  type AlertPublicSettings,
} from '../telegram/alert-settings.js';
import { sendTestAlertMessage } from '../telegram/alerts.js';

/** Pick only known public keys from an untrusted body. */
function pickPublicFields(body: Record<string, unknown>): Partial<AlertPublicSettings> {
  const patch: Partial<AlertPublicSettings> = {};
  if (typeof body.enabled === 'boolean') patch.enabled = body.enabled;
  if (typeof body.largeChargeThreshold === 'number')
    patch.largeChargeThreshold = body.largeChargeThreshold;
  if (typeof body.unusualSpendingPercent === 'number')
    patch.unusualSpendingPercent = body.unusualSpendingPercent;
  if (typeof body.reportScrapeErrors === 'boolean')
    patch.reportScrapeErrors = body.reportScrapeErrors;
  if (body.monthlySummary && typeof body.monthlySummary === 'object') {
    const ms = body.monthlySummary as Record<string, unknown>;
    const sub: Partial<AlertPublicSettings['monthlySummary']> = {};
    if (typeof ms.enabled === 'boolean') sub.enabled = ms.enabled;
    if (typeof ms.dayOfMonth === 'number') sub.dayOfMonth = ms.dayOfMonth;
    if (Object.keys(sub).length > 0)
      patch.monthlySummary = sub as AlertPublicSettings['monthlySummary'];
  }
  return patch;
}

export async function alertsRoutes(app: FastifyInstance) {
  /** Get current alert settings */
  app.get<{ Reply: AlertSettings }>('/api/alerts/settings', async () => {
    return getPublicSettings();
  });

  /** Update alert settings (partial merge) */
  app.patch<{ Reply: AlertSettings }>('/api/alerts/settings', async (request) => {
    const patch = pickPublicFields((request.body ?? {}) as Record<string, unknown>);
    updateAlertSettings(patch);
    return getPublicSettings();
  });

  /** Reset alert settings to defaults */
  app.post<{ Reply: AlertSettings }>('/api/alerts/settings/reset', async () => {
    updateAlertSettings(getDefaultSettings());
    return getPublicSettings();
  });

  /** Send a test alert to all connected Telegram chats */
  app.post<{ Reply: { 200: TestAlertResponse; 500: ErrorBody } }>(
    '/api/alerts/test',
    async (_request, reply) => {
      try {
        await sendTestAlertMessage();
        return { success: true, message: 'Test alert sent' };
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        return reply.status(500).send({ error: msg });
      }
    },
  );
}
