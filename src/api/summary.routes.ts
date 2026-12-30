import { readHomeFinance } from '../services/home-finance.js';
import { FinancialCommandError } from '../services/financial-command.js';
import type { FastifyInstance } from 'fastify';
import type { ErrorBody } from '../shared/api/common.js';
import {
  recurringDecisionCommandSchema,
  recurringDetailQuerySchema,
  type RecurringDecisionResponse,
  type RecurringPaymentDetail,
  type RecurringPaymentsResult,
} from '../shared/api/recurring.js';
import { summaryQuerySchema, type SummaryResponse } from '../shared/api/summary.js';
import { validateQuery } from './helpers.js';
import { getSpendingSummary } from '../services/summary.js';
import {
  readRecurringPaymentDetail,
  readRecurringPayments,
  saveRecurringPaymentDecision,
} from '../services/recurring-payments.js';
import { db } from '../db/connection.js';
import { todayInIsrael } from '../shared/dates.js';

export async function summaryRoutes(app: FastifyInstance) {
  app.get('/api/home-finance', async (request, reply) => {
    const query = validateQuery(summaryQuerySchema, request.query, reply);
    if (!query) return;
    const today = todayInIsrael();
    const month = query.startDate?.slice(0, 7) ?? today.slice(0, 7);
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month))
      return reply.code(400).send({ error: 'Invalid month' });
    return readHomeFinance(db, month, today, query);
  });
  app.get<{ Reply: RecurringPaymentsResult }>('/api/recurring-payments', async () =>
    readRecurringPayments(db, todayInIsrael()),
  );
  app.get<{ Reply: { 200: RecurringPaymentDetail; '4xx': ErrorBody } }>(
    '/api/recurring-payments/detail',
    async (request, reply) => {
      const parsed = recurringDetailQuerySchema.safeParse(request.query);
      if (!parsed.success) return reply.code(400).send({ error: 'Invalid payment' });
      const detail = readRecurringPaymentDetail(db, todayInIsrael(), parsed.data);
      if (!detail) return reply.code(404).send({ error: 'Payment not found' });
      return detail;
    },
  );
  app.put<{ Reply: { 200: RecurringDecisionResponse; '4xx': ErrorBody } }>(
    '/api/recurring-payments/decision',
    async (request, reply) => {
      const body = request.body as Record<string, unknown> | null;
      if (!body?.commandId || body.expectedVersion === undefined)
        return reply
          .code(426)
          .send({ code: 'update_required', error: 'Update Money Monitor to save changes.' });
      const parsed = recurringDecisionCommandSchema.safeParse(body);
      if (!parsed.success) return reply.code(400).send({ error: 'Invalid payment decision' });
      try {
        const receipt = saveRecurringPaymentDecision(db, parsed.data);
        const result = await readRecurringPayments(db, todayInIsrael()).catch(() => null);
        return { receipt, result };
      } catch (cause) {
        if (cause instanceof FinancialCommandError)
          return reply.code(cause.status).send({ code: cause.code, error: cause.code });
        throw cause;
      }
    },
  );
  app.get<{ Reply: { 200: SummaryResponse; '4xx': ErrorBody } }>(
    '/api/transactions/summary',
    async (request, reply) => {
      const data = validateQuery(summaryQuerySchema, request.query, reply);
      if (!data) return;
      const { groupBy, ...filters } = data;
      return getSpendingSummary(filters, groupBy);
    },
  );
}
