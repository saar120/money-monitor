import * as Haptics from 'expo-haptics';
import { useEffect, useReducer, useRef, useState } from 'react';
import type { Transaction } from '@/fixtures';
import { t } from '@/localization';
import type { TransactionUpdate } from '@/mobile-api';
import { useActivityTransactions, useMoneyData } from '@/MoneyData';
import { MobileRequestError } from '@/request-error';
import {
  createReviewSession,
  getReviewViewState,
  reviewConfirmation,
  reviewQueue,
  reviewSessionReducer,
  type ReviewDraft,
} from '@/review-state';

function rejected(cause: unknown) {
  return (
    cause instanceof MobileRequestError &&
    cause.kind === 'api' &&
    (cause.status ?? 500) < 500 &&
    cause.code !== 'mutation_conflict'
  );
}

export function useReviewSession() {
  const { home, reload, saveTransaction, loadReviewOptions } = useMoneyData();
  const { transactions, loading, error } = useActivityTransactions('', 'review');
  const [session, dispatch] = useReducer(reviewSessionReducer, undefined, createReviewSession);
  const [options, setOptions] = useState({ categories: [] as string[], owners: [] as string[] });
  const [optionError, setOptionError] = useState<string | null>(null);
  // The reducer lags a render behind, so this is what stops one card being sent twice.
  const sending = useRef(new Set<string>());
  const actionId = useRef(0);

  const sourceIdentity = transactions
    .map((row) => [row.id, row.resourceVersion, row.category, row.owner, row.included].join(':'))
    .join('|');
  // A refresh in flight lists nothing; keep the cards until it answers.
  useEffect(() => {
    if (!loading && !error) dispatch({ type: 'sync', transactions });
  }, [sourceIdentity, loading, error]);
  useEffect(() => {
    void loadReviewOptions()
      .then(setOptions)
      .catch(() => setOptionError(t('reviewOptionsCouldNotBeLoaded')));
  }, [loadReviewOptions]);

  const queue = reviewQueue(session);
  const merged = (row: Transaction): Transaction => ({ ...row, ...session.drafts[row.id] });
  const top = queue.find((row) => row.id === session.cardId) ?? queue[0];
  const current = top ? merged(top) : null;
  const confirming = Object.values(session.saves).filter((save) => save.kind === 'confirm').length;
  const done = session.reviewed.length + confirming;
  const remaining = session.synced ? queue.length : (home?.reviewCount ?? 0);
  const viewState = getReviewViewState({
    loading: loading && session.reviewed.length === 0,
    saving: confirming > 0,
    hasCurrent: current !== null,
    hasError: Boolean(error),
    remaining,
  });

  async function send(
    kind: 'confirm' | 'field',
    card: Transaction,
    update: TransactionUpdate,
    patch?: ReviewDraft,
  ) {
    const cardId = card.id;
    const id = ++actionId.current;
    sending.current.add(cardId);
    dispatch({ type: 'save', kind, cardId, actionId: id, patch });
    try {
      const transaction = await saveTransaction(cardId, update, card.resourceVersion);
      dispatch({ type: 'accepted', cardId, actionId: id, transaction, patch });
      if (kind === 'field') void Haptics.selectionAsync().catch(() => {});
    } catch (cause) {
      const refused = kind === 'field' ? patch : patch?.category && { category: patch.category };
      dispatch({
        type: 'failed',
        cardId,
        actionId: id,
        message: t('thisTransactionCouldNotBeSaved'),
        current: cause instanceof MobileRequestError ? cause.current : undefined,
        rejectedPatch: refused && rejected(cause) ? refused : undefined,
      });
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
    } finally {
      sending.current.delete(cardId);
    }
  }

  function find(cardId: string) {
    return sending.current.has(cardId) ? undefined : queue.find((row) => row.id === cardId);
  }

  return {
    current,
    behind: Math.min(2, Math.max(0, queue.length - 1)),
    canLater: queue.length > 1,
    busy: Boolean(current && session.saves[current.id]),
    done,
    total: done + remaining,
    remaining,
    reviewed: session.reviewed,
    viewState,
    loadError: error,
    refused: Boolean(current && session.errors[current.id]),
    cardError: (current && session.errors[current.id]) ?? error ?? optionError,
    options,
    today: home?.currentDate,
    currencyCode: home?.currencyCode,
    reload,
    /** Saves the card as reviewed, with a suggested category when one was tapped. */
    confirm(cardId: string, suggestion?: string) {
      const row = find(cardId);
      if (!row) return false;
      const draft = session.drafts[cardId] ?? {};
      const card = merged(row);
      if (!suggestion && card.category === 'Uncategorized') return false;
      const update = reviewConfirmation(
        suggestion ?? draft.category,
        draft.included ?? (card.included ? undefined : false),
      );
      void send(
        'confirm',
        row,
        { ...draft, ...update },
        update.category ? { category: update.category } : undefined,
      );
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      return true;
    },
    later(cardId: string) {
      if (!find(cardId) || queue.length < 2) return false;
      dispatch({ type: 'later', cardId });
      void Haptics.selectionAsync().catch(() => {});
      return true;
    },
    pickCategory(cardId: string, category: string) {
      void Haptics.selectionAsync().catch(() => {});
      dispatch({ type: 'draft', cardId, patch: { category } });
    },
    saveField(cardId: string, patch: Pick<ReviewDraft, 'owner' | 'included'>) {
      const row = find(cardId);
      if (row) void send('field', row, patch, patch);
    },
  };
}
