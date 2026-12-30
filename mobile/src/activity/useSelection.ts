import { useEffect, useMemo, useRef, useState } from 'react';
import * as Haptics from 'expo-haptics';
import { t } from '@/localization';
import type { Transaction } from '@/fixtures.ts';
import { useMoneyData, type ActivityCriteria } from '@/MoneyData';
type Picker = { kind: 'row'; transaction: Transaction } | { kind: 'selection' };
export type Selection = ReturnType<typeof useSelection>;
export function useSelection(
  transactions: Transaction[],
  query: string,
  criteria: ActivityCriteria,
) {
  const money = useMoneyData();
  const [picker, setPicker] = useState<Picker | null>(null);
  const [bulkBusy, setBulkBusy] = useState<'ai' | 'manual' | 'reviewed' | 'row' | null>(null);
  const [selecting, setSelecting] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkMessage, setBulkMessage] = useState<{
    kind: 'success' | 'error';
    text: string;
  } | null>(null);
  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);
  const allVisibleSelected =
    transactions.length > 0 && transactions.every((item) => selectedSet.has(item.id));

  const chosen = useMemo(
    () => transactions.filter((row) => selectedSet.has(row.id)),
    [transactions, selectedSet],
  );
  const waiting = chosen.filter((row) => row.needsReview);
  const generation = useRef(0);
  useEffect(() => {
    generation.current++;
    setSelectedIds([]);
    setPicker(null);
    if (!money.canMutate) setSelecting(false);
  }, [money.canMutate, query, criteria]);
  const exitSelection = () => {
    setSelecting(false);
    setSelectedIds([]);
    setPicker(null);
  };

  const toggleSelection = (id: string) => {
    setSelectedIds((current) =>
      current.includes(id) ? current.filter((item) => item !== id) : [...current, id],
    );
    void Haptics.selectionAsync().catch(() => {});
  };

  const toggleSelectAll = () => {
    setSelectedIds(allVisibleSelected ? [] : transactions.map((item) => item.id));
    void Haptics.selectionAsync().catch(() => {});
  };

  function start(id?: string) {
    setBulkMessage(null);
    setSelecting(true);
    if (id) {
      setSelectedIds([id]);
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    }
  }
  async function run(kind: NonNullable<typeof bulkBusy>, rows: Transaction[], category?: string) {
    setPicker(null);
    const ai = kind === 'ai';
    const ids = ai ? [...new Set(selectedIds)] : rows.map((row) => row.id);
    if (!ids.length || bulkBusy || !money.canMutate) return;
    // A new search or filter clears the selection, but a started save still finishes.
    const token = generation.current;
    setBulkBusy(kind);
    setBulkMessage(null);
    let count = 0;
    let completed = 0;
    try {
      while (completed < ids.length) {
        if (ai) {
          const batch = ids.slice(completed, completed + 50);
          count += (await money.categorizeTransactions(batch)).categorized;
          completed += batch.length;
        } else {
          const row = rows[completed]!;
          await money.saveTransaction(
            row.id,
            category === undefined ? { reviewed: true } : { category },
            row.resourceVersion,
          );
          completed++;
          count++;
        }
      }
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      if (kind !== 'row') {
        if (token === generation.current) exitSelection();
        setBulkMessage({
          kind: 'success',
          text:
            kind === 'reviewed' ? t('reviewedCount', { count }) : t('categorizedCount', { count }),
        });
      }
    } catch (cause) {
      if (completed && token === generation.current) setSelectedIds(ids.slice(completed));
      const reason =
        cause instanceof Error
          ? cause.message
          : ai
            ? t('categorizationFailed')
            : t('thisTransactionCouldNotBeSaved');
      setBulkMessage({
        kind: 'error',
        text: ai && completed ? `${t('categorizedCount', { count })} ${reason}` : reason,
      });
    } finally {
      setBulkBusy(null);
    }
  }
  return {
    selecting,
    selectedIds,
    selectedSet,
    chosen,
    waiting,
    allVisibleSelected,
    bulkBusy,
    bulkMessage,
    setBulkMessage,
    picker,
    setPicker,
    start,
    exitSelection,
    toggleSelection,
    toggleSelectAll,
    applyBulkReviewed: () => run('reviewed', waiting),
    categorizeSelectedWithAi: () => run('ai', []),
    reviewRow: (row: Transaction) => run('row', [row]),
    applyCategory: (category: string) =>
      picker?.kind === 'row'
        ? run('row', [picker.transaction], category)
        : picker?.kind === 'selection'
          ? run('manual', chosen, category)
          : undefined,
  };
}
