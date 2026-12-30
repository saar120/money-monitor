import { and, eq } from 'drizzle-orm';
import type { z } from 'zod';
import type { db } from '../db/connection.js';
import { categories, members, transactions } from '../db/schema.js';
import { automaticOwnershipValues } from './ownership-resolution.js';
import { transactionCommandSchema } from '../shared/api/transactions.js';
import { LOW_CONFIDENCE_REASON } from '../shared/transaction-review.js';
import { acceptFinancialCommand, FinancialCommandError } from './financial-command.js';

export function commandTransaction(
  id: number,
  input: unknown,
  clientId: string,
  database: typeof db,
) {
  const command = transactionCommandSchema.parse(input);
  return acceptFinancialCommand(
    database,
    clientId,
    command.commandId,
    { kind: 'transaction', id, ...command },
    () =>
      applyTransactionCommand(
        id,
        command,
        database,
        clientId === 'financial-tools' ? 'provider' : 'manual',
      ),
  );
}

/** Version-checked effect; callers commit it and their accepted projection with a receipt. */
export function applyTransactionCommand(
  id: number,
  command: z.infer<typeof transactionCommandSchema>,
  database: typeof db,
  source: 'manual' | 'provider' = 'manual',
) {
  const current = database.select().from(transactions).where(eq(transactions.id, id)).get();
  if (!current) throw new FinancialCommandError('not_found', 404);
  if (current.resourceVersion !== command.expectedVersion)
    throw new FinancialCommandError('mutation_conflict', 409, current);
  const patch = command.patch;
  const values: Partial<typeof transactions.$inferInsert> = {};
  if (patch.category !== undefined || patch.reviewed) {
    const category = patch.category === undefined ? current.category : patch.category;
    if (patch.reviewed && category === null)
      throw new FinancialCommandError('validation_error', 400);
    values.categorySource = category === null ? 'legacy' : source;
    if (source === 'provider') values.categorySuggestions = null;
  }
  if (patch.category !== undefined) {
    const category =
      patch.category === null
        ? null
        : database.select().from(categories).where(eq(categories.name, patch.category)).get();
    if (patch.category !== null && !category)
      throw new FinancialCommandError('validation_error', 400);
    values.category = patch.category;
    values.needsReview = patch.confidence !== undefined && patch.confidence < 0.8;
    values.reviewReason = values.needsReview ? (patch.reviewReason ?? LOW_CONFIDENCE_REASON) : null;
    values.confidence = patch.confidence ?? null;
    if (current.inclusionSource === 'category')
      values.ignored = category?.ignoredFromStats ?? false;
    Object.assign(
      values,
      automaticOwnershipValues({ ...current, category: patch.category }, database),
    );
  }
  if (patch.owner) {
    const { type, memberId } = patch.owner;
    const keepingMember =
      memberId != null &&
      current.expenseOwnerType === 'member' &&
      current.expenseOwnerMemberId === memberId;
    if (
      type === 'member' &&
      !keepingMember &&
      (!memberId ||
        !database
          .select()
          .from(members)
          .where(and(eq(members.id, memberId), eq(members.isActive, true)))
          .get())
    ) {
      throw new FinancialCommandError('validation_error', 400);
    }
    if (type !== 'member' && memberId != null)
      throw new FinancialCommandError('validation_error', 400);
    Object.assign(values, {
      expenseOwnerType: type,
      expenseOwnerMemberId: type === 'member' ? memberId : null,
      ownerSource: 'manual',
      ownerConfidence: 1,
      ownerReviewReason: null,
    });
  }
  if (patch.ignored !== undefined)
    Object.assign(values, { ignored: patch.ignored, inclusionSource: 'manual' });
  if (patch.effectiveDate !== undefined) values.effectiveDate = patch.effectiveDate;
  if (patch.note !== undefined) values.note = patch.note;
  if (patch.reviewed) Object.assign(values, { needsReview: false, reviewReason: null });
  database.update(transactions).set(values).where(eq(transactions.id, id)).run();
  const transaction = database.select().from(transactions).where(eq(transactions.id, id)).get()!;
  return { commandId: command.commandId, transaction };
}
