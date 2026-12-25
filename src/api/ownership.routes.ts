import type { FastifyInstance } from 'fastify';
import {
  applyOwnership,
  createOwnershipRule,
  deleteOwnershipRule,
  listOwnershipRules,
  updateOwnershipRule,
} from '../services/ownership.js';
import type { DeletedResponse, ErrorBody } from '../shared/api/common.js';
import {
  createOwnershipRuleSchema,
  ownershipRulesQuerySchema,
  updateOwnershipRuleSchema,
  type ApplyOwnershipResponse,
  type OwnershipRuleResponse,
  type OwnershipRulesResponse,
} from '../shared/api/ownership.js';
import { parseIntParam, sendServiceError, validateBody, validateQuery } from './helpers.js';

export async function ownershipRoutes(app: FastifyInstance) {
  app.get<{ Reply: OwnershipRulesResponse }>('/api/ownership/rules', async () => {
    return { rules: listOwnershipRules() };
  });

  app.post<{ Reply: { 201: OwnershipRuleResponse; '4xx': ErrorBody } }>(
    '/api/ownership/rules',
    async (request, reply) => {
      const data = validateBody(createOwnershipRuleSchema, request.body, reply);
      if (!data) return;
      const result = createOwnershipRule(data);
      if (!result.ok) {
        sendServiceError(reply, result);
        return;
      }
      return reply.status(201).send({ rule: result.rule });
    },
  );

  app.patch<{
    Params: { id: string };
    Reply: { 200: OwnershipRuleResponse; '4xx': ErrorBody };
  }>('/api/ownership/rules/:id', async (request, reply) => {
    const id = parseIntParam(request.params.id, 'ownership rule id', reply);
    if (id === null) return;
    const data = validateBody(updateOwnershipRuleSchema, request.body, reply);
    if (!data) return;
    const result = updateOwnershipRule(id, data);
    if (!result.ok) {
      sendServiceError(reply, result);
      return;
    }
    return { rule: result.rule };
  });

  app.delete<{
    Params: { id: string };
    Reply: { 200: DeletedResponse; '4xx': ErrorBody };
  }>('/api/ownership/rules/:id', async (request, reply) => {
    const id = parseIntParam(request.params.id, 'ownership rule id', reply);
    if (id === null) return;
    const result = deleteOwnershipRule(id);
    if (!result.ok) {
      sendServiceError(reply, result);
      return;
    }
    return { deleted: true };
  });

  app.post<{ Reply: { 200: ApplyOwnershipResponse; '4xx': ErrorBody } }>(
    '/api/ownership/apply',
    async (request, reply) => {
      const data = validateQuery(ownershipRulesQuerySchema, request.query, reply);
      if (!data) return;
      return applyOwnership({
        startDate: data.startDate,
        endDate: data.endDate,
        force: data.force,
      });
    },
  );
}
