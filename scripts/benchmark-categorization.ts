// Offline. Avoid db/connection because it migrates on startup.
import Database from 'better-sqlite3';

import { buildRouter, type Evidence } from '../src/ai/categorization/decisions.js';

const [, , path] = process.argv;
if (!path) throw new Error('Pass a database path');
const db = new Database(path, { readonly: true, fileMustExist: true });
const migrated = db
  .prepare("SELECT 1 FROM pragma_table_info('transactions') WHERE name='category_source'")
  .get();
const labeled = db
  .prepare(
    `SELECT id,date,description,memo,meta,category,account_id AS accountId,type,
original_amount AS originalAmount,original_currency AS originalCurrency,charged_amount AS chargedAmount,
charged_currency AS chargedCurrency,needs_review AS needsReview,${migrated ? 'category_source' : "'legacy'"} AS categorySource
FROM transactions WHERE category IN (SELECT name FROM categories) ORDER BY date,id`,
  )
  .all() as Evidence[];
const cards = new Set(
  db.prepare("SELECT id FROM accounts WHERE account_type='credit_card'").pluck().all() as number[],
);
const included = new Set(
  db.prepare('SELECT name FROM categories WHERE ignored_from_stats=0').pluck().all() as string[],
);
db.close();
// Never score a pending review or the classifier's own output as ground truth.
const rows = labeled.filter((r) => !r.needsReview && r.categorySource !== 'local');
function replay(mode: 'cold' | 'monthly' | 'feedback') {
  const start = performance.now();
  const history: Evidence[] = [];
  const totals = new Map<string, { assigned: number; correct: number }>();
  let assigned = 0,
    correct = 0,
    suggested = 0,
    hits = 0;
  const batches = new Map<string, Evidence[]>();
  for (const row of rows) {
    const month = mode === 'cold' ? 'all' : row.date.slice(0, 7);
    const batch = batches.get(month) ?? [];
    batch.push(row);
    batches.set(month, batch);
  }
  for (const batch of batches.values()) {
    const route = buildRouter(history, included, cards);
    const feedback: Evidence[] = [];
    for (const row of batch) {
      const { decision, method, suggestions } = route(row);
      if (!decision || decision.reviewReason) {
        const choices = decision?.suggestions ?? suggestions;
        if (choices?.length) {
          suggested++;
          if (choices.includes(row.category!)) hits++;
        }
        // Simulate a user resolving the queue after the month closes.
        if (mode === 'feedback') feedback.push({ ...row, categorySource: 'manual' });
        continue;
      }
      assigned++;
      const key = method ?? 'existing';
      const group = totals.get(key) ?? { assigned: 0, correct: 0 };
      group.assigned++;
      if (decision.category === row.category) {
        group.correct++;
        correct++;
      }
      totals.set(key, group);
    }
    history.push(...(mode === 'feedback' ? feedback : batch));
  }
  console.log(
    mode,
    {
      ms: Math.round(performance.now() - start),
      rows: rows.length,
      assigned,
      correct,
      suggested,
      hits,
      coverage: rows.length ? assigned / rows.length : null,
      agreement: assigned ? correct / assigned : null,
    },
    Object.fromEntries(totals),
  );
  return { assigned, correct };
}
replay('cold');
for (const mode of ['monthly', 'feedback'] as const) {
  const result = replay(mode);
  const key = mode === 'monthly' ? 'MIN_AGREEMENT' : 'MIN_FEEDBACK_AGREEMENT';
  if (process.env[key] === undefined) continue;
  const minimum = Number(process.env[key]);
  if (!(minimum > 0 && minimum <= 1)) throw new Error(key + ' must be in (0, 1]');
  if (!result.assigned || result.correct / result.assigned < minimum)
    throw new Error(mode + ' agreement below the required minimum');
}
