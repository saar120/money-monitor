import type { FastifyInstance } from 'fastify';
import { validateQuery } from './helpers.js';
import type { ErrorBody } from '../shared/api/common.js';
import {
  netWorthChangesQuerySchema,
  netWorthHistoryQuerySchema,
  type NetWorth,
  type NetWorthChanges,
  type NetWorthHistory,
} from '../shared/api/net-worth.js';
import { getNetWorth, getNetWorthChanges, getNetWorthHistory } from '../services/net-worth.js';

export async function netWorthRoutes(app: FastifyInstance) {
  // GET /api/net-worth
  app.get<{ Reply: NetWorth }>('/api/net-worth', async () => {
    return getNetWorth();
  });

  // GET /api/net-worth/history
  app.get<{
    Querystring: Record<string, string>;
    Reply: { 200: NetWorthHistory; '4xx': ErrorBody };
  }>('/api/net-worth/history', async (request, reply) => {
    const query = validateQuery(netWorthHistoryQuerySchema, request.query, reply);
    if (!query) return;

    const result = await getNetWorthHistory({
      startDate: query.startDate,
      endDate: query.endDate,
      granularity: query.granularity,
    });
    if ('error' in result) return reply.status(400).send({ error: result.error });
    return result;
  });

  // GET /api/net-worth/changes
  app.get<{
    Querystring: Record<string, string>;
    Reply: { 200: NetWorthChanges; '4xx': ErrorBody };
  }>('/api/net-worth/changes', async (request, reply) => {
    const query = validateQuery(netWorthChangesQuerySchema, request.query, reply);
    if (!query) return;

    const result = await getNetWorthChanges({
      from: query.from,
      to: query.to,
    });
    if ('error' in result) return reply.status(400).send({ error: result.error });
    return result;
  });
}
