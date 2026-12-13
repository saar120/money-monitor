import { and, eq, gte, inArray, isNull, lte } from 'drizzle-orm';
import { config } from '../../config.js';
import { db } from '../../db/connection.js';
import { getDbContextToken } from '../../db/context-token.js';
import { categories, transactions } from '../../db/schema.js';
import { applyOwnership } from '../../services/ownership.js';
import type { Transaction } from '../../shared/types.js';
import { categorizeWithLlm } from './llm.js';
import { categorizeWithTypeSafe } from './typesafe.js';
import type { CategorizationCategory, CategorizationPrediction } from './types.js';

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
  const validIds = new Set(sourceTransactions.map((transaction) => transaction.id));
  const validCategories = new Set(categoryRows.map((category) => category.name));
  for (const prediction of predictions) {
    if (!validIds.has(prediction.id))
      throw new Error(`Categorizer returned an invalid transaction ID: ${prediction.id}`);
    if (!validCategories.has(prediction.category))
      throw new Error(`Categorizer returned an invalid category: ${prediction.category}`);
    if (
      prediction.confidence !== undefined &&
      (prediction.confidence < 0 || prediction.confidence > 1)
    ) {
      throw new Error(`Categorizer returned invalid confidence for transaction ${prediction.id}`);
    }
  }
}

async function categorizeBatch(
  sourceTransactions: Transaction[],
  database: typeof db = db,
): Promise<{ categorized: number }> {
  if (sourceTransactions.length === 0) return { categorized: 0 };
  const categoryRows = getCategories(database);
  if (categoryRows.length === 0) return { categorized: 0 };

  const adapter =
    config.CATEGORIZATION_PROVIDER === 'typesafe' ? categorizeWithTypeSafe : categorizeWithLlm;
  const ignoredCategories = new Set(
    categoryRows.filter((category) => category.ignoredFromStats).map((category) => category.name),
  );

  const validatedChunks: Array<{
    chunk: Transaction[];
    predictions: CategorizationPrediction[];
  }> = [];
  for (let offset = 0; offset < sourceTransactions.length; offset += CATEGORIZE_CHUNK_SIZE) {
    const chunk = sourceTransactions.slice(offset, offset + CATEGORIZE_CHUNK_SIZE);
    const predictions = await adapter({ transactions: chunk, categories: categoryRows });
    validatePredictions(predictions, chunk, categoryRows);
    // A database switch retires the prediction's input identity.
    if (database !== db) return { categorized: 0 };
    validatedChunks.push({ chunk, predictions });
  }

  let categorized = 0;
  database.transaction((tx) => {
    for (const { chunk, predictions } of validatedChunks) {
      for (const { id, category, confidence, reviewReason } of predictions) {
        const source = chunk.find((row) => row.id === id)!;
        const needsReview = confidence !== undefined && confidence < 0.8;
        const applied = tx
          .update(transactions)
          .set({
            category,
            confidence: confidence ?? null,
            needsReview,
            reviewReason: needsReview ? (reviewReason ?? 'Low confidence categorization') : null,
            ...(source.inclusionSource === 'category'
              ? { ignored: ignoredCategories.has(category) }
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
    }
  });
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
  const { categorized } = await categorizeBatch(sourceTransactions, sourceDb);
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
  const uncategorized =
    ids && ids.length > 0
      ? db
          .select()
          .from(transactions)
          .where(and(isNull(transactions.category), inArray(transactions.id, ids)))
          .all()
      : db.select().from(transactions).where(isNull(transactions.category)).limit(batchSize).all();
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
  return categorizeBatch(sourceTransactions);
}

export type {
  CategorizationAdapter,
  CategorizationCategory,
  CategorizationInput,
  CategorizationPrediction,
} from './types.js';
