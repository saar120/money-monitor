import { and, eq, gte, inArray, isNotNull, isNull, lte, ne, or } from 'drizzle-orm';
import { config } from '../../config.js';
import { db } from '../../db/connection.js';
import { getDbContextToken } from '../../db/context-token.js';
import { accounts, categories, transactions } from '../../db/schema.js';
import { applyOwnership } from '../../services/ownership.js';
import { LOW_CONFIDENCE_REASON, NO_CATEGORY_REASON } from '../../shared/transaction-review.js';
import type { Transaction } from '../../shared/types.js';
import { categorizeWithLlm } from './llm.js';
import { categorizeWithTypeSafe } from './typesafe.js';
import { buildRouter, type Decision } from './decisions.js';
import {
  MissingCategorizationCredentials,
  type CategorizationCategory,
  type CategorizationPrediction,
} from './types.js';

const CATEGORIZE_CHUNK_SIZE = 50;

export class CategorizationContextChangedError extends Error {
  readonly code = 'context_changed' as const;
  constructor() {
    super('Data context changed while categorizing transactions');
    this.name = 'CategorizationContextChangedError';
  }
}

function getCategories(database: typeof db): CategorizationCategory[] {
  return database
    .select({
      name: categories.name,
      label: categories.label,
      rules: categories.rules,
      ignoredFromStats: categories.ignoredFromStats,
    })
    .from(categories)
    .all();
}

function validatePredictions(
  predictions: CategorizationPrediction[],
  sourceTransactions: Transaction[],
  categoryRows: CategorizationCategory[],
) {
  if (sourceTransactions.length > 1 && !predictions.length)
    throw new Error('Categorizer returned no predictions for the batch');
  const validIds = new Set(sourceTransactions.map((transaction) => transaction.id));
  const validCategories = new Set(categoryRows.map((category) => category.name));
  for (const prediction of predictions) {
    if (!validIds.delete(prediction.id))
      throw new Error(`Categorizer returned an invalid transaction ID: ${prediction.id}`);
    if (!validCategories.has(prediction.category))
      throw new Error(`Categorizer returned an invalid category: ${prediction.category}`);
    if (
      prediction.confidence !== undefined &&
      (!Number.isFinite(prediction.confidence) ||
        prediction.confidence < 0 ||
        prediction.confidence > 1)
    ) {
      throw new Error(`Categorizer returned invalid confidence for transaction ${prediction.id}`);
    }
  }
  return validIds;
}

async function categorizeBatch(
  sourceTransactions: Transaction[],
  database: typeof db = db,
  explicit = false,
): Promise<{ categorized: number }> {
  if (sourceTransactions.length === 0) return { categorized: 0 };
  const categoryRows = getCategories(database);
  if (categoryRows.length === 0) return { categorized: 0 };

  const targets = new Map(sourceTransactions.map((row) => [row.id, row]));
  const included = new Set(categoryRows.filter((c) => !c.ignoredFromStats).map((c) => c.name));
  function localRouter() {
    const valid = new Set(categoryRows.map((row) => row.name));
    const history = database
      .select({
        id: transactions.id,
        accountId: transactions.accountId,
        date: transactions.date,
        description: transactions.description,
        memo: transactions.memo,
        meta: transactions.meta,
        originalAmount: transactions.originalAmount,
        originalCurrency: transactions.originalCurrency,
        type: transactions.type,
        chargedAmount: transactions.chargedAmount,
        chargedCurrency: transactions.chargedCurrency,
        category: transactions.category,
        categorySource: transactions.categorySource,
        needsReview: transactions.needsReview,
      })
      .from(transactions)
      .where(
        and(
          isNotNull(transactions.category),
          eq(transactions.needsReview, false),
          ne(transactions.categorySource, 'local'),
        ),
      )
      .all()
      .filter((row) => !targets.has(row.id) && row.category && valid.has(row.category));
    const cards = new Set(
      database
        .select({ id: accounts.id })
        .from(accounts)
        .where(eq(accounts.accountType, 'credit_card'))
        .all()
        .map((r) => r.id),
    );
    return buildRouter(history, included, cards);
  }
  const suggestions = new Map<number, string[]>();
  function matchLocal(rows: Transaction[]) {
    const route = localRouter();
    const local: Decision[] = [];
    const unmatched: Transaction[] = [];
    for (const row of rows) {
      const { decision, suggestions: choices } = route(row);
      if (choices?.length) suggestions.set(row.id, choices);
      if (!decision) unmatched.push(row);
      else if (!decision.reviewReason || !row.category) local.push(decision);
    }
    apply(local, 'local');
    return unmatched;
  }
  const ignoredCategories = new Set(
    categoryRows.filter((category) => category.ignoredFromStats).map((category) => category.name),
  );
  let categorized = 0;
  function apply(predictions: Decision[], categorySource: 'local' | 'provider') {
    if (!predictions.length) return;
    // A database switch or a human edit retires the prediction's input identity.
    if (db !== database) return;

    database.transaction((tx) => {
      for (const { id, category, confidence, reviewReason, suggestions } of predictions) {
        const source = targets.get(id)!;
        const needsReview = confidence === undefined || confidence < 0.8;
        const applied = tx
          .update(transactions)
          .set({
            category,
            categorySource,
            categorySuggestions: categorySource === 'local' ? (suggestions ?? null) : null,
            confidence: confidence ?? null,
            needsReview,
            reviewReason: needsReview ? (reviewReason ?? LOW_CONFIDENCE_REASON) : null,
            ...(source.inclusionSource === 'category'
              ? { ignored: category !== null && ignoredCategories.has(category) }
              : {}),
          })
          .where(
            and(eq(transactions.id, id), eq(transactions.resourceVersion, source.resourceVersion)),
          )
          .run();
        if (applied.changes) {
          applyOwnership({ ids: [id] });
          categorized += 1;
        }
      }
    });
  }

  function queueForReview(rows: Transaction[]) {
    apply(
      rows
        .filter((row) => !row.category)
        .map((row) => ({
          id: row.id,
          category: included.has('other') ? 'other' : null,
          reviewReason: NO_CATEGORY_REASON,
          suggestions: suggestions.get(row.id),
        })),
      'local',
    );
  }
  if (config.CATEGORIZATION_PROVIDER === 'local') {
    queueForReview(matchLocal(sourceTransactions));
    return { categorized };
  }
  const unresolved = explicit ? sourceTransactions : matchLocal(sourceTransactions);
  const adapter =
    config.CATEGORIZATION_PROVIDER === 'typesafe' ? categorizeWithTypeSafe : categorizeWithLlm;
  const pending: Decision[] = [];
  const omitted: Transaction[] = [];
  for (let i = 0; i < unresolved.length; i += CATEGORIZE_CHUNK_SIZE) {
    if (db !== database) break;
    const chunk = unresolved.slice(i, i + CATEGORIZE_CHUNK_SIZE);
    let predictions: CategorizationPrediction[];
    try {
      predictions = await adapter({ transactions: chunk, categories: categoryRows });
    } catch (error) {
      if (!(error instanceof MissingCategorizationCredentials)) throw error;
      if (db !== database) break;
      const remaining = unresolved.slice(i);
      omitted.push(...(explicit ? matchLocal(remaining) : remaining));
      break;
    }
    const missing = validatePredictions(predictions, chunk, categoryRows);
    const unanswered = chunk.filter((r) => missing.has(r.id));
    // Explicit bulk requests validate all chunks before committing. Imports can resume mid-batch.
    if (explicit) {
      omitted.push(...unanswered);
      pending.push(...predictions);
    } else {
      apply(predictions, 'provider');
      queueForReview(unanswered);
    }
  }
  apply(pending, 'provider');
  queueForReview(omitted);
  return { categorized };
}

export async function categorizeTransactionsByIds(
  ids: number[],
  expectedContextToken?: string,
): Promise<{ categorized: number; transactions: Transaction[]; contextToken: string }> {
  const sourceDb = db;
  const contextToken = getDbContextToken(sourceDb);
  if (expectedContextToken !== undefined && expectedContextToken !== contextToken) {
    throw new CategorizationContextChangedError();
  }
  const uniqueIds = [...new Set(ids)];
  if (uniqueIds.length === 0) return { categorized: 0, transactions: [], contextToken };
  const sourceTransactions = sourceDb
    .select()
    .from(transactions)
    .where(inArray(transactions.id, uniqueIds))
    .all();
  const { categorized } = await categorizeBatch(sourceTransactions, sourceDb, true);
  if (sourceDb !== db) throw new CategorizationContextChangedError();
  const updated = sourceDb
    .select()
    .from(transactions)
    .where(inArray(transactions.id, uniqueIds))
    .all();
  return { categorized, transactions: updated, contextToken };
}

export async function batchCategorize(
  batchSize: number = 50,
  ids?: number[],
): Promise<{ categorized: number }> {
  const pending = and(
    isNull(transactions.category),
    or(ne(transactions.categorySource, 'local'), eq(transactions.needsReview, false)),
  );
  const uncategorized =
    ids && ids.length > 0
      ? db
          .select()
          .from(transactions)
          .where(and(pending, inArray(transactions.id, ids)))
          .all()
      : db.select().from(transactions).where(pending).limit(batchSize).all();
  return categorizeBatch(uncategorized);
}

export async function recategorize(
  startDate?: string,
  endDate?: string,
): Promise<{ categorized: number }> {
  const conditions = [];
  if (startDate) conditions.push(gte(transactions.date, startDate));
  if (endDate) conditions.push(lte(transactions.date, endDate));
  const sourceTransactions =
    conditions.length > 0
      ? db
          .select()
          .from(transactions)
          .where(and(...conditions))
          .all()
      : db.select().from(transactions).all();
  return categorizeBatch(
    sourceTransactions.filter((row) => row.categorySource !== 'manual'),
    db,
    true,
  );
}

export type {
  CategorizationAdapter,
  CategorizationCategory,
  CategorizationInput,
  CategorizationPrediction,
} from './types.js';
