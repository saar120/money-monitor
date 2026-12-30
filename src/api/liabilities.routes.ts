import type { FastifyInstance } from 'fastify';
import { parseIntParam, validateBody, validateQuery, sendServiceError } from './helpers.js';
import type { ErrorBody } from '../shared/api/common.js';
import {
  createLiabilitySchema,
  liabilitiesQuerySchema,
  updateLiabilitySchema,
  type Liability,
} from '../shared/api/liabilities.js';
import {
  listLiabilities,
  createLiability,
  updateLiability,
  deactivateLiability,
} from '../services/liabilities.js';

export async function liabilitiesRoutes(app: FastifyInstance) {
  // GET /api/liabilities
  app.get<{
    Querystring: Record<string, string>;
    Reply: { 200: Liability[]; '4xx': ErrorBody };
  }>('/api/liabilities', async (request, reply) => {
    const query = validateQuery(liabilitiesQuerySchema, request.query, reply);
    if (!query) return;

    return listLiabilities({ includeInactive: query.includeInactive });
  });

  // POST /api/liabilities
  app.post<{ Reply: { 201: Liability; '4xx': ErrorBody } }>(
    '/api/liabilities',
    async (request, reply) => {
      const data = validateBody(createLiabilitySchema, request.body, reply);
      if (!data) return;

      const result = await createLiability(data);
      if (!result.ok) {
        sendServiceError(reply, result);
        return;
      }
      return reply.status(201).send(result.liability);
    },
  );

  // PUT /api/liabilities/:id
  app.put<{
    Params: { id: string };
    Reply: { 200: Liability; '4xx': ErrorBody };
  }>('/api/liabilities/:id', async (request, reply) => {
    const id = parseIntParam(request.params.id, 'liability ID', reply);
    if (id === null) return;

    const data = validateBody(updateLiabilitySchema, request.body, reply);
    if (!data) return;

    const result = await updateLiability(id, data);
    if (!result.ok) {
      sendServiceError(reply, result);
      return;
    }
    return result.liability;
  });

  // DELETE /api/liabilities/:id (soft delete)
  app.delete<{
    Params: { id: string };
    Reply: { 204: void; '4xx': ErrorBody };
  }>('/api/liabilities/:id', async (request, reply) => {
    const id = parseIntParam(request.params.id, 'liability ID', reply);
    if (id === null) return;

    const result = await deactivateLiability(id);
    if (!result.ok) {
      sendServiceError(reply, result);
      return;
    }
    return reply.status(204).send();
  });
}
