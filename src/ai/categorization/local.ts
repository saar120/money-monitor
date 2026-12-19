import type { Transaction } from '../../shared/types.js';
import type { CategorizationPrediction } from './types.js';

type Evidence = Pick<
  Transaction,
  'id' | 'description' | 'memo' | 'chargedAmount' | 'chargedCurrency' | 'accountId' | 'date'
>;
export type Example = Evidence & Pick<Transaction, 'category' | 'categorySource' | 'needsReview'>;
export const LOCAL_THRESHOLD = 0.95;

export function normalize(value: string) {
  return value
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

function features(row: Evidence) {
  const name = normalize(row.description);
  const memo = normalize(row.memo ?? '');
  const terms = new Set<string>();
  for (const [prefix, text] of [
    ['d', name],
    ['m', memo],
  ]) {
    if (!text) continue;
    const padded = ' ' + text + ' ';
    for (let i = 0; i + 3 <= padded.length; i++) terms.add(prefix + padded.slice(i, i + 3));
  }
  return { name, memo, terms };
}

// Binary TF-IDF cosine similarity. Postings let each import visit only overlapping examples.
export function trainCategorizer(history: Example[]) {
  const examples = history
    .filter((row) => row.category && !row.needsReview && row.categorySource !== 'local')
    .map((row) => ({ row, ...features(row), norm: 0 }));
  const postings = new Map<string, number[]>();
  for (const [index, example] of examples.entries()) {
    for (const term of example.terms) {
      const ids = postings.get(term) ?? [];
      ids.push(index);
      postings.set(term, ids);
    }
  }
  const weight = (term: string) =>
    (1 + Math.log((1 + examples.length) / (1 + (postings.get(term)?.length ?? 0)))) ** 2;
  for (const example of examples) {
    for (const term of example.terms) example.norm += weight(term);
  }

  return (
    target: Evidence,
  ): (CategorizationPrediction & { suggestions?: string[] }) | undefined => {
    const { name, memo, terms } = features(target);
    if (!name || !terms.size) return;
    let norm = 0;
    const dots = new Map<number, number>();
    for (const term of terms) {
      const w = weight(term);
      norm += w;
      for (const index of postings.get(term) ?? []) dots.set(index, (dots.get(index) ?? 0) + w);
    }
    const neighbors = [];
    for (const [index, dot] of dots) {
      const item = examples[index];
      const { row } = item;
      if (row.id === target.id || Math.sign(row.chargedAmount) !== Math.sign(target.chargedAmount))
        continue;
      const similarity = dot / Math.sqrt(norm * item.norm);
      const exact = name === item.name && memo === item.memo;
      const sameAmount =
        row.chargedCurrency === target.chargedCurrency &&
        row.chargedAmount === target.chargedAmount;
      const recurring = sameAmount && row.date.slice(8) === target.date.slice(8);
      const score =
        similarity *
        (row.accountId === target.accountId ? 1 : 0.9) *
        (recurring ? 1.2 : sameAmount ? 1.1 : 1);
      neighbors.push({ row, similarity, score, exact });
    }
    neighbors.sort(
      (a, b) => b.score - a.score || b.row.date.localeCompare(a.row.date) || b.row.id - a.row.id,
    );
    const best = neighbors[0];
    if (!best) return;
    const votes = new Map<string, number>();
    let total = 0;
    for (const { row, score } of neighbors.slice(0, 7)) {
      const vote = score ** 4 * (row.categorySource === 'manual' ? 5 : 1);
      votes.set(row.category!, (votes.get(row.category!) ?? 0) + vote);
      total += vote;
    }
    const ranked = [...votes].sort((a, b) => b[1] - a[1]);
    const [category, support] = ranked[0];
    const suggestions =
      best.similarity >= 0.35 ? ranked.filter(([, v]) => v / total >= 0.1).map(([c]) => c) : [];
    const confirmed = neighbors.filter((n) => n.exact && n.row.categorySource === 'manual');
    const manual = confirmed[0];
    const ambiguous = /(?:\b(?:bit|paybox)\b|העבר|פייבוקס|^ביט(?: |$))/u.test(name);
    if (manual && (!ambiguous || memo)) {
      const choices = [...new Set(confirmed.map((n) => n.row.category!))];
      // A one-off choice can go stale. Ask again before extending it indefinitely.
      const cutoff = Date.parse(target.date) - 60 * 86400000;
      const stale =
        confirmed.every((n) => Date.parse(n.row.date) < cutoff) &&
        new Set(confirmed.map((n) => n.row.date.slice(0, 7))).size === 1;
      if (choices.length > 1 || stale)
        return { id: target.id, category, confidence: 0, suggestions: choices };
      return { id: target.id, category: manual.row.category!, confidence: 0.99 };
    }
    // A routing score, not a calibrated probability.
    const confidence = Math.min(
      ambiguous && (!memo || !best.exact) ? 0.5 : 0.95,
      (best.similarity * support) / total,
    );
    return { id: target.id, category, confidence, suggestions };
  };
}
