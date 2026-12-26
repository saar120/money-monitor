import assert from 'node:assert/strict';
import test from 'node:test';
import { getReviewViewState, reviewConfirmation } from './review-state.ts';

test('keeps a non-empty review queue in loading state until its transactions arrive', () => {
  assert.equal(
    getReviewViewState({
      loading: true,
      saving: false,
      hasCurrent: false,
      hasError: false,
      remaining: 3,
    }),
    'loading',
  );
});

test('does not flash inbox zero between a retry and its response', () => {
  assert.equal(
    getReviewViewState({
      loading: false,
      saving: false,
      hasCurrent: false,
      hasError: false,
      remaining: 3,
    }),
    'loading',
  );
});

test('shows completion only when no review work remains', () => {
  assert.equal(
    getReviewViewState({
      loading: false,
      saving: false,
      hasCurrent: false,
      hasError: false,
      remaining: 0,
    }),
    'complete',
  );
});

test('waits for the final mutation before showing review completion', () => {
  assert.equal(
    getReviewViewState({
      loading: false,
      saving: true,
      hasCurrent: false,
      hasError: false,
      remaining: 0,
    }),
    'loading',
  );
});

test('a retried confirmation still sends the category picked before the failed save', () => {
  assert.deepEqual(reviewConfirmation('Groceries'), { category: 'Groceries', reviewed: true });
  assert.deepEqual(reviewConfirmation(), { reviewed: true });
  assert.deepEqual(reviewConfirmation('Groceries', false), {
    category: 'Groceries',
    included: false,
    reviewed: true,
  });
  assert.deepEqual(reviewConfirmation(undefined, false), { reviewed: true });
});

async function session(count: number) {
  const { createReviewSession, reviewSessionReducer: reduce } = await import('./review-state.ts');
  const { fixtureScenarios } = await import('./fixtures.ts');
  const cards = fixtureScenarios['review-heavy'].transactions
    .filter((row) => row.needsReview)
    .slice(0, count);
  return {
    cards,
    reduce,
    state: reduce(createReviewSession(), { type: 'sync', transactions: cards }),
  };
}

test('a refused save keeps the card and its draft, and Later leaves it unreviewed', async () => {
  const { cards, reduce, state: start } = await session(1);
  const cardId = cards[0].id;
  let state = reduce(start, { type: 'draft', cardId, patch: { category: 'Travel' } });
  state = reduce(state, { type: 'save', kind: 'confirm', cardId, actionId: 1 });
  assert.equal(state.cardId, null);
  state = reduce(state, { type: 'failed', cardId, actionId: 1, message: 'Synthetic failure' });
  assert.equal(state.cardId, cardId);
  assert.equal(state.drafts[cardId].category, 'Travel');
  state = reduce(state, { type: 'later', cardId });
  assert.equal(state.reviewed.length, 0);
  assert.equal(state.cardId, cardId);
  state = reduce(state, { type: 'save', kind: 'confirm', cardId, actionId: 2 });
  const accepted = { type: 'accepted' as const, cardId, actionId: 2, transaction: cards[0] };
  state = reduce(state, accepted);
  assert.equal(state.cardId, null);
  assert.equal(state.reviewed.length, 1);
  assert.equal(reduce(state, accepted), state);
});

test('cards thrown before the Mac answers are each saved once, and a refused one returns', async () => {
  const { reviewQueue } = await import('./review-state.ts');
  const { cards, reduce, state: start } = await session(3);
  const [a, b, c] = cards.map((card) => card.id);
  let state = reduce(start, { type: 'save', kind: 'confirm', cardId: a, actionId: 1 });
  assert.equal(state.cardId, b);
  // A second save of a card already on its way is ignored.
  assert.equal(reduce(state, { type: 'save', kind: 'confirm', cardId: a, actionId: 9 }), state);
  state = reduce(state, { type: 'save', kind: 'confirm', cardId: b, actionId: 2 });
  // A refresh that no longer lists a card must not lose it: the Mac may have refused it.
  state = reduce(state, { type: 'sync', transactions: [cards[1], cards[2]] });
  assert.equal(state.cardId, c);
  state = reduce(state, { type: 'failed', cardId: a, actionId: 1, message: 'Synthetic failure' });
  assert.equal(state.cardId, a);
  state = reduce(state, { type: 'accepted', cardId: b, actionId: 2, transaction: cards[1] });
  assert.deepEqual(
    reviewQueue(state)
      .map((row) => row.id)
      .sort(),
    [a, c].sort(),
  );
});
