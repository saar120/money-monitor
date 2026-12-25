import type { FastifyInstance } from 'fastify';
import {
  listBudgets,
  getBudget,
  createBudget,
  updateBudget,
  deleteBudget,
  transferBudget,
  getBudgetProgress,
  getAllBudgetProgress,
} from '../services/budgets.js';
import {
  budgetProgressQuerySchema,
  createBudgetSchema,
  transferBudgetSchema,
  updateBudgetSchema,
  type BudgetProgress,
  type BudgetProgressListResponse,
  type BudgetResponse,
  type BudgetsResponse,
  type BudgetTransferResponse,
} from '../shared/api/budgets.js';
import type { DeletedResponse, ErrorBody } from '../shared/api/common.js';
import { parseIntParam, validateBody, validateQuery, sendServiceError } from './helpers.js';

export async function budgetsRoutes(app: FastifyInstance) {
  app.get<{ Reply: BudgetsResponse }>('/api/budgets', async () => {
    return { budgets: listBudgets() };
  });

  app.get<{ Reply: { 200: BudgetProgressListResponse; '4xx': ErrorBody } }>(
    '/api/budgets/progress',
    async (request, reply) => {
      const query = validateQuery(budgetProgressQuerySchema, request.query, reply);
      if (!query) return;
      return {
        progress: getAllBudgetProgress(query.monthlyView ?? false, query.referenceDate),
      };
    },
  );

  app.get<{
    Params: { id: string };
    Reply: { 200: BudgetResponse; '4xx': ErrorBody };
  }>('/api/budgets/:id', async (request, reply) => {
    const id = parseIntParam(request.params.id, 'budget id', reply);
    if (id === null) return;
    const budget = getBudget(id);
    if (!budget) return reply.status(404).send({ error: 'Budget not found' });
    return { budget };
  });

  app.get<{
    Params: { id: string };
    Reply: { 200: BudgetProgress; '4xx': ErrorBody };
  }>('/api/budgets/:id/progress', async (request, reply) => {
    const id = parseIntParam(request.params.id, 'budget id', reply);
    if (id === null) return;
    const query = validateQuery(budgetProgressQuerySchema, request.query, reply);
    if (!query) return;
    const progress = getBudgetProgress(id, query.monthlyView ?? false, query.referenceDate);
    if (!progress) return reply.status(404).send({ error: 'Budget not found' });
    return progress;
  });

  app.post<{ Reply: { 201: BudgetResponse; '4xx': ErrorBody } }>(
    '/api/budgets',
    async (request, reply) => {
      const data = validateBody(createBudgetSchema, request.body, reply);
      if (!data) return;
      const { budget } = createBudget(data);
      return reply.status(201).send({ budget });
    },
  );

  app.post<{ Reply: { 200: BudgetTransferResponse; '4xx': ErrorBody } }>(
    '/api/budgets/transfer',
    async (request, reply) => {
      const data = validateBody(transferBudgetSchema, request.body, reply);
      if (!data) return;
      const result = transferBudget(data);
      if (!result.ok) {
        return reply.status(result.status).send({
          error: result.error,
          ...(result.current ? { current: result.current } : {}),
        });
      }
      return { from: result.from, to: result.to };
    },
  );

  app.patch<{
    Params: { id: string };
    Reply: { 200: BudgetResponse; '4xx': ErrorBody };
  }>('/api/budgets/:id', async (request, reply) => {
    const id = parseIntParam(request.params.id, 'budget id', reply);
    if (id === null) return;
    const data = validateBody(updateBudgetSchema, request.body, reply);
    if (!data) return;
    const result = updateBudget(id, data);
    if (!result.ok) {
      sendServiceError(reply, result);
      return;
    }
    return { budget: result.budget };
  });

  app.delete<{
    Params: { id: string };
    Reply: { 200: DeletedResponse; '4xx': ErrorBody };
  }>('/api/budgets/:id', async (request, reply) => {
    const id = parseIntParam(request.params.id, 'budget id', reply);
    if (id === null) return;
    const result = deleteBudget(id);
    if (!result.ok) {
      sendServiceError(reply, result);
      return;
    }
    return { deleted: true };
  });
}
