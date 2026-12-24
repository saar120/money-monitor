import type { Transaction } from '../../shared/types.js';
import { LOCAL_THRESHOLD, normalize, payment, trainCategorizer, type Example } from './local.js';
import { merchantClassifier } from './merchant.js';
import type { CategorizationPrediction } from './types.js';

export type Evidence = Example &
  Pick<Transaction, 'originalCurrency' | 'originalAmount' | 'type' | 'meta'>;
export type Decision = Omit<CategorizationPrediction, 'category'> & {
  category: string | null;
  suggestions?: string[];
};
export type Route = {
  decision?: Decision;
  method?: 'repeat' | 'keyword' | 'variant' | 'directory' | 'issuer' | 'brand';
  suggestions?: string[];
};

function indexBy(rows: Evidence[], key: (row: Evidence) => string) {
  const groups = new Map<string, Evidence[]>();
  for (const row of rows) {
    const id = key(row);
    const group = groups.get(id) ?? [];
    group.push(row);
    groups.set(id, group);
  }
  return groups;
}
const purposes: [RegExp, string][] = [
  [/מסעדה|ארוחת|פיצה|\b(?:dinner|lunch|pizza)\b/iu, 'restaurants'],
  [/מצרכים|סופרמרקט|\bgroceries\b/iu, 'groceries'],
  [/מתנה|\bgift\b/iu, 'gifts'],
  [/שכר דירה|שכירות|\brent\b/iu, 'rent'],
];

export function buildRouter(history: Evidence[], included: Set<string>, cards: Set<number>) {
  const eligible = history.filter(
    (r) => r.category && !r.needsReview && r.categorySource !== 'local',
  );
  const predict = trainCategorizer(eligible);
  const trusted = eligible.filter((r) => included.has(r.category!));
  const payments = eligible.filter((r) => r.chargedAmount < 0 && payment(r));
  const recipient = (r: Evidence) => normalize(r.description) + '|' + normalize(r.memo ?? '');
  const byRecipient = indexBy(payments, recipient);
  const byMerchant = indexBy(
    trusted.filter((r) => r.chargedAmount < 0),
    (r) => r.accountId + '|' + normalize(r.description),
  );
  const classify = merchantClassifier(trusted, included);
  const seen = new Set(trusted.map((row) => normalize(row.description)));
  const common = (rows: Evidence[]) => {
    const votes = new Map<string, number>();
    for (const row of rows)
      if (row.category && row.category !== 'other')
        votes.set(
          row.category,
          (votes.get(row.category) ?? 0) + (row.categorySource === 'manual' ? 5 : 1),
        );
    return [...votes].sort((a, b) => b[1] - a[1]).map(([category]) => category);
  };
  const frequent = common(payments);
  return (row: Evidence): Route => {
    const id = row.id;

    const review = (reviewReason: string, choices: string[]): Route => ({
      decision: {
        id,
        category: included.has('other') ? 'other' : null,
        reviewReason,
        suggestions: [...new Set(choices.filter((c) => included.has(c)))].slice(0, 3),
      },
    });
    const isPayment = payment(row);
    if (row.chargedAmount < 0 && isPayment) {
      const memo = normalize(row.memo ?? '');
      const matches = memo ? (byRecipient.get(recipient(row)) ?? []) : [];
      const manual = matches.filter((r) => r.categorySource === 'manual');
      const agreed = manual[0]?.category;
      if (
        agreed &&
        agreed !== 'other' &&
        manual.length >= 2 &&
        manual.every((r) => r.category === agreed)
      )
        return { decision: { id, category: agreed, confidence: 0.96 } };
      const purpose = purposes.find(
        ([pattern, category]) => included.has(category) && pattern.test(memo),
      )?.[1];
      if (purpose && manual.every((r) => r.category === purpose))
        return { decision: { id, category: purpose, confidence: 0.96 } };
      return review('Payment purpose unclear', [
        ...common(matches),
        ...frequent,
        'restaurants',
        'groceries',
        'gifts',
        'food',
        'shopping',
        'housing',
      ]);
    }
    const name = normalize(row.description);
    const explicitRefund = /refund|reversal|זיכוי|החזר/iu;
    if (
      row.chargedAmount > 0 &&
      !isPayment &&
      (cards.has(row.accountId) || explicitRefund.test(row.description))
    ) {
      const merchant = normalize(name.replace(/refund|reversal|זיכוי|החזר/gu, ' '));
      const purchases = (byMerchant.get(row.accountId + '|' + merchant) ?? []).filter(
        (r) =>
          merchant &&
          r.date <= row.date &&
          Date.parse(row.date) - Date.parse(r.date) <= 180 * 86400000,
      );
      const related = purchases.filter(
        (r) =>
          r.type === row.type &&
          ((r.originalCurrency === row.originalCurrency &&
            row.originalAmount > 0 &&
            Math.abs(r.originalAmount + row.originalAmount) < 0.01) ||
            (r.chargedCurrency === row.chargedCurrency &&
              Math.abs(r.chargedAmount + row.chargedAmount) <= row.chargedAmount * 0.03)),
      );
      const candidates = related.length
        ? related
        : purchases.filter(
            (r) =>
              r.chargedCurrency === row.chargedCurrency && -r.chargedAmount >= row.chargedAmount,
          );
      const groups = common(candidates);
      if (
        groups.length === 1 &&
        candidates.every((r) => r.category === groups[0]) &&
        (related.length || explicitRefund.test(row.description) || candidates.length >= 2)
      )
        return { decision: { id, category: groups[0], confidence: related.length ? 0.99 : 0.92 } };
      const local = purchases.length ? undefined : predict(row);
      if (local?.repeatedCorrection && local.category !== 'other')
        return { decision: { id, category: local.category, confidence: local.confidence } };
      return review('Possible refund — check original purchase', [
        ...groups,
        ...common(purchases),
        'shopping',
        'house-expenses',
        'subscriptions',
        'income',
      ]);
    }
    const local = predict(row);
    if (local && local.category !== 'other' && local.confidence >= LOCAL_THRESHOLD)
      return { decision: { id, category: local.category, confidence: local.confidence } };
    if (
      !cards.has(row.accountId) &&
      !isPayment &&
      local?.recurringCategory &&
      local.recurringCategory !== 'other'
    )
      return {
        method: 'repeat',
        decision: { id, category: local.recurringCategory, confidence: 0.9 },
      };
    const suggestions = (local?.suggestions ?? []).filter((c) => included.has(c) && c !== 'other');
    const purchase = row.chargedAmount < 0 && cards.has(row.accountId) && !isPayment;
    const known = seen.has(name);
    if (
      purchase &&
      local &&
      included.has(local.category) &&
      local.category !== 'other' &&
      local.confidence >= (known ? 0.9 : 0.7)
    ) {
      return { method: 'variant', decision: { id, category: local.category, confidence: 0.85 } };
    }
    if (purchase && !known) {
      const match = classify(row);
      if (match.category)
        return {
          method: match.method,
          decision: { id, category: match.category, confidence: 0.9 },
        };
      return {
        suggestions: [...new Set([...(match.suggestions ?? []), ...suggestions])].slice(0, 3),
      };
    }
    return { suggestions: suggestions.slice(0, 3) };
  };
}
