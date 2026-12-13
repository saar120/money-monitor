import { FinancialCommandError } from '../services/financial-command.js';
import type { FastifyInstance } from 'fastify';
import { mobileFinancialDateFor } from './bootstrap-contract.js';
import {
  MOBILE_API_VERSION,
  MOBILE_PROTOCOL_VERSION,
  MOBILE_RESPONSE_SOURCE,
  MobileApiError,
} from './contract.js';
import type { PublicMobileDevice } from './device-registry.js';
import {
  createMobileAuthenticationHook,
  type MobileCredentialAuthenticator,
} from './mobile-auth.js';
import { isMobilePublicId } from './mobile-public-id.js';
import { MobileTransactionCursorError } from './transaction-cursor.js';
import {
  mobileTransactionCategorizeRequestSchema,
  mobileTransactionQuerySchema,
  mobileTransactionUpdateSchema,
  validateMobileTransactionCategorizeEnvelope,
  validateMobileTransactionDetailEnvelope,
  validateMobileTransactionListEnvelope,
  type MobileTransactionQuery,
} from './transaction-contract.js';

export const MOBILE_TRANSACTIONS_ROUTE = '/api/mobile/v1/transactions' as const;

export interface MobileTransactionReadContext {
  clientId?: string;
  generatedAt: string;
  financialDate: string;
}

export interface MobileTransactionRouteDependencies {
  authenticator: MobileCredentialAuthenticator;
  server: {
    id: string;
    protocolVersion: typeof MOBILE_PROTOCOL_VERSION;
  };
  list: (
    query: Readonly<MobileTransactionQuery>,
    context: Readonly<MobileTransactionReadContext>,
    device: PublicMobileDevice,
  ) => unknown | Promise<unknown>;
  detail: (
    publicId: string,
    context: Readonly<MobileTransactionReadContext>,
    device: PublicMobileDevice,
  ) => unknown | null | Promise<unknown | null>;
  update?: (
    publicId: string,
    update: import('./transaction-contract.js').MobileTransactionUpdate,
    context: Readonly<MobileTransactionReadContext>,
    device: PublicMobileDevice,
  ) => unknown | null | Promise<unknown | null>;
  categorize?: (
    publicIds: string[],
    context: Readonly<MobileTransactionReadContext>,
    device: PublicMobileDevice,
  ) => unknown | Promise<unknown>;
  reviewOptions?: (
    device: PublicMobileDevice,
  ) =>
    | { categories: string[]; owners: string[] }
    | Promise<{ categories: string[]; owners: string[] }>;
}

function successEnvelope(
  data: unknown,
  dependencies: MobileTransactionRouteDependencies,
  now: Date,
) {
  return {
    data,
    meta: {
      apiVersion: MOBILE_API_VERSION,
      generatedAt: now.toISOString(),
      source: MOBILE_RESPONSE_SOURCE,
      server: dependencies.server,
    },
  };
}

function readContext(now: Date): MobileTransactionReadContext {
  return {
    generatedAt: now.toISOString(),
    financialDate: mobileFinancialDateFor(now),
  };
}

export function registerMobileTransactionRoutes(
  app: FastifyInstance,
  dependencies: MobileTransactionRouteDependencies,
  clock: () => Date,
): void {
  const authorize = createMobileAuthenticationHook(dependencies.authenticator, 'mobile.read');

  app.get('/api/mobile/v1/capabilities', { onRequest: authorize }, async () => ({
    commands: ['transaction.v1', 'recurring-decision.v1'],
  }));

  app.get(MOBILE_TRANSACTIONS_ROUTE, { onRequest: authorize }, async (request) => {
    const device = request.mobileDevice;
    if (!device) throw new MobileApiError('internal_server_error');

    const parsedQuery = mobileTransactionQuerySchema.safeParse(request.query);
    if (!parsedQuery.success) throw new MobileApiError('validation_error');

    const now = clock();
    let data: unknown;
    try {
      data = await dependencies.list(parsedQuery.data, readContext(now), device);
    } catch (error) {
      if (error instanceof MobileTransactionCursorError) {
        throw new MobileApiError('validation_error');
      }
      throw error;
    }
    const candidate = successEnvelope(data, dependencies, now);
    const validated = validateMobileTransactionListEnvelope(candidate);
    if (!validated.success) throw new MobileApiError('internal_server_error');
    return validated.data;
  });

  const reviewOptions = dependencies.reviewOptions;
  if (reviewOptions)
    app.get(
      `${MOBILE_TRANSACTIONS_ROUTE}/review-options`,
      { onRequest: authorize },
      async (request) => {
        const device = request.mobileDevice;
        if (!device) throw new MobileApiError('internal_server_error');
        const data = await reviewOptions(device);
        if (
          !Array.isArray(data.categories) ||
          !Array.isArray(data.owners) ||
          [...data.categories, ...data.owners].some(
            (value) => typeof value !== 'string' || !value || value.length > 80,
          )
        ) {
          throw new MobileApiError('internal_server_error');
        }
        return successEnvelope(data, dependencies, clock());
      },
    );

  const categorize = dependencies.categorize;
  if (categorize)
    app.post<{ Body: unknown }>(
      `${MOBILE_TRANSACTIONS_ROUTE}/categorize`,
      { onRequest: authorize, bodyLimit: 8192 },
      async (request) => {
        const device = request.mobileDevice;
        if (!device) throw new MobileApiError('internal_server_error');
        const parsed = mobileTransactionCategorizeRequestSchema.safeParse(request.body);
        if (!parsed.success) throw new MobileApiError('validation_error');
        const now = clock();
        const data = await categorize(
          parsed.data.transactionIds,
          { ...readContext(now), clientId: device.id },
          device,
        );
        const validated = validateMobileTransactionCategorizeEnvelope(
          successEnvelope(data, dependencies, now),
        );
        if (!validated.success) throw new MobileApiError('internal_server_error');
        return validated.data;
      },
    );

  const update = dependencies.update;
  if (update)
    app.patch<{ Params: { id: string }; Body: unknown }>(
      `${MOBILE_TRANSACTIONS_ROUTE}/:id`,
      { onRequest: authorize, bodyLimit: 4096 },
      async (request) => {
        const device = request.mobileDevice;
        if (!device) throw new MobileApiError('internal_server_error');
        if (!isMobilePublicId(request.params.id, 'transaction'))
          throw new MobileApiError('validation_error');
        const parsed = mobileTransactionUpdateSchema.safeParse(request.body);
        if (!parsed.success) throw new MobileApiError('validation_error');
        const now = clock();
        if (!parsed.data.commandId || parsed.data.expectedVersion === undefined)
          throw new MobileApiError('upgrade_required');
        let transaction: unknown;
        try {
          transaction = await update(
            request.params.id,
            parsed.data,
            { ...readContext(now), clientId: device.id },
            device,
          );
        } catch (error) {
          if (error instanceof FinancialCommandError)
            throw new MobileApiError(
              error.code === 'update_required'
                ? 'upgrade_required'
                : error.code === 'not_found'
                  ? 'transaction_not_found'
                  : error.code,
            );
          throw error;
        }
        if (transaction === null) throw new MobileApiError('transaction_not_found');
        const validated = validateMobileTransactionDetailEnvelope(
          successEnvelope({ transaction }, dependencies, now),
        );
        if (!validated.success) throw new MobileApiError('internal_server_error');
        return validated.data;
      },
    );

  app.get<{ Params: { id: string } }>(
    `${MOBILE_TRANSACTIONS_ROUTE}/:id`,
    { onRequest: authorize },
    async (request) => {
      const device = request.mobileDevice;
      if (!device) throw new MobileApiError('internal_server_error');
      if (!isMobilePublicId(request.params.id, 'transaction')) {
        throw new MobileApiError('validation_error');
      }

      const now = clock();
      const transaction = await dependencies.detail(request.params.id, readContext(now), device);
      if (transaction === null) throw new MobileApiError('transaction_not_found');

      const candidate = successEnvelope({ transaction }, dependencies, now);
      const validated = validateMobileTransactionDetailEnvelope(candidate);
      if (!validated.success) throw new MobileApiError('internal_server_error');
      return validated.data;
    },
  );
}
