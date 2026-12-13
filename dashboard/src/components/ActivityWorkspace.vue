<script setup lang="ts">
import { createActivityAutosave } from './activity-autosave';
import MonthControl from './MonthControl.vue';
import InlineCategory from './InlineCategory.vue';
import MerchantMark from './MerchantMark.vue';
import { Switch } from '@/components/ui/switch';
import SelectField from '@/components/ui/select/SelectField.vue';
import { computed, nextTick, onBeforeUnmount, onMounted, onUnmounted, ref, watch } from 'vue';
import { onClickOutside } from '@vueuse/core';
import { Button } from '@/components/ui/button';
import { useReviewCount } from '@/composables/useReviewCount';
import { useRoute } from 'vue-router';
import { Loader2, Search, SlidersHorizontal, Sparkles, StickyNote, X } from 'lucide-vue-next';
import {
  aiCategorizeTransactions,
  getAccounts,
  getCategories,
  getMembers,
  getTransaction,
  saveTransactionCommand,
  ApiError,
  type TransactionPatch,
  getTransactions,
  type Account,
  type Category,
  type Member,
  type LedgerTotal,
  type OwnerType,
  type Transaction,
  type TransactionFilters,
} from '@/api/client';
import { formatAmount } from '@/lib/format';
import { language, t } from '@/lib/language';
import { isValidMonth } from '@/lib/month';
import { normalizeMerchant } from '@/lib/merchant';

const route = useRoute();
const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jerusalem' });
const month = ref(isValidMonth(route.query.month) ? route.query.month : today.slice(0, 7));
const search = ref(typeof route.query.search === 'string' ? route.query.search : '');
const filterOpen = ref(false);
const filterCategory = ref(typeof route.query.category === 'string' ? route.query.category : 'all');
const filterAccount = ref('all');
const reviewOnly = ref(false);
const filterOwner = ref(
  typeof route.query.owner === 'string' &&
    /^(all|shared|unassigned|member:[1-9]\d*)$/.test(route.query.owner)
    ? route.query.owner
    : 'all',
);
const filterType = ref('all');
const filterStatus = ref(
  ['completed', 'pending'].includes(String(route.query.status))
    ? String(route.query.status)
    : 'all',
);
const filterDirection = ref(
  ['income', 'expense'].includes(String(route.query.direction))
    ? String(route.query.direction)
    : 'all',
);
const filterInclusion = ref(
  ['included', 'ignored'].includes(String(route.query.inclusion))
    ? String(route.query.inclusion)
    : 'all',
);
const startDate = ref(
  typeof route.query.startDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(route.query.startDate)
    ? route.query.startDate
    : '',
);
const endDate = ref(
  typeof route.query.endDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(route.query.endDate)
    ? route.query.endDate
    : '',
);
const sortBy = ref('date');
const sortOrder = ref<'asc' | 'desc'>('desc');
const draftEffectiveDate = ref('');
const draftNote = ref('');
const checkedIds = ref<Set<number>>(new Set());
const lastCheckedId = ref<number | null>(null);
const bulkCategorizing = ref(false);
const bulkManualCategory = ref('');
const bulkBanner = ref<{ kind: 'success' | 'error'; message: string } | null>(null);
const { reviewCount, refresh: refreshReviewCount } = useReviewCount();
const filterElement = ref<HTMLElement | null>(null);
const filterPosition = ref<Record<string, string>>({});
function positionFilters() {
  const trigger = filterElement.value;
  if (!filterOpen.value || !trigger) return;
  const box = trigger.getBoundingClientRect(),
    width = Math.min(360, window.innerWidth - 32);
  const left = Math.min(
    Math.max(16, language.value === 'he' ? box.left : box.right - width),
    window.innerWidth - width - 16,
  );
  const top = Math.max(16, Math.min(box.bottom + 8, window.innerHeight - 160));
  filterPosition.value = {
    position: 'fixed',
    inset: 'auto',
    left: `${left}px`,
    top: `${top}px`,
    width: `${width}px`,
    maxHeight: `${window.innerHeight - top - 16}px`,
  };
}
watch(filterOpen, () => {
  void nextTick(positionFilters);
});

onClickOutside(
  filterElement,
  () => {
    filterOpen.value = false;
  },
  { ignore: ['.ui-select-content'] },
);
const activeFilterCount = computed(
  () =>
    [
      reviewOnly.value,
      filterCategory.value !== 'all',
      filterAccount.value !== 'all',
      filterOwner.value !== 'all',
      filterType.value !== 'all',
      filterStatus.value !== 'all',
      filterDirection.value !== 'all',
      filterInclusion.value !== 'all',
      !!startDate.value || !!endDate.value,
    ].filter(Boolean).length,
);
function clearFilters() {
  filterCategory.value =
    filterAccount.value =
    filterOwner.value =
    filterType.value =
    filterStatus.value =
    filterDirection.value =
    filterInclusion.value =
      'all';
  reviewOnly.value = false;
  startDate.value = endDate.value = '';
}
function sort(column: string) {
  if (sortBy.value === column) sortOrder.value = sortOrder.value === 'asc' ? 'desc' : 'asc';
  else {
    sortBy.value = column;
    sortOrder.value = 'desc';
  }
}
async function confirmReview() {
  const row = selected.value;
  const category = draftCategory.value;
  if (!row || !category || category === 'uncategorized' || saving.value) return;
  // Edits that failed on this row go with the confirmation, which must not skip them.
  const patch: SavePatch = { ...failureFor(row.id)?.patch, resolve: category };
  if (dateChanged.value) patch.effectiveDate = draftEffectiveDate.value;
  if (noteChanged.value) patch.note = draftNote.value.trim();
  await queueSave(row, patch);
}
const rows = ref<Transaction[]>([]);
const accounts = ref<Account[]>([]);
const categories = ref<Category[]>([]);
const members = ref<Member[]>([]);
const total = ref(0);
const ledgerTotals = ref<LedgerTotal[] | null>(null);
const hasMore = ref(false);
const loading = ref(true);
const error = ref('');
const loadFailed = ref(false);
const selectedId = ref<number | null>(null);
const linkedTransaction = ref<Transaction | null>(null);
const requestedTransactionId = ref(
  typeof route.query.transactionId === 'string' ? Number(route.query.transactionId) : null,
);
const draftCategory = ref('');
const draftOwner = ref('unassigned');
const draftIncluded = ref(true);
const saved = ref(false);
const saveRevision = ref(0);
const saving = computed(() => {
  void saveRevision.value;
  return autosave.entries().some((entry) => entry.work !== null);
});
const saveFailures = computed<SaveFailure[]>(() => {
  void saveRevision.value;
  return autosave
    .entries()
    .filter((entry) => entry.failure !== null)
    .map((entry) => ({
      row: entry.accepted,
      merchant: normalizeMerchant(entry.accepted.description),
      patch: displayPatch(autosave.draft(entry.accepted.id)),
    }));
});
const selectedFailure = computed(() => failureFor(selectedId.value));
// What the user last asked for on the selected row. New edits compare against this,
// not the saved row, so changing back during a slow save still counts as a change.
const intended = { category: '', owner: '', included: true };
const otherFailures = computed(() =>
  saveFailures.value.filter((failure) => failure.row.id !== selectedId.value),
);
let requestId = 0;
let searchTimer: ReturnType<typeof setTimeout> | undefined;
let savedTimer: ReturnType<typeof setTimeout> | undefined;

const copy = computed(() =>
  language.value === 'he'
    ? {
        filter: 'סינון',
        income: 'הכנסות בדוחות',
        spending: 'הוצאות בדוחות',
        details: 'פרטים',
        account: 'חשבון',
        note: 'הערה',
        notePlaceholder: 'הוספת הערה…',
        bankMemo: 'הערת בנק',
        save: 'שמירה',
        saving: 'שומר…',
        saved: 'התנועה נשמרה',
        all: 'הכול',
        loadMore: 'טעינת תנועות נוספות',
        noSelection: 'בחרו תנועה כדי לראות פרטים',
        saveFailed: 'לא ניתן לשמור את התנועה. נסו שוב.',
        selectAll: 'בחר הכול',
        selectAllRows: 'בחירת כל התנועות המוצגות',
        selectRow: 'בחירת תנועה',
        selectedCount: (count: number) => `${count} נבחרו`,
        categorizeWithAi: 'סיווג עם AI',
        categorizing: 'מסווג…',
        setCategory: 'קביעת קטגוריה…',
        clearSelection: 'ניקוי בחירה',
        categorizedResult: (count: number) =>
          count === 1 ? 'תנועה אחת סווגה' : `${count} תנועות סווגו`,
        categorizeFailed: 'הסיווג נכשל. נסו שוב.',
      }
    : {
        filter: 'Filter',
        income: 'Included income',
        spending: 'Included spending',
        details: 'Details',
        account: 'Account',
        note: 'Note',
        notePlaceholder: 'Add a note…',
        bankMemo: 'Bank memo',
        save: 'Save',
        saving: 'Saving…',
        saved: 'Transaction saved',
        all: 'All',
        loadMore: 'Load more transactions',
        noSelection: 'Select a transaction to see details',
        saveFailed: 'Could not save the transaction. Try again.',
        selectAll: 'Select all',
        selectAllRows: 'Select all loaded transactions',
        selectRow: 'Select transaction',
        selectedCount: (count: number) => `${count} selected`,
        categorizeWithAi: 'Categorize with AI',
        categorizing: 'Categorizing…',
        setCategory: 'Set category…',
        clearSelection: 'Clear selection',
        categorizedResult: (count: number) =>
          count === 1 ? '1 transaction categorized' : `${count} transactions categorized`,
        categorizeFailed: 'Categorization failed. Try again.',
      },
);

const selected = computed(
  () =>
    rows.value.find((row) => row.id === selectedId.value) ??
    (linkedTransaction.value?.id === selectedId.value ? linkedTransaction.value : null),
);
// A date moves the transaction between months, so it waits for an explicit Save:
// typing passes through valid dates on the way to the intended one.
function isCompleteDate(value: string) {
  return !value || value >= '2000-01-01';
}
const dateChanged = computed(() => {
  const row = selected.value;
  return (
    row != null &&
    isCompleteDate(draftEffectiveDate.value) &&
    draftEffectiveDate.value !== (row.effectiveDate ?? '')
  );
});
const noteChanged = computed(() => {
  const row = selected.value;
  return row != null && draftNote.value.trim() !== (row.note ?? '').trim();
});
const checkedCount = computed(() => checkedIds.value.size);
const allVisibleChecked = computed(
  () => rows.value.length > 0 && rows.value.every((row) => checkedIds.value.has(row.id)),
);
const someVisibleChecked = computed(
  () => rows.value.some((row) => checkedIds.value.has(row.id)) && !allVisibleChecked.value,
);
function clearChecked() {
  checkedIds.value = new Set();
  lastCheckedId.value = null;
}
function toggleAllVisible() {
  if (allVisibleChecked.value) {
    clearChecked();
  } else {
    checkedIds.value = new Set(rows.value.map((row) => row.id));
    lastCheckedId.value = null;
  }
}
function toggleRowCheck(row: Transaction, event?: MouseEvent) {
  const next = new Set(checkedIds.value);
  const shouldCheck = !next.has(row.id);
  if (event?.shiftKey && lastCheckedId.value != null) {
    const start = rows.value.findIndex((item) => item.id === lastCheckedId.value);
    const end = rows.value.findIndex((item) => item.id === row.id);
    if (start !== -1 && end !== -1) {
      const [from, to] = start < end ? [start, end] : [end, start];
      for (let i = from; i <= to; i++) {
        const id = rows.value[i]!.id;
        if (shouldCheck) next.add(id);
        else next.delete(id);
      }
      checkedIds.value = next;
      lastCheckedId.value = row.id;
      return;
    }
  }
  if (shouldCheck) next.add(row.id);
  else next.delete(row.id);
  checkedIds.value = next;
  lastCheckedId.value = row.id;
}
const AI_CATEGORIZE_BATCH_LIMIT = 200;
const listContextToken = ref<string | undefined>(undefined);
const paginationStale = ref(false);
let listScopeVersion = 0;

async function categorizeSelectedWithAi() {
  const ids = [...checkedIds.value];
  if (!ids.length || bulkCategorizing.value) return;
  savePendingDetails();
  bulkCategorizing.value = true;
  bulkBanner.value = null;
  const loadedRowCount = rows.value.length;
  const startScopeVersion = listScopeVersion;
  let totalCategorized = 0;
  let contextToken = listContextToken.value;
  const completedIds = new Set<number>();
  try {
    for (let offset = 0; offset < ids.length; offset += AI_CATEGORIZE_BATCH_LIMIT) {
      const batch = ids.slice(offset, offset + AI_CATEGORIZE_BATCH_LIMIT);
      const result = await aiCategorizeTransactions(batch, contextToken);
      if (result.contextToken) contextToken = result.contextToken;
      totalCategorized += result.categorized;
      for (const id of batch) completedIds.add(id);
      if (listScopeVersion === startScopeVersion) {
        if (result.contextToken) listContextToken.value = result.contextToken;
        const updatedMap = new Map(result.transactions.map((txn) => [txn.id, txn]));
        rows.value = rows.value.map((row) => updatedMap.get(row.id) ?? row);
        if (selectedId.value != null && updatedMap.has(selectedId.value)) {
          const updated = updatedMap.get(selectedId.value)!;
          intended.category = draftCategory.value = updated.category ?? '';
          intended.owner = draftOwner.value = ownerValue(updated);
          intended.included = draftIncluded.value = !updated.ignored;
        }
      }
    }
    if (listScopeVersion === startScopeVersion) clearChecked();
    bulkBanner.value = {
      kind: 'success',
      message: copy.value.categorizedResult(totalCategorized),
    };
    void refreshReviewCount();
    await load();
  } catch (cause) {
    const contextChanged =
      cause instanceof ApiError && (cause.code === 'context_changed' || cause.status === 409);
    const sameScope = listScopeVersion === startScopeVersion;
    if (contextChanged) {
      clearChecked();
      rows.value = [];
      listContextToken.value = undefined;
      void load(false);
    } else if (completedIds.size > 0) {
      void refreshReviewCount();
      if (sameScope) {
        checkedIds.value = new Set(ids.filter((id) => !completedIds.has(id)));
        paginationStale.value = true;
        await load(false, { targetCount: Math.max(60, loadedRowCount), preserveChecked: true });
      } else {
        void load(false);
      }
    }
    const reason =
      !contextChanged && cause instanceof Error ? cause.message : copy.value.categorizeFailed;
    bulkBanner.value = {
      kind: 'error',
      message:
        !contextChanged && completedIds.size > 0
          ? `${copy.value.categorizedResult(totalCategorized)} ${reason}`
          : reason,
    };
  } finally {
    bulkCategorizing.value = false;
  }
}
async function applyBulkCategory(category: string) {
  bulkManualCategory.value = '';
  if (!category) return;
  const targets = rows.value.filter((row) => checkedIds.value.has(row.id));
  if (!targets.length) return;
  bulkBanner.value = null;
  const value = category === '__uncategorized__' ? '' : category;
  for (const row of targets) {
    if (selectedId.value === row.id) intended.category = draftCategory.value = value;
    void queueSave(row, { category: value });
  }
  clearChecked();
}
const accountMap = computed(
  () => new Map(accounts.value.map((account) => [account.id, account.displayName])),
);
const categoryMap = computed(
  () => new Map(categories.value.map((category) => [category.name, category.label])),
);
const hebrewDemoCategories: Record<string, string> = {
  Dining: 'מסעדות',
  Groceries: 'מצרכים',
  Housing: 'דיור',
  Transport: 'תחבורה',
  Travel: 'נסיעות',
  Shopping: 'קניות',
  Health: 'בריאות',
  Subscriptions: 'מנויים',
  Utilities: 'חשבונות',
  Entertainment: 'בידור',
  Education: 'חינוך',
  Personal: 'אישי',
  Gifts: 'מתנות',
  Insurance: 'ביטוח',
  Taxes: 'מסים',
  Pets: 'חיות מחמד',
  Fees: 'עמלות',
  Transfer: 'העברות',
  Income: 'הכנסות',
  Other: 'אחר',
  Clothing: 'לבוש',
};
function categoryLabel(value: string | null) {
  if (!value || value === 'uncategorized') return t('uncategorized');
  const label = categoryMap.value.get(value) ?? value;
  return language.value === 'he' ? (hebrewDemoCategories[label] ?? label) : label;
}
const inspectorBody = ref<HTMLElement | null>(null);
const searchInput = ref<globalThis.HTMLInputElement | null>(null);
function clearSearch() {
  search.value = '';
  searchInput.value?.focus();
}
const hasDateRange = computed(() => !!startDate.value || !!endDate.value);
const searching = computed(() => search.value.trim().length > 0);
const scopeLabel = computed(() => {
  if (hasDateRange.value)
    return [startDate.value, endDate.value]
      .map((value) => (value ? dateLabel(value) : '…'))
      .join(' – ');
  return t('allDates');
});
function monthEnd(value: string) {
  const [year, number] = value.split('-').map(Number) as [number, number];
  return `${value}-${new Date(Date.UTC(year, number, 0)).getUTCDate()}`;
}
function dateLabel(value: string, compact = false) {
  const date = new Date(`${value.slice(0, 10)}T12:00:00`);
  return date.toLocaleDateString(language.value === 'he' ? 'he-IL' : 'en-US', {
    month: 'short',
    day: 'numeric',
    ...(compact && !searching.value && !hasDateRange.value ? {} : { year: 'numeric' as const }),
  });
}
function signedAmount(row: Transaction) {
  const sign = row.chargedAmount < 0 ? '−' : row.chargedAmount > 0 ? '+' : '';
  return `${sign}${formatAmount(row.chargedAmount, row.chargedCurrency)}`;
}
function ownerFields(owner: string) {
  return owner.startsWith('member:')
    ? { expenseOwnerType: 'member' as OwnerType, expenseOwnerMemberId: Number(owner.slice(7)) }
    : { expenseOwnerType: owner as OwnerType, expenseOwnerMemberId: null };
}
function ownerValue(row: Transaction) {
  return row.expenseOwnerType === 'member'
    ? `member:${row.expenseOwnerMemberId ?? ''}`
    : row.expenseOwnerType;
}
function selectRow(row: Transaction) {
  if (row.id === selectedId.value) return;
  // Leaving a row keeps a pending date or note rather than discarding it.
  savePendingDetails();
  selectedId.value = row.id;
  inspectorBody.value?.scrollTo(0, 0);
  // A queued or failed edit stays on screen so Retry and later edits agree with it.
  const failed = displayPatch(autosave.draft(row.id));
  intended.category = draftCategory.value = failed.category ?? row.category ?? '';
  intended.owner = draftOwner.value = failed.owner ?? ownerValue(row);
  intended.included = draftIncluded.value = failed.included ?? !row.ignored;
  draftEffectiveDate.value = failed.effectiveDate ?? row.effectiveDate ?? '';
  draftNote.value = failed.note ?? row.note ?? '';
  saved.value = false;
}
function closeDetails() {
  savePendingDetails();
  const id = selectedId.value;
  selectedId.value = null;
  if (id != null)
    void nextTick(() => document.getElementById(`proto-row-${id}`)?.focus({ preventScroll: true }));
}
async function load(
  append = false,
  options: { targetCount?: number; preserveChecked?: boolean } = {},
) {
  if (append && loading.value) return;
  const pageSize = 60;
  if (append && paginationStale.value) {
    await load(false, { targetCount: rows.value.length + pageSize, preserveChecked: true });
    return;
  }
  const id = ++requestId;
  loading.value = true;
  error.value = '';
  loadFailed.value = false;
  try {
    const baseFilters: Omit<TransactionFilters, 'limit' | 'offset'> = {
      startDate:
        startDate.value ||
        (hasDateRange.value || searching.value ? undefined : `${month.value}-01`),
      endDate:
        endDate.value ||
        (hasDateRange.value || searching.value ? undefined : monthEnd(month.value)),
      search: search.value.trim() || undefined,
      category: filterCategory.value === 'all' ? undefined : filterCategory.value,
      accountId: filterAccount.value === 'all' ? undefined : Number(filterAccount.value),
      needsReview: reviewOnly.value || undefined,
      sortBy: sortBy.value,
      sortOrder: sortOrder.value,
      accountType:
        filterType.value === 'all' ? undefined : (filterType.value as 'bank' | 'credit_card'),
      status: filterStatus.value === 'all' ? undefined : filterStatus.value,
      ignored: filterInclusion.value === 'all' ? undefined : filterInclusion.value === 'ignored',
      minAmount: filterDirection.value === 'income' ? 0.01 : undefined,
      maxAmount: filterDirection.value === 'expense' ? -0.01 : undefined,
      ownerType: filterOwner.value.startsWith('member:')
        ? 'member'
        : filterOwner.value === 'all'
          ? undefined
          : (filterOwner.value as OwnerType),
      ownerMemberId: filterOwner.value.startsWith('member:')
        ? Number(filterOwner.value.slice(7))
        : undefined,
    };
    const targetCount = append
      ? rows.value.length + pageSize
      : Math.max(pageSize, options.targetCount ?? pageSize);
    const seen = new Set(append ? rows.value.map((row) => row.id) : []);
    const collected: Transaction[] = append ? [...rows.value] : [];
    let nextOffset = append ? rows.value.length : 0;
    const previousContextToken = listContextToken.value;
    let batchContextToken = append || options.preserveChecked ? previousContextToken : undefined;
    let lastResult: Awaited<ReturnType<typeof getTransactions>> | null = null;
    let lastAdded = 0;

    while (true) {
      const result = await getTransactions({ ...baseFilters, limit: pageSize, offset: nextOffset });
      if (id !== requestId) return;
      if (result.contextToken && batchContextToken && result.contextToken !== batchContextToken) {
        rows.value = [];
        total.value = 0;
        ledgerTotals.value = null;
        hasMore.value = false;
        selectedId.value = null;
        listContextToken.value = undefined;
        paginationStale.value = false;
        clearChecked();
        loading.value = false;
        void load(false);
        return;
      }
      if (result.contextToken) batchContextToken = result.contextToken;
      lastResult = result;
      const unique = result.transactions.filter((row) => {
        if (seen.has(row.id)) return false;
        seen.add(row.id);
        return true;
      });
      collected.push(...unique);
      lastAdded = unique.length;
      nextOffset += result.transactions.length;
      if (
        append ||
        collected.length >= targetCount ||
        !result.pagination.hasMore ||
        result.transactions.length === 0
      ) {
        break;
      }
    }

    const contextSwitched =
      previousContextToken !== undefined &&
      batchContextToken !== undefined &&
      batchContextToken !== previousContextToken;
    rows.value = collected;
    listContextToken.value = batchContextToken;
    paginationStale.value = false;
    if (contextSwitched) {
      clearChecked();
    } else if (!append && !options.preserveChecked && checkedIds.value.size > 0) {
      const visibleIds = new Set(rows.value.map((row) => row.id));
      const nextChecked = new Set([...checkedIds.value].filter((rowId) => visibleIds.has(rowId)));
      if (nextChecked.size !== checkedIds.value.size) checkedIds.value = nextChecked;
    }
    total.value = lastResult.pagination.total;
    ledgerTotals.value = lastResult.totals ?? null;
    hasMore.value = lastResult.pagination.hasMore && (!append || lastAdded > 0);
    if (!append && !rows.value.some((row) => row.id === selectedId.value)) {
      selectedId.value = null;
      const requested =
        rows.value.find((row) => row.id === requestedTransactionId.value) ??
        (linkedTransaction.value?.id === requestedTransactionId.value
          ? linkedTransaction.value
          : null);
      if (requested) selectRow(requested);
      requestedTransactionId.value = null;
    }
  } catch {
    if (id === requestId && !options.preserveChecked) {
      loadFailed.value = true;
      error.value = t('couldNotLoad');
      // Rows from the previous month or filter must not pass as this one's.
      if (!append) {
        rows.value = [];
        total.value = 0;
        ledgerTotals.value = null;
        hasMore.value = false;
        selectedId.value = null;
      }
    }
  } finally {
    if (id === requestId) loading.value = false;
  }
}
type SavePatch = {
  category?: string;
  owner?: string;
  included?: boolean;
  effectiveDate?: string;
  note?: string;
  resolve?: string;
};
type SaveFailure = { row: Transaction; merchant: string; patch: SavePatch };
function commandPatch(patch: SavePatch): TransactionPatch {
  const fields: TransactionPatch = {};
  if (patch.category !== undefined) fields.category = patch.category || null;
  if (patch.owner !== undefined) {
    const owner = ownerFields(patch.owner);
    fields.owner = { type: owner.expenseOwnerType, memberId: owner.expenseOwnerMemberId };
  }
  if (patch.included !== undefined) fields.ignored = !patch.included;
  if (patch.effectiveDate !== undefined) fields.effectiveDate = patch.effectiveDate || null;
  if (patch.note !== undefined) fields.note = patch.note.trim() || null;
  if (patch.resolve !== undefined) {
    fields.category = patch.resolve;
    fields.reviewed = true;
  }
  return fields;
}
function displayPatch(patch: TransactionPatch): SavePatch {
  return {
    ...(patch.category !== undefined ? { category: patch.category ?? '' } : {}),
    ...(patch.owner
      ? {
          owner:
            patch.owner.type === 'member' ? `member:${patch.owner.memberId}` : patch.owner.type,
        }
      : {}),
    ...(patch.ignored !== undefined ? { included: !patch.ignored } : {}),
    ...(patch.effectiveDate !== undefined ? { effectiveDate: patch.effectiveDate ?? '' } : {}),
    ...(patch.note !== undefined ? { note: patch.note ?? '' } : {}),
    ...(patch.reviewed && patch.category ? { resolve: patch.category } : {}),
  };
}
const autosave = createActivityAutosave({
  submit: saveTransactionCommand,
  newId: () => crypto.randomUUID(),
  classify: (cause) =>
    cause instanceof ApiError && cause.status < 500
      ? {
          kind: cause.code === 'mutation_conflict' ? 'conflict' : 'rejected',
          current: cause.current,
        }
      : { kind: 'unknown' },
  changed: () => {
    saveRevision.value++;
  },
  accepted: (previous, updated, patch) => {
    rows.value = rows.value.map((row) => (row.id === updated.id ? updated : row));
    if (linkedTransaction.value?.id === updated.id) linkedTransaction.value = updated;
    const pending = autosave.draft(updated.id);
    if (selectedId.value === updated.id) {
      if (pending.category === undefined && draftCategory.value === intended.category)
        intended.category = draftCategory.value = updated.category ?? '';
      if (!pending.owner && draftOwner.value === intended.owner)
        intended.owner = draftOwner.value = ownerValue(updated);
      if (pending.ignored === undefined && draftIncluded.value === intended.included)
        intended.included = draftIncluded.value = !updated.ignored;
      if (pending.note === undefined && !noteChanged.value) draftNote.value = updated.note ?? '';
      showSaved();
    }
    if (updated.needsReview !== previous.needsReview) void refreshReviewCount();
    if (
      patch.category !== undefined ||
      patch.ignored !== undefined ||
      patch.reviewed ||
      updated.reportingDate !== previous.reportingDate
    )
      void load();
  },
});
function queueSave(row: Transaction, patch: SavePatch) {
  return autosave.edit(row, commandPatch(patch));
}
function failureFor(rowId: number | null) {
  return saveFailures.value.find((failure) => failure.row.id === rowId);
}
function retrySave(failure: SaveFailure) {
  void autosave.retry(failure.row.id);
}
function saveNote() {
  if (selected.value && noteChanged.value)
    void queueSave(selected.value, { note: draftNote.value.trim() });
}
function savePendingDetails() {
  const row = selected.value;
  if (!row) return;
  const patch: SavePatch = {};
  if (dateChanged.value) patch.effectiveDate = draftEffectiveDate.value;
  if (noteChanged.value) patch.note = draftNote.value.trim();
  if (Object.keys(patch).length > 0) void queueSave(row, patch);
}
const bulkCategoryOptions = computed(() => [
  { value: '', label: copy.value.setCategory, disabled: true },
  { value: '__uncategorized__', label: t('uncategorized') },
  ...categories.value.map((item) => ({ value: item.name, label: categoryLabel(item.name) })),
]);
const categoryOptions = computed(() => [
  { value: '', label: t('uncategorized') },
  ...categories.value.map((item) => ({ value: item.name, label: categoryLabel(item.name) })),
]);
function changeRowCategory(row: Transaction, category: string) {
  selectRow(row);
  intended.category = draftCategory.value = category;
  void queueSave(row, { category });
}
function showSaved() {
  saved.value = true;
  clearTimeout(savedTimer);
  savedTimer = setTimeout(() => (saved.value = false), 2000);
}
function closeFilters(event: KeyboardEvent) {
  if (filterElement.value?.querySelector('[role="combobox"][aria-expanded="true"]')) return;
  event.stopPropagation();
  dismissFilters();
}
function dismissFilters() {
  filterOpen.value = false;
  filterElement.value?.querySelector('button')?.focus();
}
function onKeys(event: KeyboardEvent) {
  // Portaled menus own Escape and arrow keys until they close.
  if (
    event.defaultPrevented ||
    (event.target instanceof HTMLElement && event.target.closest('[role="listbox"]')) ||
    document.querySelector('[role="combobox"][aria-expanded="true"]')
  )
    return;
  if (
    (event.metaKey || event.ctrlKey) &&
    (event.key.toLowerCase() === 'f' || event.code === 'KeyF') &&
    !event.altKey &&
    !event.shiftKey &&
    !document.querySelector('[role="dialog"], [role="alertdialog"]')
  ) {
    event.preventDefault();
    filterOpen.value = false;
    searchInput.value?.focus();
    searchInput.value?.select();
    return;
  }
  if (event.key === 'Escape') {
    if (event.target === searchInput.value && search.value) {
      clearSearch();
      return;
    }
    if (filterOpen.value) {
      filterOpen.value = false;
      return;
    }
    if (selected.value) {
      // Escape cancels: a date or note still being typed must not overwrite the transaction.
      draftEffectiveDate.value = selected.value.effectiveDate ?? '';
      draftNote.value = selected.value.note ?? '';
      closeDetails();
      return;
    }
    if (checkedIds.value.size > 0) {
      clearChecked();
    }
    return;
  }
  if (
    event.target instanceof HTMLElement &&
    event.target.closest('input, select, textarea, button, [contenteditable]')
  )
    return;
  if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
  const index = rows.value.findIndex((row) => row.id === selectedId.value);
  const next = Math.max(
    0,
    Math.min(rows.value.length - 1, index + (event.key === 'ArrowDown' ? 1 : -1)),
  );
  if (rows.value[next]) {
    event.preventDefault();
    selectRow(rows.value[next]);
    document
      .getElementById(`proto-row-${rows.value[next].id}`)
      ?.scrollIntoView({ block: 'nearest' });
  }
}
onMounted(async () => {
  window.addEventListener('keydown', onKeys);
  window.addEventListener('resize', positionFilters);
  try {
    const [accountData, categoryData, memberData] = await Promise.all([
      getAccounts(),
      getCategories(),
      getMembers(),
    ]);
    accounts.value = accountData.accounts;
    categories.value = categoryData.categories;
    members.value = memberData.members.filter((member) => member.isActive);
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : t('couldNotLoad');
  }
  if (requestedTransactionId.value) {
    try {
      const { transaction } = await getTransaction(requestedTransactionId.value);
      linkedTransaction.value = transaction;
      month.value = transaction.reportingDate.slice(0, 7);
    } catch (cause) {
      error.value = cause instanceof Error ? cause.message : t('couldNotLoad');
    }
  }
  await load();
});
onBeforeUnmount(savePendingDetails);
onUnmounted(() => {
  requestId++;
  window.removeEventListener('keydown', onKeys);
  window.removeEventListener('resize', positionFilters);
  clearTimeout(searchTimer);
  clearTimeout(savedTimer);
});
watch(month, () => {
  listScopeVersion += 1;
  paginationStale.value = false;
  savePendingDetails();
  clearChecked();
  startDate.value = endDate.value = '';
  void load();
});
watch(
  [
    filterCategory,
    filterAccount,
    reviewOnly,
    filterOwner,
    filterType,
    filterStatus,
    filterDirection,
    filterInclusion,
    startDate,
    endDate,
    sortBy,
    sortOrder,
  ],
  () => {
    listScopeVersion += 1;
    paginationStale.value = false;
    savePendingDetails();
    clearChecked();
    void load();
  },
);
// Category, owner and inclusion save as soon as they change.
watch([draftCategory, draftOwner, draftIncluded], () => {
  const row = selected.value;
  if (!row) return;
  const patch: SavePatch = {};
  if (draftCategory.value !== intended.category) patch.category = draftCategory.value;
  if (draftOwner.value !== intended.owner) patch.owner = draftOwner.value;
  if (draftIncluded.value !== intended.included) patch.included = draftIncluded.value;
  if (!Object.keys(patch).length) return;
  Object.assign(intended, patch);
  void queueSave(row, patch);
});
watch(search, () => {
  listScopeVersion += 1;
  paginationStale.value = false;
  savePendingDetails();
  clearChecked();
  clearTimeout(searchTimer);
  if (searching.value) searchTimer = setTimeout(() => void load(), 250);
  else void load();
});
</script>

<template>
  <div class="proto-shell embedded" :aria-busy="loading" :dir="language === 'he' ? 'rtl' : 'ltr'">
    <section class="proto-workspace">
      <Teleport defer to="#toolbar-actions"
        ><div class="toolbar-controls">
          <MonthControl v-if="!searching && !hasDateRange" v-model="month" />
          <div v-else class="activity-scope">
            {{ scopeLabel }}
            <button
              v-if="hasDateRange"
              type="button"
              :aria-label="language === 'he' ? 'ניקוי טווח התאריכים' : 'Clear date range'"
              @click="startDate = endDate = ''"
            >
              <X :size="15" />
            </button>
          </div>
          <SelectField
            v-model="filterOwner"
            class="ledger-select"
            :aria-label="t('owner')"
            :options="[
              { value: 'all', label: t('allOwners') },
              { value: 'shared', label: t('together') },
              { value: 'unassigned', label: t('unassigned') },
              ...members.map((member) => ({ value: `member:${member.id}`, label: member.name })),
            ]"
          /></div
      ></Teleport>
      <section
        v-if="!loadFailed"
        class="activity-totals"
        :aria-label="language === 'he' ? 'סכומים בדוחות לפי מטבע' : 'Included totals by currency'"
      >
        <div
          v-for="entry in ledgerTotals?.length ? ledgerTotals : [null]"
          :key="entry?.currency ?? 'unknown'"
          class="activity-total-currency"
        >
          <div>
            <span>{{ copy.income }}</span
            ><strong dir="ltr">{{
              entry && !loading ? formatAmount(entry.income, entry.currency) : '—'
            }}</strong>
          </div>
          <div>
            <span>{{ copy.spending }}</span
            ><strong dir="ltr">{{
              entry && !loading ? formatAmount(entry.expense, entry.currency) : '—'
            }}</strong>
          </div>
          <div>
            <span>{{ t('netCashFlow') }}</span
            ><strong dir="ltr">{{
              entry && !loading
                ? `${entry.income - entry.expense < 0 ? '−' : ''}${formatAmount(entry.income - entry.expense, entry.currency)}`
                : '—'
            }}</strong>
          </div>
        </div>
      </section>
      <div class="proto-toolbar">
        <div ref="filterElement" class="proto-filter-wrap" @keydown.esc="closeFilters">
          <button
            type="button"
            class="proto-filter-button"
            :aria-expanded="filterOpen"
            @click="filterOpen = !filterOpen"
          >
            <SlidersHorizontal :size="17" />{{ copy.filter
            }}<span v-if="activeFilterCount" class="proto-filter-count">{{
              activeFilterCount
            }}</span>
          </button>
          <Transition name="filter-morph">
            <div v-if="filterOpen" class="proto-filter-popover" :style="filterPosition">
              <div class="proto-popover-head">
                <strong>{{ copy.filter }}</strong
                ><button type="button" :aria-label="t('cancel')" @click="dismissFilters">
                  <X :size="16" />
                </button>
              </div>
              <label
                ><span>{{ t('category') }}</span
                ><SelectField
                  v-model="filterCategory"
                  :options="[
                    { value: 'all', label: t('allCategories') },
                    { value: 'uncategorized', label: t('uncategorized') },
                    ...categories.map((item) => ({
                      value: item.name,
                      label: categoryLabel(item.name),
                    })),
                  ]"
              /></label>
              <label
                ><span>{{ t('account') }}</span
                ><SelectField
                  v-model="filterAccount"
                  :options="[
                    { value: 'all', label: t('allAccounts') },
                    ...accounts.map((item) => ({
                      value: String(item.id),
                      label: item.displayName,
                    })),
                  ]"
              /></label>
              <label
                ><span>{{ t('accountType') }}</span
                ><SelectField
                  v-model="filterType"
                  :options="[
                    { value: 'all', label: t('allTypes') },
                    { value: 'bank', label: t('banks') },
                    { value: 'credit_card', label: t('creditCards') },
                  ]"
              /></label>
              <label
                ><span>{{ t('owner') }}</span
                ><SelectField
                  v-model="filterOwner"
                  :options="[
                    { value: 'all', label: t('allOwners') },
                    { value: 'shared', label: t('together') },
                    { value: 'unassigned', label: t('unassigned') },
                    ...members.map((member) => ({
                      value: `member:${member.id}`,
                      label: member.name,
                    })),
                  ]"
              /></label>
              <label
                ><span>{{ t('transactionStatus') }}</span
                ><SelectField
                  v-model="filterStatus"
                  :options="[
                    { value: 'all', label: t('anyStatus') },
                    { value: 'completed', label: t('completed') },
                    { value: 'pending', label: t('pending') },
                  ]"
              /></label>
              <label
                ><span>{{ t('moneyDirection') }}</span
                ><SelectField
                  v-model="filterDirection"
                  :options="[
                    { value: 'all', label: t('inAndOut') },
                    { value: 'expense', label: t('spending') },
                    { value: 'income', label: t('income') },
                  ]"
              /></label>
              <label
                ><span>{{ t('includeInStatistics') }}</span
                ><SelectField
                  v-model="filterInclusion"
                  :options="[
                    { value: 'all', label: t('allActivity') },
                    { value: 'included', label: t('included') },
                    { value: 'ignored', label: t('excluded') },
                  ]"
              /></label>
              <label
                ><span>{{ t('startDate') }}</span
                ><input v-model="startDate" type="date" :max="endDate || undefined"
              /></label>
              <label
                ><span>{{ t('endDate') }}</span
                ><input v-model="endDate" type="date" :min="startDate || undefined"
              /></label>
              <label class="proto-check"
                ><input v-model="reviewOnly" type="checkbox" />{{ t('needsReview') }}</label
              >
              <button type="button" class="proto-clear" @click="clearFilters">
                {{ t('clear') }}
              </button>
            </div>
          </Transition>
        </div>
        <SelectField
          v-model="filterAccount"
          class="activity-quick-filter"
          :aria-label="t('account')"
          :options="[
            { value: 'all', label: t('allAccounts') },
            ...accounts.map((item) => ({ value: String(item.id), label: item.displayName })),
          ]"
        />
        <SelectField
          v-model="filterCategory"
          class="activity-quick-filter"
          :aria-label="t('category')"
          :options="[
            { value: 'all', label: t('allCategories') },
            { value: 'uncategorized', label: t('uncategorized') },
            ...categories.map((item) => ({ value: item.name, label: categoryLabel(item.name) })),
          ]"
        />
        <button
          type="button"
          class="activity-review-filter"
          :aria-pressed="reviewOnly"
          @click="reviewOnly = !reviewOnly"
        >
          <span class="pending-review-dot" />{{ reviewCount }} {{ t('toReview') }}
        </button>
        <div class="proto-search">
          <Search :size="17" />
          <input
            ref="searchInput"
            v-model="search"
            :placeholder="t('searchActivity')"
            :aria-label="t('searchActivity')"
          />
          <button
            v-if="search"
            type="button"
            :aria-label="language === 'he' ? 'ניקוי החיפוש' : 'Clear search'"
            @click="clearSearch"
          >
            <X :size="15" />
          </button>
        </div>
      </div>

      <div class="proto-content">
        <div class="proto-ledger-column">
          <div v-if="loadFailed" class="proto-error" role="alert">
            {{ error }} <button type="button" @click="load()">{{ t('retry') }}</button>
          </div>
          <div
            v-for="failure in otherFailures"
            :key="failure.row.id"
            class="proto-error"
            role="alert"
          >
            <bdi dir="auto">{{ failure.merchant }}</bdi
            >: {{ copy.saveFailed }}
            <button type="button" @click="retrySave(failure)">{{ t('retry') }}</button>
          </div>
          <div
            v-if="bulkBanner"
            class="activity-bulk-banner"
            :class="bulkBanner.kind"
            :role="bulkBanner.kind === 'error' ? 'alert' : 'status'"
          >
            <span>{{ bulkBanner.message }}</span>
            <button
              type="button"
              class="activity-bulk-dismiss"
              :aria-label="t('cancel')"
              @click="bulkBanner = null"
            >
              <X :size="15" />
            </button>
          </div>
          <div class="proto-table-scroll" tabindex="0" :aria-label="t('activity')">
            <table v-if="rows.length || !loadFailed" class="proto-table">
              <colgroup>
                <col class="proto-check-col" />
                <col class="proto-date-col" />
                <col class="proto-merchant-col" />
                <col class="proto-category-col" />
                <col class="proto-amount-col" />
              </colgroup>
              <thead>
                <tr>
                  <th scope="col" class="proto-check-cell">
                    <input
                      type="checkbox"
                      class="proto-row-checkbox"
                      :checked="allVisibleChecked"
                      :indeterminate.prop="someVisibleChecked"
                      :disabled="!rows.length || bulkCategorizing"
                      :aria-label="copy.selectAllRows"
                      @change="toggleAllVisible"
                    />
                  </th>
                  <th
                    scope="col"
                    :aria-sort="
                      sortBy === 'date'
                        ? sortOrder === 'asc'
                          ? 'ascending'
                          : 'descending'
                        : 'none'
                    "
                  >
                    <button class="table-sort" @click="sort('date')">
                      {{ t('date')
                      }}<span v-if="sortBy === 'date'" aria-hidden="true">{{
                        sortOrder === 'asc' ? '↑' : '↓'
                      }}</span>
                    </button>
                  </th>
                  <th
                    scope="col"
                    :aria-sort="
                      sortBy === 'description'
                        ? sortOrder === 'asc'
                          ? 'ascending'
                          : 'descending'
                        : 'none'
                    "
                  >
                    <button class="table-sort" @click="sort('description')">
                      {{ t('description')
                      }}<span v-if="sortBy === 'description'" aria-hidden="true">{{
                        sortOrder === 'asc' ? '↑' : '↓'
                      }}</span>
                    </button>
                  </th>
                  <th scope="col">{{ t('category') }}</th>
                  <th
                    scope="col"
                    :aria-sort="
                      sortBy === 'chargedAmount'
                        ? sortOrder === 'asc'
                          ? 'ascending'
                          : 'descending'
                        : 'none'
                    "
                  >
                    <button class="table-sort" @click="sort('chargedAmount')">
                      {{ t('amount')
                      }}<span v-if="sortBy === 'chargedAmount'" aria-hidden="true">{{
                        sortOrder === 'asc' ? '↑' : '↓'
                      }}</span>
                    </button>
                  </th>
                </tr>
              </thead>
              <tbody>
                <tr
                  v-for="row in rows"
                  :id="`proto-row-${row.id}`"
                  :key="row.id"
                  :class="{ selected: selectedId === row.id, checked: checkedIds.has(row.id) }"
                  :aria-selected="selectedId === row.id"
                  tabindex="0"
                  @click="selectRow(row)"
                  @keydown.enter.self="selectRow(row)"
                  @keydown.space.self.prevent="selectRow(row)"
                >
                  <td class="proto-check-cell" @click.stop>
                    <input
                      type="checkbox"
                      class="proto-row-checkbox"
                      :checked="checkedIds.has(row.id)"
                      :disabled="bulkCategorizing"
                      :aria-label="`${copy.selectRow}: ${normalizeMerchant(row.description)}`"
                      @click.stop="toggleRowCheck(row, $event)"
                    />
                  </td>
                  <td>
                    <span class="ledger-date"
                      ><bdi dir="ltr">{{ dateLabel(row.reportingDate, true) }}</bdi
                      ><span
                        v-if="row.needsReview"
                        class="pending-review-dot"
                        role="img"
                        :aria-label="t('needsReview')"
                    /></span>
                  </td>
                  <td class="proto-merchant">
                    <button
                      type="button"
                      class="proto-row-open"
                      :title="row.note ? `${row.description}\n${row.note}` : row.description"
                      @click.stop="selectRow(row)"
                    >
                      <MerchantMark :description="row.description" /><bdi dir="auto">{{
                        normalizeMerchant(row.description)
                      }}</bdi>
                      <StickyNote
                        v-if="row.note"
                        :size="13"
                        class="proto-note-indicator"
                        :aria-label="copy.note"
                      />
                    </button>
                    <small class="proto-mobile-date"
                      ><bdi dir="ltr">{{ dateLabel(row.reportingDate) }}</bdi></small
                    >
                  </td>
                  <td class="proto-category">
                    <InlineCategory
                      :model-value="
                        autosave.draft(row.id).category ??
                        failureFor(row.id)?.patch.category ??
                        row.category ??
                        ''
                      "
                      :label="`${t('category')}: ${normalizeMerchant(row.description)}`"
                      :options="categoryOptions"
                      @update:model-value="changeRowCategory(row, $event)"
                    />
                  </td>
                  <td
                    class="proto-amount"
                    :class="row.chargedAmount >= 0 ? 'positive' : 'negative'"
                  >
                    <bdi dir="ltr">{{ signedAmount(row) }}</bdi>
                  </td>
                </tr>
              </tbody>
            </table>
            <div v-if="loading && !rows.length" class="proto-empty">
              {{ t('loadingTransactions') }}
            </div>
            <div v-else-if="!loading && !loadFailed && !rows.length" class="proto-empty">
              {{ t('noTransactionsFound') }}
              <button
                v-if="activeFilterCount || searching"
                type="button"
                class="proto-clear"
                @click="
                  clearFilters();
                  clearSearch();
                "
              >
                {{ t('clear') }}
              </button>
            </div>
            <button
              v-if="hasMore"
              type="button"
              class="proto-more"
              :disabled="loading"
              @click="load(true)"
            >
              {{ copy.loadMore }}
            </button>
            <div v-if="!loadFailed" class="activity-table-footer">
              {{ rows.length }} {{ t('of') }} {{ total }} {{ t('transactions') }}
            </div>
          </div>
          <div
            v-if="checkedCount > 0"
            class="activity-selection-bar"
            role="region"
            :aria-label="copy.selectedCount(checkedCount)"
          >
            <div class="activity-selection-summary">
              <strong>{{ copy.selectedCount(checkedCount) }}</strong>
              <button
                v-if="!allVisibleChecked && rows.length > 0"
                :disabled="bulkCategorizing"
                type="button"
                class="activity-selection-link"
                @click="toggleAllVisible"
              >
                {{ copy.selectAll }}
              </button>
            </div>
            <div class="activity-selection-actions">
              <Button
                variant="filled"
                size="sm"
                :disabled="bulkCategorizing"
                @click="categorizeSelectedWithAi"
              >
                <Loader2 v-if="bulkCategorizing" :size="15" class="animate-spin" />
                <Sparkles v-else :size="15" />
                {{ bulkCategorizing ? copy.categorizing : copy.categorizeWithAi }}
              </Button>
              <SelectField
                :model-value="bulkManualCategory"
                class="activity-bulk-category"
                :aria-label="copy.setCategory"
                :disabled="bulkCategorizing"
                :options="bulkCategoryOptions"
                @update:model-value="applyBulkCategory"
              />
              <button
                type="button"
                class="activity-selection-clear"
                :aria-label="copy.clearSelection"
                :disabled="bulkCategorizing"
                @click="clearChecked"
              >
                <X :size="16" />
              </button>
            </div>
          </div>
        </div>

        <Transition name="detail-backdrop">
          <button
            v-if="selected"
            type="button"
            class="proto-backdrop"
            :aria-label="t('cancel')"
            @click="closeDetails"
          />
        </Transition>
        <Transition name="detail-panel">
          <aside
            v-if="selected"
            class="proto-inspector workspace-surface"
            :aria-label="copy.details"
          >
            <div class="proto-inspector-head">
              <h2 class="sr-only">{{ copy.details }}</h2>
              <button type="button" :aria-label="t('cancel')" @click="closeDetails">
                <X :size="18" />
              </button>
            </div>
            <div ref="inspectorBody" class="proto-inspector-content">
              <h3>
                <MerchantMark :description="selected.description" /><bdi dir="auto">{{
                  normalizeMerchant(selected.description)
                }}</bdi>
              </h3>
              <strong
                class="proto-detail-amount"
                :class="selected.chargedAmount >= 0 ? 'positive' : 'negative'"
                ><bdi dir="ltr">{{ signedAmount(selected) }}</bdi></strong
              >
              <p class="proto-detail-meta">
                <bdi dir="ltr">{{ dateLabel(selected.reportingDate) }}</bdi>
              </p>
              <p v-if="selected.needsReview" class="proto-review">
                {{ selected.reviewReason || t('needsReview') }}
              </p>
              <dl
                v-if="
                  selected.status !== 'completed' ||
                  selected.installmentTotal ||
                  selected.originalCurrency !== selected.chargedCurrency
                "
                class="transaction-facts"
              >
                <div v-if="selected.status !== 'completed'">
                  <dt>{{ t('status') }}</dt>
                  <dd>{{ t('pending') }}</dd>
                </div>
                <div v-if="selected.installmentTotal">
                  <dt>{{ t('installment') }}</dt>
                  <dd>
                    {{ selected.installmentNumber }} {{ t('of') }} {{ selected.installmentTotal }}
                  </dd>
                </div>
                <div v-if="selected.originalCurrency !== selected.chargedCurrency">
                  <dt>{{ t('originalAmount') }}</dt>
                  <dd dir="ltr">
                    {{ formatAmount(selected.originalAmount, selected.originalCurrency) }}
                  </dd>
                </div>
              </dl>
              <div class="proto-fields">
                <div class="activity-fact">
                  <span>{{ t('account') }}</span
                  ><span>{{ accountMap.get(selected.accountId) ?? copy.account }}</span>
                </div>
                <label
                  ><span>{{ t('category') }}</span
                  ><SelectField
                    v-model="draftCategory"
                    :options="[
                      { value: '', label: t('uncategorized') },
                      ...categories.map((item) => ({
                        value: item.name,
                        label: categoryLabel(item.name),
                      })),
                    ]"
                /></label>
                <div class="proto-more-details">
                  <div class="proto-secondary-fields">
                    <label
                      ><span>{{ t('owner') }}</span
                      ><SelectField
                        v-model="draftOwner"
                        :options="[
                          { value: 'shared', label: t('together') },
                          { value: 'unassigned', label: t('unassigned') },
                          ...members.map((item) => ({
                            value: `member:${item.id}`,
                            label: item.name,
                          })),
                        ]"
                    /></label>

                    <label class="proto-note-field"
                      ><span>{{ copy.note }}</span
                      ><textarea
                        v-model="draftNote"
                        rows="3"
                        maxlength="500"
                        :placeholder="copy.notePlaceholder"
                        @blur="saveNote"
                        @keydown.meta.enter.prevent="saveNote"
                        @keydown.ctrl.enter.prevent="saveNote"
                      />
                    </label>

                    <label v-if="selected.memo"
                      ><span>{{ copy.bankMemo }}</span
                      ><textarea :value="selected.memo" rows="2" readonly />
                    </label>
                  </div>
                  <div class="activity-fact">
                    <span>{{ t('bankDate') }}</span
                    ><bdi dir="ltr">{{ dateLabel(selected.date) }}</bdi>
                  </div>
                  <label
                    ><span>{{ t('effectiveDate') }}</span
                    ><input v-model="draftEffectiveDate" type="date"
                  /></label>
                  <Button
                    v-if="draftEffectiveDate"
                    variant="link"
                    class="justify-start"
                    @click="draftEffectiveDate = ''"
                    >{{ language === 'he' ? 'שימוש בתאריך הבנק' : 'Use bank date' }}</Button
                  >
                </div>
                <label class="proto-include"
                  ><span>{{ t('includeInStatistics') }}</span
                  ><Switch v-model="draftIncluded" :aria-label="t('includeInStatistics')"
                /></label>
              </div>
              <details class="activity-original">
                <summary>{{ t('description') }}</summary>
                <p>
                  <bdi dir="auto">{{ selected.description }}</bdi>
                </p>
              </details>
              <p v-if="selectedFailure" class="proto-error" role="alert">
                {{ copy.saveFailed }}
                <button type="button" @click="retrySave(selectedFailure)">{{ t('retry') }}</button>
              </p>
              <p v-if="saved" class="proto-saved" role="status">{{ copy.saved }}</p>
            </div>
            <div
              v-if="selected.needsReview || dateChanged || noteChanged"
              class="proto-inspector-actions"
            >
              <Button
                v-if="selected.needsReview"
                variant="filled"
                class="w-full"
                :class="{ 'mb-2': dateChanged || noteChanged }"
                :disabled="saving || !draftCategory || draftCategory === 'uncategorized'"
                @click="confirmReview"
                >{{ language === 'he' ? 'אישור התנועה' : 'Confirm review' }}</Button
              >
              <button
                v-if="dateChanged || noteChanged"
                type="button"
                class="proto-save"
                :disabled="saving"
                @click="savePendingDetails"
              >
                {{ saving ? copy.saving : copy.save }}
              </button>
            </div>
          </aside>
        </Transition>
      </div>
    </section>
  </div>
</template>

<style scoped>
.proto-shell {
  display: flex;
  position: relative;
  width: 100%;
  height: 100dvh;
  min-width: 0;
  overflow: hidden;
  color: var(--text-primary);
  background: var(--bg-primary);
  font-family: var(--font-ui);
  font-size: 14px;
}
.proto-shell.embedded {
  height: 100%;
  min-height: 0;
}
.proto-workspace {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
}
.proto-toolbar {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 12px;
  padding: var(--panel-gap) var(--content-gutter);
  flex-shrink: 0;
}
.activity-scope {
  display: flex;
  align-items: center;
  gap: 6px;
  padding-inline: 10px;
  color: var(--text-secondary);
  font-size: 13px;
}
.activity-scope button,
.proto-search button {
  display: grid;
  place-items: center;
  flex: none;
  width: 28px;
  height: 28px;
  margin-inline-end: -8px;
  border-radius: 6px;
}
.activity-scope button:hover,
.proto-search button:hover {
  background: var(--bg-tertiary);
  color: var(--text-primary);
}
.proto-popover-head button,
.proto-inspector-head button {
  display: grid;
  place-items: center;
  width: 36px;
  height: 36px;
  border: 0;
  border-radius: 7px;
  color: var(--text-secondary);
  background: transparent;
}
.proto-popover-head button:hover,
.proto-inspector-head button:hover {
  background: var(--row-hover);
}
.proto-search {
  order: -3;
  display: flex;
  flex: 1 1 220px;
  gap: 9px;
  align-items: center;
  min-width: 160px;
  height: 36px;
  padding: 0 12px;
  border: 1px solid var(--separator);
  border-radius: var(--control-radius);
  background: var(--surface-muted);
  color: var(--text-secondary);
}
.proto-search input {
  width: 100%;
  min-width: 0;
  background: transparent;
  border: 0;
  outline: 0;
  color: var(--text-primary);
  font-size: 13px;
}
.proto-search:focus-within {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}
:deep(.activity-quick-filter) {
  order: -2;
  max-width: 180px;
  flex: 0 1 160px;
}
.activity-review-filter {
  order: -1;
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 36px;
  padding: 0 13px;
  border-radius: var(--control-radius);
  background: var(--selection);
  color: var(--accent);
  font-size: 13px;
}
.activity-review-filter:hover {
  background: var(--accent-15);
}
.activity-review-filter[aria-pressed='true'] {
  outline: 1px solid var(--accent);
  outline-offset: -1px;
}
.proto-filter-wrap {
  position: relative;
}
.proto-filter-button {
  display: flex;
  gap: 8px;
  align-items: center;
  height: 36px;
  padding: 0 12px;
  border: 1px solid var(--separator);
  border-radius: var(--control-radius);
  background: var(--surface-muted);
  color: var(--text-primary);
  font-size: 13px;
  font-weight: 400;
}
.proto-filter-button:hover,
.proto-filter-button[aria-expanded='true'] {
  background: var(--surface);
  border-color: var(--text-tertiary);
}
.proto-filter-count {
  font-size: 11px;
  color: var(--accent);
}
.proto-filter-popover {
  position: absolute;
  z-index: 12;
  inset-block-start: 44px;
  inset-inline-end: 0;
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 14px;
  padding: 18px;
  width: 360px;
  max-width: calc(100vw - 32px);
  max-height: calc(100dvh - 170px);
  overflow: auto;
  border: 1px solid var(--separator);
  border-radius: 10px;
  background: var(--surface-overlay);
  box-shadow: var(--shadow-lg);
}
.proto-popover-head {
  grid-column: 1/-1;
  display: flex;
  align-items: center;
  justify-content: space-between;
}
.proto-filter-popover label {
  display: grid;
  gap: 6px;
  font-size: 12px;
  color: var(--text-secondary);
}
.proto-filter-popover input:not([type='checkbox']) {
  height: 36px;
  width: 100%;
  min-width: 0;
  padding: 6px 10px;
  border: 1px solid var(--separator);
  border-radius: var(--control-radius);
  background: var(--surface-muted);
  color: var(--text-primary);
  font-size: 13px;
}
.proto-filter-popover .proto-check {
  display: flex;
  gap: 8px;
  align-items: center;
}
.proto-clear {
  color: var(--accent);
  background: transparent;
  font-size: 13px;
}
.activity-totals {
  max-height: 25vh;
  overflow-y: auto;
  padding: var(--panel-padding) var(--content-gutter) 0;
  flex-shrink: 0;
}
.activity-total-currency {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 20px;
}
.activity-total-currency + .activity-total-currency {
  margin-top: 16px;
}
.activity-total-currency > div {
  display: flex;
  align-items: flex-start;
  flex-direction: column;
  gap: 4px;
  padding-inline-end: 16px;
  border-inline-end: 1px solid var(--separator);
}
.activity-total-currency > div:last-child {
  border: 0;
}
.activity-total-currency span {
  color: var(--text-secondary);
  font-size: 12px;
}
.activity-total-currency strong {
  white-space: nowrap;
  font-size: clamp(24px, 2vw, 30px);
  font-weight: 600;
  letter-spacing: -0.025em;
  font-variant-numeric: tabular-nums;
}
.proto-content {
  display: flex;
  flex: 1;
  gap: 20px;
  align-items: flex-start;
  position: relative;
  min-height: 0;
  padding: 0 var(--content-gutter) 20px;
}
.proto-ledger-column {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
  max-height: 100%;
}
.proto-error {
  margin: 0 0 14px;
  padding: 12px 14px;
  border: 1px solid var(--separator);
  border-radius: var(--control-radius);
  background: var(--surface);
  color: var(--destructive);
  font-size: 13px;
}
.proto-error button {
  min-height: 36px;
  color: var(--accent);
  margin-inline-start: 8px;
}
.proto-table-scroll {
  min-height: 0;
  overflow: auto;
  border: 1px solid var(--separator);
  border-radius: var(--panel-radius);
  background: var(--surface);
  scroll-padding-block: 44px;
}
.proto-table {
  width: 100%;
  min-width: 630px;
  table-layout: fixed;
  border-collapse: collapse;
}
.proto-check-col {
  width: 42px;
}
.proto-check-cell {
  padding-inline: 12px 4px !important;
  text-align: center !important;
}
.proto-row-checkbox {
  width: 16px;
  height: 16px;
  accent-color: var(--accent);
  cursor: pointer;
  vertical-align: middle;
}
.proto-table tr.checked:not(.selected) {
  background: color-mix(in srgb, var(--accent) 8%, transparent);
}
.proto-table tr.checked:not(.selected):hover {
  background: color-mix(in srgb, var(--accent) 13%, transparent);
}
.proto-note-indicator {
  flex-shrink: 0;
  color: var(--text-secondary);
}
.activity-selection-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 10px;
  margin-bottom: 10px;
  padding: 8px 12px;
  border: 1px solid color-mix(in srgb, var(--accent) 30%, var(--separator));
  border-radius: 10px;
  background: color-mix(in srgb, var(--accent) 7%, var(--surface));
}
.activity-selection-summary {
  display: flex;
  align-items: center;
  gap: 10px;
  font-size: 13px;
}
.activity-selection-link {
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--accent);
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
}
.activity-selection-link:hover {
  text-decoration: underline;
}
.activity-selection-actions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}
:deep(.activity-bulk-category) {
  width: 168px;
}
.activity-selection-clear,
.activity-bulk-dismiss {
  display: grid;
  place-items: center;
  width: 30px;
  height: 30px;
  border: 0;
  border-radius: 7px;
  background: transparent;
  color: var(--text-secondary);
  cursor: pointer;
}
.activity-selection-clear:hover,
.activity-bulk-dismiss:hover {
  background: var(--row-hover);
  color: var(--text-primary);
}
.activity-bulk-banner {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin-top: 10px;
  padding: 8px 12px;
  border: 1px solid var(--separator);
  border-radius: 10px;
  background: var(--surface);
  font-size: 13px;
}
.activity-bulk-banner.success {
  border-color: color-mix(in srgb, var(--success) 35%, var(--separator));
  color: var(--success);
}
.activity-bulk-banner.error {
  border-color: color-mix(in srgb, var(--destructive) 35%, var(--separator));
  color: var(--destructive);
}
.proto-note-field textarea {
  resize: vertical;
  min-height: 68px;
  font-size: 13px;
  line-height: 1.45;
}
.proto-date-col {
  width: 110px;
}
.proto-merchant-col {
  width: 36%;
}
.proto-amount-col {
  width: 145px;
}
.proto-table th {
  position: sticky;
  top: 0;
  z-index: 1;
  height: 42px;
  padding: 0 16px;
  border-bottom: 1px solid var(--separator);
  background: var(--surface-muted);
  color: var(--text-secondary);
  text-align: start;
  font-size: 12px;
  font-weight: 500;
}
.proto-table th:last-child {
  text-align: end;
}
.proto-table td {
  height: 44px;
  padding: 0 16px;
  border-bottom: 1px solid color-mix(in srgb, var(--separator) 55%, transparent);
  color: var(--text-primary);
  font-size: 14px;
}
.proto-table tbody tr {
  cursor: pointer;
  transition: background-color 110ms ease-out;
}
.proto-table tr:hover {
  background: var(--row-hover);
}
.proto-table tr.selected,
.proto-table tr.selected:hover {
  background: var(--selection);
}
.proto-table tbody tr:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: -2px;
}
.ledger-date {
  display: inline-flex;
  align-items: center;
  gap: 10px;
  color: var(--text-secondary);
  white-space: nowrap;
  font-size: 12px;
}
.proto-row-open {
  display: flex;
  gap: 9px;
  align-items: center;
  width: 100%;
  min-width: 0;
  padding: 0;
  text-align: start;
  font-size: 14px;
  font-weight: 400;
  color: var(--text-primary);
  background: none;
}
.proto-row-open bdi {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.proto-mobile-date {
  display: none;
}
.proto-table .proto-category {
  padding-inline: 4px;
}
.proto-amount {
  text-align: end !important;
  white-space: nowrap;
  font-weight: 450;
  font-variant-numeric: tabular-nums;
}
.positive {
  color: var(--success) !important;
}
.negative {
  color: var(--text-primary) !important;
}
.proto-empty {
  padding: 40px 20px;
  color: var(--text-secondary);
  text-align: center;
}
.proto-empty .proto-clear {
  display: block;
  margin: 12px auto 0;
}
.proto-more {
  display: block;
  margin: 14px auto;
  padding: 0 12px;
  background: var(--surface-muted);
  color: var(--accent);
}
.activity-table-footer {
  padding: 11px 16px;
  color: var(--text-secondary);
  font-size: 12px;
  border-top: 1px solid var(--separator);
  background: var(--surface-muted);
}
.proto-inspector {
  position: relative;
  display: flex;
  flex: 0 0 344px;
  flex-direction: column;
  min-width: 0;
  max-height: 100%;
  overflow: hidden;
}
.proto-inspector-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  min-height: 42px;
  padding: 8px 14px 0 20px;
}
.proto-inspector-head h2 {
  font-size: 12px;
  font-weight: 400;
  color: var(--text-secondary);
}
.proto-inspector-content {
  padding: var(--panel-padding);
  min-height: 0;
  overflow-y: auto;
  overscroll-behavior: contain;
  scroll-padding-block: 16px;
}
.proto-inspector-content h3 {
  display: flex;
  align-items: center;
  gap: 9px;
  margin: 0 0 14px;
  font-size: 17px;
  line-height: 1.4;
  font-weight: 600;
  overflow-wrap: anywhere;
}
.proto-inspector-content h3 bdi {
  min-width: 0;
}
.proto-detail-amount {
  display: block;
  font-size: 30px;
  letter-spacing: -0.025em;
  line-height: 1.2;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}
.proto-detail-meta {
  margin: 8px 0 14px;
  color: var(--text-secondary);
  font-size: 12px;
}
.proto-review {
  display: flex;
  align-items: start;
  gap: 8px;
  margin: 0 0 20px;
  color: var(--text-secondary);
  font-size: 12px;
}
.proto-review:before {
  content: '';
  flex: 0 0 6px;
  width: 6px;
  height: 6px;
  margin-top: 6px;
  border-radius: 50%;
  background: var(--accent);
}
.proto-fields {
  display: grid;
  gap: 14px;
  padding-block-start: 16px;
  border-block-start: 1px solid var(--separator);
}
.proto-fields label {
  display: grid;
  gap: 6px;
  color: var(--text-secondary);
  font-size: 12px;
}
.proto-fields :deep(.ui-select-trigger) {
  color: var(--text-primary);
  font-size: 13px;
  font-weight: 400;
}
.proto-secondary-fields {
  display: grid;
  gap: 14px;
}
.proto-fields label.proto-include {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 10px;
  margin-block: 2px;
  padding-block: 14px;
  border-block: 1px solid var(--separator);
  color: var(--text-primary);
}
.proto-fields input:not([type='checkbox']),
.proto-fields textarea {
  width: 100%;
  min-width: 0;
  height: 36px;
  padding: 6px 10px;
  border: 1px solid var(--separator);
  border-radius: var(--control-radius);
  background: var(--surface-muted);
  color: var(--text-primary);
  font: inherit;
}
.proto-fields textarea {
  height: auto;
}
.proto-fields small {
  font-weight: 400;
}
.transaction-facts {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 14px;
  padding-block: 14px;
  border-block: 1px solid var(--separator);
  margin-block: 16px;
  font-size: 12px;
}
.transaction-facts dt {
  color: var(--text-secondary);
}
.transaction-facts dd {
  margin: 4px 0 0;
}
.activity-original {
  margin-top: 16px;
  padding-top: 12px;
  border-top: 1px solid var(--separator);
  font-size: 12px;
}
.activity-original summary {
  color: var(--text-secondary);
  cursor: pointer;
}
.activity-original p {
  margin: 8px 0 0;
  overflow-wrap: anywhere;
}
.proto-saved {
  margin-block-start: 12px;
  color: var(--success);
  font-size: 12px;
}
.proto-inspector-actions {
  flex: none;
  padding: 12px 20px 16px;
  border-top: 1px solid var(--separator);
}
.proto-save {
  min-height: 36px;
  width: 100%;
  border-radius: var(--control-radius);
  background: var(--accent);
  color: var(--primary-foreground);
  font-size: 13px;
}
.proto-save:disabled {
  opacity: 0.5;
}
.proto-backdrop {
  display: none;
}
@media (max-width: 1250px) {
  .activity-total-currency strong {
    font-size: 21px;
  }
}
@media (max-width: 1120px) {
  .proto-backdrop {
    display: block;
    position: absolute;
    z-index: 3;
    inset: 0;
    border: 0;
    background: #0004;
  }
  .proto-inspector {
    position: absolute;
    inset-inline-end: 24px;
    inset-block: 0 24px;
    z-index: 4;
    width: 344px;
    box-shadow: var(--shadow-lg);
  }
  .proto-content {
    gap: 0;
  }
}
@media (max-width: 640px) {
  .proto-toolbar {
    padding: 16px;
    gap: 8px;
  }
  .proto-search {
    flex-basis: 100%;
  }
  :deep(.activity-quick-filter) {
    flex: 1;
    max-width: none;
  }
  .proto-content {
    padding: 0 16px 16px;
  }
  .activity-totals {
    padding: 18px 16px 0;
  }
  .activity-total-currency {
    gap: 8px;
  }
  .activity-total-currency span {
    font-size: 11px;
  }
  .activity-total-currency strong {
    white-space: normal;
    overflow-wrap: anywhere;
    font-size: 18px;
  }
  .proto-inspector {
    inset-inline: 16px;
    inset-block-end: 16px;
    width: auto;
  }
}

.proto-inspector-head {
  position: absolute;
  inset-block-start: 8px;
  inset-inline-end: 10px;
  background: var(--surface);
  border-radius: var(--control-radius);
  z-index: 1;
  padding: 0;
  min-height: 0;
}
.proto-inspector-head h2 {
  margin: 0;
}
.proto-inspector-content h3 {
  padding-inline-end: 28px;
}
.activity-fact {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  font-size: 13px;
  min-height: 30px;
}
.activity-fact > span:first-child {
  color: var(--text-secondary);
  font-size: 12px;
}
.proto-fields > label,
.proto-secondary-fields > label:not(.proto-include):not(:has(textarea)),
.proto-more-details > label:not(.proto-include) {
  display: grid;
  grid-template-columns: 80px minmax(0, 1fr);
  align-items: center;
  gap: 10px;
}
.proto-fields :deep(.ui-select-trigger) {
  border-color: transparent;
  background: transparent;
  padding-inline: 0;
}
.proto-fields :deep(.ui-select-trigger[data-state='open']) {
  border-color: var(--accent);
  background: var(--surface-muted);
}
.proto-more-details {
  display: grid;
  gap: 10px;
}
.proto-secondary-fields {
  gap: 8px;
}
.proto-fields {
  gap: 8px;
}
.proto-fields label.proto-include {
  margin-block-start: 8px;
}
.proto-fields small {
  grid-column: 1/-1;
}

.activity-table-footer {
  position: sticky;
  bottom: 0;
}
.activity-original {
  border-top: 0;
  padding-top: 0;
}
</style>
