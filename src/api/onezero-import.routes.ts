import { FinancialCommandError } from '../services/financial-command.js';
import type { FastifyInstance } from 'fastify';
import { commitOneZeroImport, createOneZeroImportPreview } from '../services/onezero-import.js';
import { ONE_ZERO_IMPORT_MAX_BYTES } from '../services/onezero-parser.js';
import type { ErrorBody } from '../shared/api/common.js';
import {
  oneZeroCommandIdSchema,
  type OneZeroImportCommitResult,
  type OneZeroImportPreview,
} from '../shared/api/onezero-import.js';
import { db } from '../db/connection.js';
import { accounts } from '../db/schema.js';
import { eq } from 'drizzle-orm';
import { parseIntParam } from './helpers.js';

export async function oneZeroImportRoutes(app: FastifyInstance) {
  app.addContentTypeParser(
    'application/octet-stream',
    { parseAs: 'buffer', bodyLimit: ONE_ZERO_IMPORT_MAX_BYTES },
    (_request, body, done) => done(null, body),
  );

  app.post<{
    Params: { id: string };
    Querystring: { fileName?: string; commit?: string };
    Body: Buffer;
    Reply: {
      200: OneZeroImportPreview | OneZeroImportCommitResult;
      '4xx': ErrorBody;
    };
  }>('/api/accounts/:id/onezero/import', async (request, reply) => {
    const accountId = parseIntParam(request.params.id, 'account ID', reply);
    if (accountId === null) return;

    const account = db
      .select({ companyId: accounts.companyId })
      .from(accounts)
      .where(eq(accounts.id, accountId))
      .get();
    if (!account) return reply.status(404).send({ error: 'Account not found' });
    if (account.companyId !== 'oneZero') {
      return reply
        .status(400)
        .send({ error: 'One Zero imports are only available for One Zero accounts' });
    }

    const fileName = request.query.fileName ?? '';
    if (!/\.xlsx?$/i.test(fileName)) {
      return reply.status(400).send({ error: 'Only .xls and .xlsx files are supported' });
    }
    if (!Buffer.isBuffer(request.body)) {
      return reply.status(400).send({ error: 'An Excel file is required' });
    }

    const commandId = request.headers['x-money-monitor-command-id'];
    if (request.query.commit === 'true' && !oneZeroCommandIdSchema.safeParse(commandId).success)
      return reply
        .status(426)
        .send({ code: 'update_required', error: 'Update Money Monitor to import statements.' });
    try {
      return request.query.commit === 'true'
        ? commitOneZeroImport(accountId, request.body, commandId as string)
        : createOneZeroImportPreview(accountId, request.body);
    } catch (error) {
      if (error instanceof FinancialCommandError)
        return reply.status(error.status).send({ code: error.code, error: error.code });
      return reply.status(400).send({
        error: error instanceof Error ? error.message : 'The Excel workbook could not be imported',
      });
    }
  });
}
