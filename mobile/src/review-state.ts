import type { Transaction } from './fixtures';
export type ReviewViewState = 'loading' | 'error' | 'complete' | 'transaction';

export function getReviewViewState({
  loading,
  saving,
  hasCurrent,
  hasError,
  remaining,
}: {
  loading: boolean;
  saving: boolean;
  hasCurrent: boolean;
  hasError: boolean;
  remaining: number;
}): ReviewViewState {
  if (!hasCurrent && (loading || saving || (!hasError && remaining > 0))) return 'loading';
  if (!hasCurrent && hasError && remaining > 0) return 'error';
  if (!hasCurrent) return 'complete';
  return 'transaction';
}

// The picked category is the only signal of a change: a card held after a failed save already shows it.
// The Mac sets inclusion from a new category, so an exclusion shown on the card goes with it.
export function reviewConfirmation(
  category?: string,
  included?: boolean,
): { category?: string; included?: boolean; reviewed: true } {
  if (!category) return { reviewed: true };
  return included === undefined
    ? { category, reviewed: true }
    : { category, included, reviewed: true };
}

export type ReviewDraft = Partial<Pick<Transaction, 'category' | 'included' | 'owner'>>;
type SaveKind = 'confirm' | 'field';
// Everything is per card, so a card can leave while its save is still on the way to the Mac.
export type ReviewSession = {
  synced: boolean;
  rows: Transaction[];
  cardId: string | null;
  laterIds: string[];
  reviewed: Transaction[];
  saves: Record<string, { actionId: number; kind: SaveKind }>;
  /** Cards held on to while saving or refused, even when a refresh no longer lists them. */
  kept: Record<string, Transaction>;
  drafts: Record<string, ReviewDraft>;
  errors: Record<string, string>;
};
export function createReviewSession(): ReviewSession {
  return {
    synced: false,
    rows: [],
    cardId: null,
    laterIds: [],
    reviewed: [],
    saves: {},
    kept: {},
    drafts: {},
    errors: {},
  };
}
export function reviewQueue(state: ReviewSession) {
  const rows = [
    ...state.rows.map((row) => state.kept[row.id] ?? row),
    ...Object.values(state.kept).filter((kept) => !state.rows.some((row) => row.id === kept.id)),
  ].filter(
    (row) =>
      state.saves[row.id]?.kind !== 'confirm' && !state.reviewed.some((done) => done.id === row.id),
  );
  return [
    ...rows.filter((row) => !state.laterIds.includes(row.id)),
    ...state.laterIds.flatMap((id) => rows.find((row) => row.id === id) ?? []),
  ];
}
/** Keeps the card on top while it is still in the queue, else moves to the first one. */
function select(state: ReviewSession): ReviewSession {
  const queue = reviewQueue(state);
  const card = queue.find((row) => row.id === state.cardId) ?? queue[0];
  return { ...state, cardId: card?.id ?? null };
}
function without<T extends object>(record: T, ...keys: string[]): T {
  const next = { ...record };
  for (const key of keys) delete next[key as keyof T];
  return next;
}
type Event =
  | { type: 'sync'; transactions: Transaction[] }
  | { type: 'draft'; cardId: string; patch: ReviewDraft }
  | { type: 'save'; kind: SaveKind; cardId: string; actionId: number; patch?: ReviewDraft }
  | {
      type: 'accepted';
      cardId: string;
      actionId: number;
      transaction: Transaction;
      patch?: ReviewDraft;
    }
  | {
      type: 'failed';
      cardId: string;
      actionId: number;
      message: string;
      rejectedPatch?: ReviewDraft;
      current?: Transaction;
    }
  | { type: 'later'; cardId: string };
export function reviewSessionReducer(state: ReviewSession, event: Event): ReviewSession {
  if (event.type === 'sync') return select({ ...state, synced: true, rows: event.transactions });
  const id = event.cardId;
  const card = state.kept[id] ?? state.rows.find((row) => row.id === id);
  if (event.type === 'draft' || event.type === 'save' || event.type === 'later') {
    if (!card || state.saves[id]) return state;
    if (event.type === 'draft')
      return {
        ...state,
        drafts: { ...state.drafts, [id]: { ...state.drafts[id], ...event.patch } },
      };
    if (event.type === 'later') {
      const next = { ...state, laterIds: [...state.laterIds.filter((item) => item !== id), id] };
      return { ...next, cardId: reviewQueue(next)[0]?.id ?? null };
    }
    return select({
      ...state,
      saves: { ...state.saves, [id]: { actionId: event.actionId, kind: event.kind } },
      kept: { ...state.kept, [id]: card },
      drafts: { ...state.drafts, [id]: { ...state.drafts[id], ...event.patch } },
      errors: without(state.errors, id),
    });
  }
  const save = state.saves[id];
  if (!card || save?.actionId !== event.actionId) return state;
  const saves = without(state.saves, id);
  if (event.type === 'failed') {
    const next = {
      ...state,
      saves,
      kept: { ...state.kept, [id]: event.current ?? card },
      drafts: {
        ...state.drafts,
        [id]: without(state.drafts[id] ?? {}, ...Object.keys(event.rejectedPatch ?? {})),
      },
      errors: { ...state.errors, [id]: event.message },
    };
    // A refused card comes back on top, unless the card there is in the middle of its own save.
    const busy = state.cardId !== null && saves[state.cardId];
    return select(save.kind === 'confirm' && !busy ? { ...next, cardId: id } : next);
  }
  const kept = without(state.kept, id);
  if (save.kind === 'confirm')
    return select({
      ...state,
      saves,
      kept,
      drafts: without(state.drafts, id),
      reviewed: [...state.reviewed, event.transaction],
    });
  return select({
    ...state,
    saves,
    kept,
    rows: state.rows.map((row) => (row.id === id ? event.transaction : row)),
    drafts: {
      ...state.drafts,
      [id]: without(state.drafts[id] ?? {}, ...Object.keys(event.patch ?? {})),
    },
  });
}
