import type { FastifyInstance } from 'fastify';
import { eq } from 'drizzle-orm';
import { db } from '../db/connection.js';
import {
  accountBalanceHistory,
  accounts,
  members,
  scrapeLogs,
  transactions,
} from '../db/schema.js';
import { setCredentials, deleteCredentials } from '../scraper/credential-store.js';
import { randomUUID } from 'node:crypto';
import {
  accountBalanceHistoryQuerySchema,
  createAccountSchema,
  updateAccountSchema,
  type Account,
  type AccountBalanceHistoryResponse,
  type AccountNextCharge,
  type AccountResponse,
  type AccountsResponse,
  type DeleteAccountResponse,
} from '../shared/api/accounts.js';
import type { ErrorBody } from '../shared/api/common.js';
import { parseIntParam, sendServiceError, validateBody, validateQuery } from './helpers.js';
import { getAccountType } from '../shared/types.js';
import type { Account as AccountRow, CompanyId } from '../shared/types.js';
import { MANUAL_LOGIN_COMPANIES } from '../scraper/scraper.service.js';
import { getDefaultMemberId } from '../services/members.js';
import { applyOwnership } from '../services/ownership.js';
import { getAccountBalanceHistory, getNextChargesByAccount } from '../services/accounts.js';

function toAccountResponse(
  { credentialsRef: _, ...safe }: AccountRow,
  nextCharge: AccountNextCharge | null,
): Account {
  return { ...safe, nextCharge };
}

export async function accountsRoutes(app: FastifyInstance) {
  app.get<{ Reply: AccountsResponse }>('/api/accounts', async (_request, reply) => {
    const rows = db.select().from(accounts).all();
    const nextCharges = getNextChargesByAccount();
    return reply.send({
      accounts: rows.map((row) =>
        toAccountResponse(
          row,
          row.accountType === 'credit_card' ? (nextCharges.get(row.id) ?? null) : null,
        ),
      ),
    });
  });

  app.get<{
    Params: { id: string };
    Querystring: Record<string, string>;
    Reply: { 200: AccountBalanceHistoryResponse; '4xx': ErrorBody };
  }>('/api/accounts/:id/balance-history', async (request, reply) => {
    const id = parseIntParam(request.params.id, 'account ID', reply);
    if (id === null) return;
    const query = validateQuery(accountBalanceHistoryQuerySchema, request.query, reply);
    if (!query) return;

    const result = getAccountBalanceHistory(id, query);
    if (!result.ok) {
      sendServiceError(reply, result);
      return;
    }
    return result.data;
  });

  app.post<{ Reply: { 201: AccountResponse; '4xx': ErrorBody } }>(
    '/api/accounts',
    async (request, reply) => {
      const data = validateBody(createAccountSchema, request.body, reply);
      if (!data) return;
      const { companyId, displayName, memberId, credentials } = data;
      const resolvedMemberId = memberId ?? getDefaultMemberId();
      if (resolvedMemberId == null) {
        return reply
          .status(400)
          .send({ error: 'At least one member is required before adding an account' });
      }
      const member = db
        .select({ id: members.id })
        .from(members)
        .where(eq(members.id, resolvedMemberId))
        .get();
      if (!member) return reply.status(404).send({ error: 'Member not found' });

      const credentialsRef = randomUUID();
      setCredentials(credentialsRef, credentials);

      const isManualLoginCompany = MANUAL_LOGIN_COMPANIES.has(companyId);
      const result = db
        .insert(accounts)
        .values({
          companyId,
          displayName,
          memberId: resolvedMemberId,
          credentialsRef,
          accountType: getAccountType(companyId as CompanyId),
          manualLogin: isManualLoginCompany,
          showBrowser: isManualLoginCompany,
        })
        .returning()
        .get();

      return reply.status(201).send({ account: toAccountResponse(result, null) });
    },
  );

  app.put<{
    Params: { id: string };
    Reply: { 200: AccountResponse; '4xx': ErrorBody };
  }>('/api/accounts/:id', async (request, reply) => {
    const id = parseIntParam(request.params.id, 'account ID', reply);
    if (id === null) return;

    const existing = db.select().from(accounts).where(eq(accounts.id, id)).get();
    if (!existing) return reply.status(404).send({ error: 'Account not found' });

    const data = validateBody(updateAccountSchema, request.body, reply);
    if (!data) return;
    const {
      displayName,
      memberId,
      isActive,
      manualLogin,
      showBrowser,
      manualScrapeOnly,
      stalenessDays,
      credentials,
    } = data;

    if (credentials && Object.keys(credentials).length > 0) {
      setCredentials(existing.credentialsRef, credentials);
    }

    if (memberId !== undefined) {
      const member = db
        .select({ id: members.id })
        .from(members)
        .where(eq(members.id, memberId))
        .get();
      if (!member) return reply.status(404).send({ error: 'Member not found' });
    }

    const updateSet: Record<string, unknown> = {};
    if (displayName !== undefined) updateSet.displayName = displayName;
    if (memberId !== undefined) updateSet.memberId = memberId;
    if (isActive !== undefined) updateSet.isActive = isActive;
    if (manualLogin !== undefined) updateSet.manualLogin = manualLogin;
    if (showBrowser !== undefined) updateSet.showBrowser = showBrowser;
    if (manualScrapeOnly !== undefined) updateSet.manualScrapeOnly = manualScrapeOnly;
    if (stalenessDays !== undefined) updateSet.stalenessDays = stalenessDays;

    if (Object.keys(updateSet).length > 0) {
      db.update(accounts).set(updateSet).where(eq(accounts.id, id)).run();
    }
    if (memberId !== undefined) applyOwnership({ accountId: id });

    const updated = db.select().from(accounts).where(eq(accounts.id, id)).get();
    if (!updated) return reply.status(404).send({ error: 'Account not found' });
    const nextCharge =
      updated.accountType === 'credit_card'
        ? (getNextChargesByAccount(undefined, id).get(id) ?? null)
        : null;
    return { account: toAccountResponse(updated, nextCharge) };
  });

  app.delete<{
    Params: { id: string };
    Querystring: { deleteTransactions?: string };
    Reply: { 200: DeleteAccountResponse; '4xx': ErrorBody };
  }>('/api/accounts/:id', async (request, reply) => {
    const id = parseIntParam(request.params.id, 'account ID', reply);
    if (id === null) return;

    const existing = db.select().from(accounts).where(eq(accounts.id, id)).get();
    if (!existing) return reply.status(404).send({ error: 'Account not found' });

    const deleteTransactions = request.query.deleteTransactions === 'true';
    const hasTransactions = db
      .select({ id: transactions.id })
      .from(transactions)
      .where(eq(transactions.accountId, id))
      .limit(1)
      .get();
    if (hasTransactions && !deleteTransactions) {
      return reply.status(409).send({ error: 'Account still has transactions' });
    }

    // All or nothing: a failure must not leave the account without its data.
    db.transaction((tx) => {
      tx.delete(scrapeLogs).where(eq(scrapeLogs.accountId, id)).run();
      tx.delete(accountBalanceHistory).where(eq(accountBalanceHistory.accountId, id)).run();
      tx.delete(transactions).where(eq(transactions.accountId, id)).run();
      tx.delete(accounts).where(eq(accounts.id, id)).run();
    });

    const shared = db
      .select({ id: accounts.id })
      .from(accounts)
      .where(eq(accounts.credentialsRef, existing.credentialsRef))
      .get();
    if (!shared) deleteCredentials(existing.credentialsRef);

    return { deleted: true, id };
  });
}
