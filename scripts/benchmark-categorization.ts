// Offline. Avoid db/connection because it migrates on startup.
import Database from 'better-sqlite3';
import { readFileSync } from 'node:fs';

import { buildRouter, type Evidence } from '../src/ai/categorization/decisions.js';

const [, , path, ...savedPaths] = process.argv;
if (!path)
  throw new Error('Pass a database path and optionally a saved Luna or Jev benchmark JSON');
const db = new Database(path, { readonly: true, fileMustExist: true });
const migrated = db
  .prepare("SELECT 1 FROM pragma_table_info('transactions') WHERE name='category_source'")
  .get();
const labeled = db
  .prepare(
    `SELECT id,date,description,memo,meta,category,account_id AS accountId,type,
original_amount AS originalAmount,original_currency AS originalCurrency,charged_amount AS chargedAmount,
charged_currency AS chargedCurrency,needs_review AS needsReview,${migrated ? 'category_source' : "'legacy'"} AS categorySource
FROM transactions WHERE category IS NOT NULL ORDER BY date,id`,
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
type Saved = { id: number; gold: string; predicted: string; confidence?: number };
function replay(history: Evidence[], targets: Evidence[], saved?: Map<number, Saved>) {
  const start = performance.now();
  const route = buildRouter(history, included, cards);
  const counts = new Map<string, { rows: number; correct: number; previousCorrect: number }>();
  let auto = 0,
    correct = 0,
    unscored = 0;
  for (const row of targets) {
    const { decision, method } = route(row);
    const fallback = saved?.get(row.id);
    const gold = fallback?.gold ?? row.category;
    const group = method ?? (!decision ? 'fallback' : decision.reviewReason ? 'review' : 'local');
    const totals = counts.get(group) ?? { rows: 0, correct: 0, previousCorrect: 0 };
    counts.set(group, totals);
    totals.rows++;
    if (fallback?.predicted === gold) totals.previousCorrect++;
    if (!decision && !fallback) {
      unscored++;
      continue;
    }
    const category = decision ? decision.category : fallback?.predicted;
    if (category === gold && !decision?.reviewReason) totals.correct++;
    if (((decision ?? fallback)?.confidence ?? 0) >= 0.8) {
      auto++;
      if (category === gold) correct++;
    }
  }
  console.log(
    {
      history: history.length,
      targets: targets.length,
      ms: Math.round(performance.now() - start),
      auto,
      correct,
      review: targets.length - auto - unscored,
      unscored,
    },
    Object.fromEntries(counts),
  );
}
for (const savedPath of savedPaths) {
  const saved = JSON.parse(readFileSync(savedPath, 'utf8'));
  console.log(saved.luna ? 'Luna' : 'Jev');
  const predictions = new Map<number, Saved>(
    (saved.luna?.evaluation ?? saved.jev.evaluation).rows.map((r: Saved) => [r.id, r]),
  );
  const targets = labeled.filter((r) => predictions.has(r.id));
  if (
    targets.length !== predictions.size ||
    targets.some((r) => r.date < saved.dataset.start_date || r.date > saved.dataset.end_date)
  )
    throw new Error('Snapshot does not match database');
  replay(
    rows.filter(
      (r) => r.date < saved.dataset.start_date && r.category !== saved.dataset.excluded_category,
    ),
    targets,
    predictions,
  );
}
console.log('Cold start, all labeled transactions');
replay([], rows);
console.log('Cold start, all labeled card purchases');
replay(
  [],
  rows.filter((r) => cards.has(r.accountId) && r.chargedAmount < 0),
);
const cutoff = process.env.BENCHMARK_CUTOFF;
if (cutoff)
  replay(
    rows.filter((r) => r.date < cutoff),
    rows.filter((r) => r.date >= cutoff),
  );

// Walk forward a month at a time. Never train on decisions from the evaluated month.
function monthly(feedbackOnly: boolean) {
  const history: Evidence[] = [];
  const totals = new Map<string, { assigned: number; correct: number }>();
  let assigned = 0,
    correct = 0,
    suggested = 0,
    hits = 0;
  for (const month of new Set(rows.map((r) => r.date.slice(0, 7)))) {
    const batch = rows.filter((r) => r.date.startsWith(month));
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
        feedback.push({ ...row, categorySource: 'manual' });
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
    history.push(...(feedbackOnly ? feedback : batch));
  }
  console.log(
    feedbackOnly ? 'Monthly replay with only review feedback' : 'Monthly chronological replay',
    {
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
const result = monthly(false);
monthly(true);

if (process.env.MIN_AGREEMENT !== undefined) {
  const minimum = Number(process.env.MIN_AGREEMENT);
  if (!(minimum > 0 && minimum <= 1)) throw new Error('MIN_AGREEMENT must be in (0, 1]');
  if (!result.assigned || result.correct / result.assigned < minimum) {
    throw new Error('Monthly agreement below the required minimum');
  }
}
