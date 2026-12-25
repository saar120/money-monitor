<script setup lang="ts">
import { useFormOperation } from '@/composables/useFormOperation';
import { ref, computed, onMounted, watch, watchEffect, onScopeDispose } from 'vue';
import { useRoute } from 'vue-router';
import { ToggleGroupRoot, ToggleGroupItem } from 'reka-ui';
import {
  getBudgetProgress,
  getCategories,
  createBudget,
  updateBudget as updateBudgetApi,
  deleteBudget as deleteBudgetApi,
  type Budget,
  type BudgetProgress,
  type Category,
} from '../api/client';
import ConfirmAction from './ConfirmAction.vue';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { Switch } from '@/components/ui/switch';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { formatCurrency, buildCategoryMap, DEFAULT_CATEGORY_COLOR } from '@/lib/format';
import { Plus, Pencil, Trash2, Wallet, Search, Check } from 'lucide-vue-next';
import { isValidMonth } from '@/lib/month';
import { language, t } from '@/lib/language';
import CategoryMark from './CategoryMark.vue';
import BudgetTransactions from './BudgetTransactions.vue';
import MonthControl from './MonthControl.vue';

// ── State ──

const progressData = ref<BudgetProgress[]>([]);
const route = useRoute();
const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jerusalem' });
const selectedMonth = ref(isValidMonth(route.query.month) ? route.query.month : today.slice(0, 7));
const expandedBudgetId = ref<number | null>(null);
const categories = ref<Category[]>([]);
const loading = ref(false);
const error = ref('');
const loadFailed = ref(false);
let requestId = 0;
onScopeDispose(() => {
  requestId++;
});
const activePeriod = ref<'monthly' | 'yearly'>('monthly');

// Dialog state
const showDialog = ref(false);
const editingBudget = ref<Budget | null>(null);
const budgetOperation = useFormOperation();
const saving = budgetOperation.pending;

// Form state
const formName = ref('');
const formAmount = ref<number | string>('');
const formPeriod = ref<'monthly' | 'yearly'>('monthly');
const formAlertThreshold = ref(80);
const formAlertEnabled = ref(true);
const formColor = ref('#007AFF');
const formCategoryNames = ref<string[]>([]);

const categorySearch = ref('');

const categoryMap = computed(() => buildCategoryMap(categories.value));

const nonIgnoredCategories = computed(() => categories.value.filter((c) => !c.ignoredFromStats));

const filteredCategories = computed(() => {
  const q = categorySearch.value.toLowerCase();
  if (!q) return nonIgnoredCategories.value;
  return nonIgnoredCategories.value.filter(
    (c) => c.label.toLowerCase().includes(q) || c.name.toLowerCase().includes(q),
  );
});

const TOGGLE_ITEM_CLASS =
  'px-3 py-1 text-[12px] font-medium rounded-md transition-colors duration-150 data-[state=on]:bg-bg-primary data-[state=on]:text-text-primary data-[state=on]:shadow-[var(--shadow-sm)] data-[state=off]:text-text-secondary data-[state=off]:hover:text-text-primary';

const COLOR_SWATCHES = [
  '#007AFF',
  '#5856D6',
  '#AF52DE',
  '#FF2D55',
  '#FF3B30',
  '#FF9500',
  '#FFCC00',
  '#34C759',
  '#00C7BE',
  '#30B0C7',
  '#64D2FF',
  '#AC8E68',
];

// ── Data loading ──

async function loadData() {
  const id = ++requestId;
  loading.value = true;
  error.value = '';
  loadFailed.value = false;
  try {
    const [progressRes, catRes] = await Promise.all([
      getBudgetProgress(false, `${selectedMonth.value}-01`),
      getCategories(),
    ]);
    if (id !== requestId) return;
    progressData.value = progressRes.progress;
    categories.value = catRes.categories;
  } catch {
    if (id === requestId) {
      loadFailed.value = true;
      error.value = t('couldNotLoad');
    }
  } finally {
    if (id === requestId) loading.value = false;
  }
}

onMounted(loadData);
watch(selectedMonth, () => {
  expandedBudgetId.value = null;
  progressData.value = [];
  void loadData();
});

// ── Computed ──

const monthlyBudgets = computed(() =>
  progressData.value.filter((p) => p.budget.period === 'monthly'),
);
const yearlyBudgets = computed(() =>
  progressData.value.filter((p) => p.budget.period === 'yearly'),
);
const hasBothPeriods = computed(
  () => monthlyBudgets.value.length > 0 && yearlyBudgets.value.length > 0,
);

// Auto-select the period that has budgets if only one exists
watchEffect(() => {
  if (monthlyBudgets.value.length === 0 && yearlyBudgets.value.length > 0)
    activePeriod.value = 'yearly';
  else if (yearlyBudgets.value.length === 0 && monthlyBudgets.value.length > 0)
    activePeriod.value = 'monthly';
});

const isMonthly = computed(() => activePeriod.value === 'monthly');
const activeBudgets = computed(() =>
  isMonthly.value ? monthlyBudgets.value : yearlyBudgets.value,
);

// Summary for active period
const activeTotal = computed(() => activeBudgets.value.reduce((s, p) => s + p.budget.amount, 0));
const activeSpent = computed(() => activeBudgets.value.reduce((s, p) => s + p.spent, 0));
const activePct = computed(() =>
  activeTotal.value > 0 ? Math.round((activeSpent.value / activeTotal.value) * 100) : 0,
);
const activeRemaining = computed(() => Math.max(activeTotal.value - activeSpent.value, 0));

const alertCount = computed(
  () => activeBudgets.value.filter((p) => p.isAlertTriggered || p.isOverBudget).length,
);

// ── Dialog ──

const formError = ref('');
const canSave = computed(
  () =>
    !saving.value &&
    !!formName.value.trim() &&
    formName.value.trim().length <= 100 &&
    Number.isFinite(Number(formAmount.value)) &&
    Number(formAmount.value) > 0 &&
    formCategoryNames.value.length > 0 &&
    (!formAlertEnabled.value ||
      (Number.isInteger(formAlertThreshold.value) &&
        formAlertThreshold.value >= 0 &&
        formAlertThreshold.value <= 100)),
);
function openCreate() {
  if (saving.value || deleting.value) return;
  formError.value = '';
  editingBudget.value = null;
  formName.value = '';
  formAmount.value = '';
  formPeriod.value = 'monthly';
  formAlertThreshold.value = 80;
  formAlertEnabled.value = true;
  formColor.value = '#007AFF';
  formCategoryNames.value = [];
  categorySearch.value = '';
  showDialog.value = true;
}

function openEdit(budget: Budget) {
  if (saving.value || deleting.value) return;
  formError.value = '';
  editingBudget.value = budget;
  formName.value = budget.name;
  formAmount.value = budget.amount;
  formPeriod.value = budget.period;
  formAlertThreshold.value = budget.alertThreshold;
  formAlertEnabled.value = budget.alertEnabled;
  formColor.value = budget.color ?? '#007AFF';
  formCategoryNames.value = [...budget.categoryNames];
  categorySearch.value = '';
  showDialog.value = true;
}

function toggleCategory(name: string) {
  const idx = formCategoryNames.value.indexOf(name);
  if (idx >= 0) {
    formCategoryNames.value.splice(idx, 1);
  } else {
    formCategoryNames.value.push(name);
  }
}

async function saveBudget() {
  const amount = Number(formAmount.value);
  if (!canSave.value) return;
  formError.value = '';
  const target = editingBudget.value?.id;
  const outcome = await budgetOperation.run(
    target ?? 'new',
    {
      name: formName.value.trim(),
      amount,
      period: formPeriod.value,
      categoryNames: [...formCategoryNames.value],
      alertThreshold: formAlertEnabled.value
        ? formAlertThreshold.value
        : (editingBudget.value?.alertThreshold ?? 80),
      alertEnabled: formAlertEnabled.value,
      color: formColor.value,
    },
    (draft) => (target ? updateBudgetApi(target, draft) : createBudget(draft)),
  );
  if (outcome.status === 'accepted') {
    showDialog.value = false;
    void loadData();
  } else if (outcome.status === 'failed')
    formError.value =
      language.value === 'he'
        ? 'לא ניתן לשמור את התקציב. נסו שוב.'
        : 'Could not save the budget. Try again.';
}

const deleteOpen = ref(false);
const deleteTarget = ref<{ id: number; name: string } | null>(null);
const deleting = ref(false);
function askDelete(id: number, name: string) {
  if (saving.value || deleting.value) return;
  deleteTarget.value = { id, name };
  error.value = '';
  deleteOpen.value = true;
}
async function removeBudget() {
  if (!deleteTarget.value || deleting.value) return;
  deleting.value = true;
  const { id } = deleteTarget.value;
  try {
    await deleteBudgetApi(id);
    deleteOpen.value = false;
    await loadData();
  } catch (e: unknown) {
    error.value = e instanceof Error ? e.message : 'Failed to delete budget';
  } finally {
    deleting.value = false;
  }
}

// ── Progress color ──

function setActivePeriod(v: unknown) {
  if (v === 'monthly' || v === 'yearly') activePeriod.value = v;
}

// Skip the category line when it would only repeat the budget's own name.
function budgetCategories(p: BudgetProgress) {
  const labels = p.budget.categoryNames.map((n) => categoryMap.value.get(n)?.label ?? n);
  return labels.length === 1 && labels[0] === p.budget.name ? '' : labels.join(', ');
}
const budgetColor = (p: BudgetProgress) =>
  p.budget.color ??
  categoryMap.value.get(p.budget.categoryNames[0] ?? '')?.color ??
  'var(--accent)';
function progressColor(percentage: number, neutral = false): string {
  if (percentage >= 100) return 'var(--destructive)';
  if (percentage >= 80) return 'var(--warning)';
  return neutral ? 'var(--text-primary)' : 'var(--success)';
}
</script>

<template>
  <div class="budget-page flex flex-col h-full min-h-0">
    <Teleport to="#toolbar-actions">
      <div class="flex min-w-0 max-w-full flex-wrap items-center gap-2">
        <MonthControl v-model="selectedMonth" :max-month="today.slice(0, 7)" />
        <!-- Period picker — only if both types exist -->
        <ToggleGroupRoot
          v-if="hasBothPeriods"
          type="single"
          :model-value="activePeriod"
          class="inline-flex rounded-lg bg-bg-tertiary p-0.5"
          @update:model-value="setActivePeriod"
        >
          <ToggleGroupItem value="monthly" :class="TOGGLE_ITEM_CLASS">{{
            t('monthly')
          }}</ToggleGroupItem>
          <ToggleGroupItem value="yearly" :class="TOGGLE_ITEM_CLASS">{{
            t('yearly')
          }}</ToggleGroupItem>
        </ToggleGroupRoot>
        <Button size="sm" @click="openCreate">
          <Plus class="h-4 w-4 mr-1" />
          {{ t('newBudget') }}
        </Button>
      </div>
    </Teleport>

    <p v-if="error" class="ledger-notice" role="alert">
      {{ error }}
      <button v-if="loadFailed" @click="loadData">{{ t('retry') }}</button>
    </p>

    <!-- Loading -->
    <div v-if="loading && progressData.length === 0" class="space-y-5">
      <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <Skeleton class="h-[72px] rounded-xl" />
        <Skeleton class="h-[72px] rounded-xl" />
        <Skeleton class="h-[72px] rounded-xl" />
      </div>
      <Skeleton class="h-[200px] rounded-xl" />
    </div>

    <!-- Empty state -->
    <div
      v-else-if="progressData.length === 0 && !loading && !loadFailed"
      class="flex flex-col items-center justify-center flex-1 gap-5"
    >
      <Wallet class="h-10 w-10 text-text-tertiary" />
      <div class="text-center">
        <p class="text-[14px] font-medium text-text-primary">{{ t('noBudgetsYet') }}</p>
        <p class="text-[14px] text-text-secondary mt-1.5">
          {{ t('budgetEmptyHint') }}
        </p>
      </div>
      <Button size="sm" variant="secondary" @click="openCreate">
        <Plus class="h-4 w-4 mr-1" />
        {{ t('createBudget') }}
      </Button>
    </div>

    <div v-else-if="!loadFailed" class="flex-1 min-h-0 overflow-y-auto space-y-4">
      <!-- Summary -->
      <div class="budget-summary grid grid-cols-1 sm:grid-cols-3 gap-6">
        <div class="budget-metric">
          <p class="text-[12px] text-text-tertiary mb-1">
            {{ isMonthly ? t('monthlyBudget') : t('yearlyBudget') }}
          </p>
          <p class="text-[20px] font-semibold tabular-nums text-text-primary leading-tight">
            {{ formatCurrency(activeTotal) }}
          </p>
          <p class="text-[12px] text-text-tertiary mt-1.5">
            {{ activeBudgets.length }} {{ t('budgets') }}
            <template v-if="!isMonthly">
              &middot; {{ formatCurrency(activeTotal / 12) }}/mo</template
            >
          </p>
        </div>
        <div class="budget-metric">
          <p class="text-[12px] text-text-tertiary mb-1">
            {{ isMonthly ? t('spentSelectedMonth') : t('spentSelectedYear') }}
          </p>
          <div class="flex items-baseline gap-2">
            <p
              class="text-[20px] font-semibold tabular-nums leading-tight"
              :style="{ color: progressColor(activePct, true) }"
            >
              {{ formatCurrency(activeSpent) }}
            </p>
            <span
              class="text-[12px] tabular-nums font-medium"
              :style="{ color: progressColor(activePct) }"
              >{{ activePct }}%</span
            >
          </div>
          <div class="h-1 rounded-full bg-separator/30 overflow-hidden mt-2">
            <div
              class="h-full rounded-full transition-[width,background-color] duration-300"
              :style="{
                width: `${Math.min(activePct, 100)}%`,
                backgroundColor: progressColor(activePct),
              }"
            />
          </div>
        </div>
        <div class="budget-metric">
          <p class="text-[12px] text-text-tertiary mb-1">{{ t('remainingTitle') }}</p>
          <p class="text-[20px] font-semibold tabular-nums text-text-primary leading-tight">
            {{ formatCurrency(activeRemaining) }}
          </p>
          <p
            v-if="alertCount > 0"
            class="text-[12px] text-[var(--warning)] mt-1.5 flex items-center gap-1"
          >
            <span class="w-1.5 h-1.5 rounded-full bg-[var(--warning)]" />
            {{ alertCount }} {{ t('needsAttention') }}
          </p>
          <p v-else-if="!isMonthly" class="text-[12px] text-text-tertiary mt-1.5">
            {{ formatCurrency(activeRemaining / 12) }}/mo
          </p>
          <p v-else class="text-[12px] text-text-tertiary mt-1.5">{{ t('allOnTrack') }}</p>
        </div>
      </div>

      <!-- Budget list -->
      <section class="workspace-surface budget-list">
        <div class="budget-rows">
          <div v-for="p in activeBudgets" :key="p.budget.id" class="budget-ledger-row group">
            <div class="flex flex-wrap items-center justify-between gap-3 mb-2.5 min-w-0">
              <div class="flex items-center gap-2.5 min-w-0">
                <CategoryMark
                  :name="[p.budget.name, ...p.budget.categoryNames].join(' ')"
                  :color="budgetColor(p)"
                />
                <h3 class="text-[14px] font-medium text-text-primary truncate">
                  {{ p.budget.name }}
                </h3>
                <span
                  v-if="p.isOverBudget"
                  class="text-[12px] font-medium text-destructive flex-shrink-0"
                  >{{ t('overBudget') }}</span
                >
                <span
                  v-else-if="p.isAlertTriggered"
                  class="text-[12px] font-medium text-[var(--warning)] flex-shrink-0"
                  >{{ t('alert') }}</span
                >
              </div>
              <div class="flex items-center gap-2 flex-shrink-0">
                <span
                  class="text-[14px] tabular-nums text-text-primary font-medium whitespace-nowrap"
                >
                  {{ formatCurrency(p.spent) }}
                  <span class="text-text-tertiary font-normal"
                    >/ {{ formatCurrency(p.budget.amount) }}</span
                  >
                </span>
                <div class="flex items-center gap-0.5 transition-opacity duration-150">
                  <button
                    type="button"
                    class="p-2 rounded-md text-text-tertiary hover:bg-black/[0.04] dark:hover:bg-white/[0.06] hover:text-text-primary transition-all duration-150"
                    :aria-label="`${language === 'he' ? 'עריכת' : 'Edit'} ${p.budget.name}`"
                    @click="openEdit(p.budget)"
                  >
                    <Pencil class="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    class="p-2 rounded-md text-text-tertiary hover:bg-black/[0.04] dark:hover:bg-white/[0.06] hover:text-destructive transition-all duration-150"
                    :aria-label="`${language === 'he' ? 'מחיקת' : 'Delete'} ${p.budget.name}`"
                    @click="askDelete(p.budget.id, p.budget.name)"
                  >
                    <Trash2 class="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </div>
            <div class="flex items-center gap-3 mb-2">
              <div class="flex-1 h-1.5 rounded-full bg-bg-tertiary overflow-hidden">
                <div
                  class="h-full rounded-full transition-[width,background-color] duration-300"
                  :style="{
                    width: `${Math.min(p.percentage, 100)}%`,
                    backgroundColor: progressColor(p.percentage),
                  }"
                />
              </div>
              <span
                class="text-[12px] tabular-nums font-medium w-10 text-right flex-shrink-0"
                :style="{ color: progressColor(p.percentage) }"
                >{{ Math.round(p.percentage) }}%</span
              >
            </div>
            <div class="flex flex-wrap items-center justify-between gap-2 min-w-0">
              <div class="flex items-center gap-3 min-w-0">
                <p v-if="budgetCategories(p)" class="text-[12px] text-text-tertiary truncate">
                  {{ budgetCategories(p) }}
                </p>
                <button
                  type="button"
                  class="budget-expand"
                  :aria-expanded="expandedBudgetId === p.budget.id"
                  @click="expandedBudgetId = expandedBudgetId === p.budget.id ? null : p.budget.id"
                >
                  {{
                    expandedBudgetId === p.budget.id ? t('hideTransactions') : t('showTransactions')
                  }}
                </button>
              </div>
              <span
                class="text-[12px] text-text-secondary tabular-nums flex-shrink-0 whitespace-nowrap"
              >
                {{ formatCurrency(Math.max(p.remaining, 0)) }} {{ t('left') }}
                <template v-if="!isMonthly">
                  <span class="text-text-tertiary"
                    >&middot; {{ formatCurrency(p.budget.amount / 12) }}/mo</span
                  >
                </template>
              </span>
            </div>
            <BudgetTransactions
              v-if="expandedBudgetId === p.budget.id"
              :categories="p.budget.categoryNames"
              :start-date="p.period.startDate"
              :end-date="p.period.endDate"
            />
          </div>
        </div>
      </section>
    </div>

    <!-- Create/Edit Dialog -->
    <Dialog :open="showDialog" @update:open="if (!saving) showDialog = $event;">
      <DialogContent
        :aria-describedby="undefined"
        class="max-w-md max-h-[calc(100dvh-2rem)] overflow-y-auto"
      >
        <DialogHeader>
          <DialogTitle>{{ editingBudget ? t('editBudget') : t('newBudget') }}</DialogTitle>
        </DialogHeader>

        <div class="space-y-5" :inert="saving">
          <!-- Name + Color row -->
          <div class="flex flex-wrap gap-3 items-end">
            <div class="flex-1 min-w-0">
              <label
                for="budgets-page-field-1"
                class="text-[12px] font-medium text-text-secondary mb-1 block"
                >{{ t('name') }}</label
              >
              <Input
                id="budgets-page-field-1"
                v-model="formName"
                placeholder="e.g. Living Expenses"
              />
            </div>
            <div>
              <label class="text-[12px] font-medium text-text-secondary mb-1 block">{{
                t('color')
              }}</label>
              <div class="grid grid-cols-6 gap-1.5">
                <button
                  v-for="swatch in COLOR_SWATCHES"
                  :key="swatch"
                  type="button"
                  :aria-label="swatch"
                  :aria-pressed="formColor === swatch"
                  class="w-5 h-5 rounded-full transition-all duration-150 border-2 hover:scale-110"
                  :class="
                    formColor === swatch ? 'border-text-primary scale-110' : 'border-transparent'
                  "
                  :style="{ backgroundColor: swatch }"
                  @click="formColor = swatch"
                />
              </div>
            </div>
          </div>

          <!-- Amount + Period row -->
          <div class="grid grid-cols-2 gap-3">
            <div>
              <label
                for="budgets-page-field-2"
                class="text-[12px] font-medium text-text-secondary mb-1 block"
                >{{ t('amount') }} (₪)</label
              >
              <Input
                id="budgets-page-field-2"
                v-model="formAmount"
                type="number"
                placeholder="5000"
                min="0"
                step="100"
              />
            </div>
            <div>
              <label
                for="budgets-page-field-3"
                class="text-[12px] font-medium text-text-secondary mb-1 block"
                >{{ t('period') }}</label
              >
              <Select v-model="formPeriod">
                <SelectTrigger id="budgets-page-field-3">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="monthly">{{ t('monthly') }}</SelectItem>
                  <SelectItem value="yearly">{{ t('yearly') }}</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          <!-- Alert section -->
          <div class="border-t border-separator/30 pt-4">
            <div class="flex items-center justify-between mb-2">
              <span class="text-[12px] font-medium text-text-primary">{{ t('alerts') }}</span>
              <Switch v-model="formAlertEnabled" :aria-label="t('alerts')" />
            </div>
            <div
              class="flex items-center gap-2 text-[12px] transition-opacity duration-150"
              :class="
                formAlertEnabled
                  ? 'text-text-secondary'
                  : 'text-text-tertiary opacity-40 pointer-events-none'
              "
            >
              <span class="whitespace-nowrap">{{ t('notifyAt') }}</span>
              <Input
                v-model.number="formAlertThreshold"
                :aria-label="t('notifyAt')"
                :disabled="!formAlertEnabled"
                type="number"
                min="0"
                max="100"
                step="5"
                class="!h-7 w-16 text-center tabular-nums"
              />
              <span>{{ t('percentOfBudget') }}</span>
            </div>
          </div>

          <!-- Categories -->
          <div class="border-t border-separator/30 pt-4">
            <label class="text-[12px] font-medium text-text-primary mb-2 block">
              {{ t('categories') }}
              <span v-if="formCategoryNames.length" class="text-text-tertiary font-normal"
                >&middot; {{ formCategoryNames.length }}</span
              >
            </label>
            <div v-if="nonIgnoredCategories.length > 8" class="relative mb-2">
              <Search
                class="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-text-tertiary"
              />
              <Input
                v-model="categorySearch"
                :aria-label="`${t('search')} ${t('categories')}`"
                :placeholder="t('search')"
                class="!h-7 pl-8"
              />
            </div>
            <div class="max-h-48 overflow-y-auto -mx-1 space-y-px">
              <button
                v-for="cat in filteredCategories"
                :key="cat.name"
                :aria-pressed="formCategoryNames.includes(cat.name)"
                class="flex items-center gap-2.5 w-full px-2.5 py-1.5 rounded text-start text-[14px] transition-colors"
                :class="
                  formCategoryNames.includes(cat.name)
                    ? 'bg-[var(--glass-bg-heavy)] border border-[var(--glass-border)]'
                    : 'hover:bg-[var(--glass-bg)] border border-transparent'
                "
                @click="toggleCategory(cat.name)"
              >
                <div
                  class="w-2 h-2 rounded-full flex-shrink-0"
                  :style="{ backgroundColor: cat.color ?? DEFAULT_CATEGORY_COLOR }"
                />
                <span class="flex-1 text-text-primary">{{ cat.label }}</span>
                <Check
                  v-if="formCategoryNames.includes(cat.name)"
                  class="h-3.5 w-3.5 text-text-primary flex-shrink-0"
                />
              </button>
              <p
                v-if="filteredCategories.length === 0"
                class="text-[12px] text-text-tertiary text-center py-3 px-2"
              >
                {{ t('noMatchFor') }} "{{ categorySearch }}"
              </p>
            </div>
          </div>
        </div>

        <p v-if="formError" role="alert" class="text-sm text-destructive">{{ formError }}</p>
        <DialogFooter>
          <Button variant="secondary" :disabled="saving" @click="showDialog = false">{{
            t('cancel')
          }}</Button>
          <Button variant="filled" :disabled="!canSave" @click="saveBudget">
            {{ saving ? t('saving') : editingBudget ? t('saveChanges') : t('createBudget') }}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
    <ConfirmAction
      v-model:open="deleteOpen"
      :title="language === 'he' ? 'למחוק את התקציב?' : 'Delete this budget?'"
      :description="
        language === 'he'
          ? `התקציב ${deleteTarget?.name ?? ''} יימחק. התנועות יישמרו.`
          : `Remove ${deleteTarget?.name ?? 'this budget'}. Your transactions will be kept.`
      "
      :pending="deleting"
      :error="error"
      @confirm="removeBudget"
    />
  </div>
</template>

<style scoped>
.budget-summary {
  padding: 0 0 24px;
  border-bottom: 1px solid var(--separator);
}
.budget-summary > .budget-metric {
  min-width: 0;
  padding: 0;
  padding-inline-end: 24px;
  border: 0;
}
.budget-ledger-row {
  padding: 16px 20px 20px;
}
.budget-ledger-row + .budget-ledger-row {
  border-top: 1px solid var(--separator);
}
</style>
