import type { FastifyInstance } from 'fastify';
import {
  listCategories,
  createCategory,
  updateCategory,
  deleteCategory,
} from '../services/categories.js';
import {
  createCategorySchema,
  updateCategorySchema,
  type CategoriesResponse,
  type CategoryResponse,
} from '../shared/api/categories.js';
import type { DeletedResponse, ErrorBody } from '../shared/api/common.js';
import { parseIntParam, validateBody, sendServiceError } from './helpers.js';
import { applyOwnership } from '../services/ownership.js';

export async function categoriesRoutes(app: FastifyInstance) {
  app.get<{ Reply: CategoriesResponse }>('/api/categories', async () => {
    return { categories: listCategories() };
  });

  app.post<{ Reply: { 201: CategoryResponse; '4xx': ErrorBody } }>(
    '/api/categories',
    async (request, reply) => {
      const data = validateBody(createCategorySchema, request.body, reply);
      if (!data) return;
      const result = createCategory(data);
      if (!result.ok) {
        sendServiceError(reply, result);
        return;
      }
      return reply.status(201).send({ category: result.category });
    },
  );

  app.patch<{
    Params: { id: string };
    Reply: { 200: CategoryResponse; '4xx': ErrorBody };
  }>('/api/categories/:id', async (request, reply) => {
    const id = parseIntParam(request.params.id, 'category id', reply);
    if (id === null) return;
    const data = validateBody(updateCategorySchema, request.body, reply);
    if (!data) return;
    const result = updateCategory(id, data);
    if (!result.ok) {
      sendServiceError(reply, result);
      return;
    }
    if (result.ownerChanged) {
      applyOwnership({ categoryName: result.category.name });
    }
    return { category: result.category };
  });

  app.delete<{
    Params: { id: string };
    Reply: { 200: DeletedResponse; '4xx': ErrorBody };
  }>('/api/categories/:id', async (request, reply) => {
    const id = parseIntParam(request.params.id, 'category id', reply);
    if (id === null) return;
    const result = deleteCategory(id);
    if (!result.ok) {
      sendServiceError(reply, result);
      return;
    }
    return { deleted: true };
  });
}
