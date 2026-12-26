import { FinancialCommandError } from '../services/financial-command.js';
import type { FastifyInstance } from 'fastify';
import { parseIntParam, validateBody, validateQuery, sendServiceError } from './helpers.js';
import {
  assetsQuerySchema,
  createAssetSchema,
  createHoldingSchema,
  createMovementSchema,
  holdingPricesCommandSchema,
  movementQuerySchema,
  recordRentSchema,
  snapshotsQuerySchema,
  updateAssetSchema,
  updateAssetValueSchema,
  updateHoldingSchema,
  type Asset,
  type AssetSnapshotsResponse,
  type Holding,
  type HoldingPricesCommandResponse,
  type MovementRow,
  type MovementsResponse,
} from '../shared/api/assets.js';
import type { ErrorBody, SuccessResponse } from '../shared/api/common.js';
import * as assetService from '../services/assets.js';

export async function assetsRoutes(app: FastifyInstance) {
  // GET /api/assets
  app.get<{
    Querystring: Record<string, string>;
    Reply: { 200: Asset[]; '4xx': ErrorBody };
  }>('/api/assets', async (request, reply) => {
    const query = validateQuery(assetsQuerySchema, request.query, reply);
    if (!query) return;

    return assetService.listAssets({ includeInactive: query.includeInactive });
  });

  // GET /api/assets/:id
  app.get<{
    Params: { id: string };
    Reply: { 200: Asset; '4xx': ErrorBody };
  }>('/api/assets/:id', async (request, reply) => {
    const id = parseIntParam(request.params.id, 'asset ID', reply);
    if (id === null) return;

    const result = await assetService.getAsset(id);
    if (!result) return reply.status(404).send({ error: 'Asset not found' });
    return result;
  });

  // POST /api/assets
  app.post<{ Reply: { 201: Asset; '4xx': ErrorBody } }>('/api/assets', async (request, reply) => {
    const data = validateBody(createAssetSchema, request.body, reply);
    if (!data) return;

    const result = await assetService.createAsset(data);
    if (!result.ok) {
      sendServiceError(reply, result);
      return;
    }
    return reply.status(201).send(result.asset);
  });

  // PUT /api/assets/:id
  app.put<{
    Params: { id: string };
    Reply: { 200: Asset; '4xx': ErrorBody };
  }>('/api/assets/:id', async (request, reply) => {
    const id = parseIntParam(request.params.id, 'asset ID', reply);
    if (id === null) return;

    const data = validateBody(updateAssetSchema, request.body, reply);
    if (!data) return;

    const result = await assetService.updateAsset(id, data);
    if (!result.ok) {
      sendServiceError(reply, result);
      return;
    }
    return result.asset;
  });

  // PUT /api/assets/:id/value
  app.put<{
    Params: { id: string };
    Reply: { 200: Asset; '4xx': ErrorBody };
  }>('/api/assets/:id/value', async (request, reply) => {
    const assetId = parseIntParam(request.params.id, 'asset ID', reply);
    if (assetId === null) return;

    const data = validateBody(updateAssetValueSchema, request.body, reply);
    if (!data) return;

    const result = await assetService.updateAssetValue(assetId, data);
    if (!result.ok) {
      sendServiceError(reply, result);
      return;
    }
    return result.asset;
  });

  // POST /api/assets/:id/rent
  app.post<{
    Params: { id: string };
    Reply: { 200: SuccessResponse; '4xx': ErrorBody };
  }>('/api/assets/:id/rent', async (request, reply) => {
    const assetId = parseIntParam(request.params.id, 'asset ID', reply);
    if (assetId === null) return;

    const data = validateBody(recordRentSchema, request.body, reply);
    if (!data) return;

    const result = await assetService.recordRent(assetId, data);
    if (!result.ok) {
      sendServiceError(reply, result);
      return;
    }
    return { success: true };
  });

  // DELETE /api/assets/:id (soft delete)
  app.delete<{
    Params: { id: string };
    Reply: { 204: void; '4xx': ErrorBody };
  }>('/api/assets/:id', async (request, reply) => {
    const id = parseIntParam(request.params.id, 'asset ID', reply);
    if (id === null) return;

    const result = await assetService.deactivateAsset(id);
    if (!result.ok) {
      sendServiceError(reply, result);
      return;
    }
    return reply.status(204).send();
  });

  app.post<{
    Params: { id: string };
    Reply: { 200: HoldingPricesCommandResponse; '4xx': ErrorBody };
  }>('/api/assets/:id/holding-commands', async (request, reply) => {
    const id = parseIntParam(request.params.id, 'asset ID', reply);
    if (id === null) return;
    const command = validateBody(holdingPricesCommandSchema, request.body, reply);
    if (!command) return;
    try {
      return await assetService.commandHoldingPrices(id, command);
    } catch (cause) {
      if (cause instanceof FinancialCommandError)
        return reply.status(cause.status).send({ code: cause.code, error: cause.code });
      throw cause;
    }
  });

  // POST /api/assets/:id/holdings
  app.post<{
    Params: { id: string };
    Reply: { 201: Holding; '4xx': ErrorBody };
  }>('/api/assets/:id/holdings', async (request, reply) => {
    const assetId = parseIntParam(request.params.id, 'asset ID', reply);
    if (assetId === null) return;

    const data = validateBody(createHoldingSchema, request.body, reply);
    if (!data) return;

    const result = await assetService.createHolding(assetId, data);
    if (!result.ok) {
      sendServiceError(reply, result);
      return;
    }
    return reply.status(201).send(result.holding);
  });

  // PUT /api/holdings/:id
  app.put<{
    Params: { id: string };
    Reply: { 200: Holding; '4xx': ErrorBody };
  }>('/api/holdings/:id', async (request, reply) => {
    const id = parseIntParam(request.params.id, 'holding ID', reply);
    if (id === null) return;

    const data = validateBody(updateHoldingSchema, request.body, reply);
    if (!data) return;

    const result = await assetService.updateHolding(id, data);
    if (!result.ok) {
      sendServiceError(reply, result);
      return;
    }
    return result.holding;
  });

  // DELETE /api/holdings/:id
  app.delete<{
    Params: { id: string };
    Reply: { 204: void; '4xx': ErrorBody };
  }>('/api/holdings/:id', async (request, reply) => {
    const id = parseIntParam(request.params.id, 'holding ID', reply);
    if (id === null) return;

    const result = await assetService.deleteHolding(id);
    if (!result.ok) {
      sendServiceError(reply, result);
      return;
    }
    return reply.status(204).send();
  });

  // GET /api/assets/:id/snapshots
  app.get<{
    Params: { id: string };
    Querystring: Record<string, string>;
    Reply: { 200: AssetSnapshotsResponse; '4xx': ErrorBody };
  }>('/api/assets/:id/snapshots', async (request, reply) => {
    const id = parseIntParam(request.params.id, 'asset ID', reply);
    if (id === null) return;

    if (!assetService.assetExists(id)) return reply.status(404).send({ error: 'Asset not found' });

    const query = validateQuery(snapshotsQuerySchema, request.query, reply);
    if (!query) return;

    const rows = await assetService.getSnapshots(id, query.startDate, query.endDate);
    return { snapshots: rows };
  });

  // ─── Movements ───

  // GET /api/assets/:id/movements
  app.get<{
    Params: { id: string };
    Querystring: Record<string, string>;
    Reply: { 200: MovementsResponse; '4xx': ErrorBody };
  }>('/api/assets/:id/movements', async (request, reply) => {
    const assetId = parseIntParam(request.params.id, 'asset ID', reply);
    if (assetId === null) return;

    if (!assetService.assetExists(assetId))
      return reply.status(404).send({ error: 'Asset not found' });

    const query = validateQuery(movementQuerySchema, request.query, reply);
    if (!query) return;

    return assetService.listMovements(assetId, query);
  });

  // POST /api/assets/:id/movements
  app.post<{
    Params: { id: string };
    Reply: { 201: MovementRow; '4xx': ErrorBody };
  }>('/api/assets/:id/movements', async (request, reply) => {
    const assetId = parseIntParam(request.params.id, 'asset ID', reply);
    if (assetId === null) return;

    const data = validateBody(createMovementSchema, request.body, reply);
    if (!data) return;

    const result = await assetService.createMovement(assetId, data);
    if (!result.ok) {
      sendServiceError(reply, result);
      return;
    }
    return reply.status(201).send(result.movement);
  });

  // DELETE /api/movements/:id
  app.delete<{
    Params: { id: string };
    Reply: { 204: void; '4xx': ErrorBody };
  }>('/api/movements/:id', async (request, reply) => {
    const id = parseIntParam(request.params.id, 'movement ID', reply);
    if (id === null) return;

    const result = await assetService.deleteMovement(id);
    if (!result.ok) {
      sendServiceError(reply, result);
      return;
    }
    return reply.status(204).send();
  });
}
