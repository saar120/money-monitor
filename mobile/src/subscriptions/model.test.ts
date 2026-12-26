import assert from 'node:assert/strict';
import test from 'node:test';
import { fixtureScenarios } from '../fixtures.ts';
import type { RecurringPayments } from '../mobile-api.ts';
import {
  fixtureRecurringPayments,
  fixtureRecurringPaymentDetail,
  fixtureSubscriptionTransaction,
} from './fixtures.ts';
import { applyDecision, monthView, paymentKey, byYearlyCost } from './model.ts';

function verify(result: RecurringPayments) {
  const rows = [...result.payments, ...result.suggestions, ...result.excluded];
  assert.equal(new Set(rows.map(paymentKey)).size, rows.length);
  const currencies = [...new Set(result.payments.map((p) => p.currencyCode))];
  assert.deepEqual(
    result.totals,
    currencies.map((currencyCode) => {
      const payments = result.payments.filter((p) => p.currencyCode === currencyCode);
      return {
        currencyCode,
        monthlyCost: payments.reduce((n, p) => n + Math.round(p.monthlyCost * 100), 0) / 100,
        annualCost: payments.reduce((n, p) => n + Math.round(p.annualCost * 100), 0) / 100,
      };
    }),
  );
}
test('decisions preserve unique membership and currency totals', () => {
  const original = fixtureRecurringPayments(fixtureScenarios.normal);
  const before = structuredClone(original);
  verify(original);
  const usd = original.payments.find((p) => p.currencyCode === 'USD')!;
  const removed = applyDecision(original, usd, 'exclude');
  verify(removed);
  assert.equal(removed.totals.length, 1);
  const restored = applyDecision(removed, usd, 'auto');
  verify(restored);
  assert.equal(restored.totals.length, 2);
  const suggestion = original.suggestions[0]!;
  const included = applyDecision(restored, suggestion, 'include');
  verify(included);
  assert.ok(included.payments.some((p) => p.source === 'manual'));
  const excluded = applyDecision(included, suggestion, 'exclude');
  verify(excluded);
  const reset = applyDecision(excluded, suggestion, 'auto');
  verify(reset);
  assert.ok(reset.suggestions.some((p) => p.name === suggestion.name));
  assert.deepEqual(original, before);
  assert.equal(byYearlyCost(original.payments).at(-1)?.currencyCode, 'USD');
});
test('late charges lead the current month and count towards remaining amounts', () => {
  const { payments, asOfDate } = fixtureRecurringPayments(fixtureScenarios['needs-attention']);
  const { coming, headline, byDay } = monthView(payments, asOfDate.slice(0, 7), asOfDate);
  assert.equal(coming[0]?.payment.name, 'Holmes Place');
  assert.equal(byDay.get(4)?.late, true);
  assert.equal(byDay.get(11)?.entries.length, 3);
  for (const { currencyCode, amount } of headline.totals) {
    assert.equal(
      amount,
      coming
        .filter((c) => c.payment.currencyCode === currencyCode)
        .reduce((sum, c) => sum + Math.round(c.amount * 100), 0) / 100,
    );
  }
});
test('demo history resolves every transaction across all three lists', () => {
  const scenario = fixtureScenarios.normal;
  const { payments, suggestions, excluded } = fixtureRecurringPayments(scenario);
  assert.deepEqual([payments.length, suggestions.length, excluded.length], [12, 2, 1]);
  for (const p of [...payments, ...suggestions, ...excluded]) {
    const detail = fixtureRecurringPaymentDetail(scenario, p.merchantKey)!;
    for (const row of detail.transactions) {
      const txn =
        scenario.transactions.find((t) => t.id === row.id) ??
        fixtureSubscriptionTransaction(scenario, row.id);
      assert.equal(txn?.merchant, p.name);
      assert.equal(txn?.occurredAt.slice(0, 10), row.date);
      assert.equal(txn?.amount, -row.amount);
    }
  }
});
