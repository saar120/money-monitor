<script setup lang="ts">
import SelectField from '@/components/ui/select/SelectField.vue';
import { useMonthSwipe } from '@/composables/useMonthSwipe';
import AnimatedAmount from './AnimatedAmount.vue';
import { computed, onMounted, onUnmounted, ref, watch, onScopeDispose } from 'vue';
import { useRoute } from 'vue-router';
import { use } from 'echarts/core';
import { CanvasRenderer } from 'echarts/renderers';
import { LineChart } from 'echarts/charts';
import { GridComponent, TooltipComponent } from 'echarts/components';
import VChart from 'vue-echarts';
import {
  AlertCircle,
  ArrowDownLeft,
  ArrowLeftRight,
  Landmark,
  ChevronRight,
  ArrowRight,
  Receipt,
  RefreshCw,
} from 'lucide-vue-next';
import {
  getAccounts,
  getActivitySince,
  getBudgetProgress,
  getCashflowSummary,
  getCategories,
  getMembers,
  getNeedsReviewCount,
  getNetWorth,
  getSummary,
  getTransactions,
  type Transaction,
  type Account,
  type BudgetProgress,
  type CashflowItem,
  type Category,
  type Member,
  type OwnerType,
  type SummaryItem,
} from '../api/client';
import { formatAmount, formatCompactCurrency, formatCurrency } from '@/lib/format';
import { useSseConnection } from '@/composables/useSseConnection';
import { useChartTheme } from '@/composables/useChartTheme';
import { isValidMonth } from '@/lib/month';
import { language, t } from '@/lib/language';
import { Button } from '@/components/ui/button';
import MonthControl from './MonthControl.vue';
import CategoryMark from './CategoryMark.vue';
import MerchantMark from './MerchantMark.vue';
import { normalizeMerchant } from '@/lib/merchant';

use([CanvasRenderer, LineChart, GridComponent, TooltipComponent]);
const route = useRoute();
const { textPrimary, textSecondary, bgPrimary, separator, chartPrimary, chartComparison } =
  useChartTheme();
const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jerusalem' });
const selectedMonth = ref(isValidMonth(route.query.month) ? route.query.month : today.slice(0, 7));
const displayedMonth = ref(selectedMonth.value);
const scrubIndex = ref<number | null>(null);
const chart = ref<InstanceType<typeof VChart> | null>(null);
const monthSwipe = useMonthSwipe(selectedMonth);
const selectedOwner = ref('all');
const loading = ref(true);
const error = ref('');
const categories = ref<Category[]>([]);
const accounts = ref<Account[]>([]);
const members = ref<Member[]>([]);
const categorySpending = ref<SummaryItem[]>([]);
const previousSpending = ref<SummaryItem[]>([]);
const dailySpending = ref<SummaryItem[]>([]);
const cashflow = ref<CashflowItem | null>(null);
const monthlyBudgets = ref<BudgetProgress[]>([]);
const recentTransactions = ref<Transaction[]>([]);
const recentFailed = ref(false);
const copy = computed(() =>
  language.value === 'he'
    ? {
        spendingPace: 'קצב ההוצאות',
        recent: 'תנועות אחרונות',
        householdNetWorth: 'שווי נקי של משק הבית',
        review: 'בדיקת תנועות',
        categories: 'הוצאות לפי קטגוריה',
        original: 'כל ההוצאות',
      }
    : {
        spendingPace: 'Spending pace',
        recent: 'Recent activity',
        householdNetWorth: 'Household net worth',
        review: 'Review transactions',
        categories: 'Spending by category',
        original: 'All spending',
      },
);
// Unavailable sources render as unknown, never as zero or "all clear".
const spendingFailed = ref(false);
const budgetsFailed = ref(false);
const attentionFailed = ref(false);
const reviewCount = ref(0);
const sinceLastVisit = ref<{ transactions: number; spent: number } | null>(null);
const visitStartedAt = new Date().toISOString();
const savedVisit = localStorage.getItem('money-monitor:last-home-visit');
const lastVisit = savedVisit && Number.isFinite(Date.parse(savedVisit)) ? savedVisit : null;
const netWorth = ref<number | null>(null);
const motionPreference = window.matchMedia('(prefers-reduced-motion: reduce)');
const reduceMotion = ref(motionPreference.matches);
const syncMotion = () => {
  reduceMotion.value = motionPreference.matches;
};
let requestId = 0;
onScopeDispose(() => {
  requestId++;
});

function monthRange(month: string, throughDay?: number) {
  const [year, number] = month.split('-').map(Number) as [number, number];
  const end = Math.min(throughDay ?? Infinity, new Date(Date.UTC(year, number, 0)).getUTCDate());
  return { startDate: `${month}-01`, endDate: `${month}-${String(end).padStart(2, '0')}` };
}
const elapsedDays = computed(() =>
  selectedMonth.value === today.slice(0, 7)
    ? Number(today.slice(8, 10))
    : Number(monthRange(selectedMonth.value).endDate.slice(-2)),
);
const range = computed(() => monthRange(selectedMonth.value, elapsedDays.value));
const previousRange = computed(() => {
  const [year, month] = selectedMonth.value.split('-').map(Number) as [number, number];
  return monthRange(
    new Date(Date.UTC(year, month - 2, 1)).toISOString().slice(0, 7),
    elapsedDays.value,
  );
});
const ownerFilter = computed(() => ({
  ownerType: selectedOwner.value.startsWith('member:')
    ? ('member' as OwnerType)
    : selectedOwner.value === 'all'
      ? undefined
      : (selectedOwner.value as OwnerType),
  ownerMemberId: selectedOwner.value.startsWith('member:')
    ? Number(selectedOwner.value.slice(7))
    : undefined,
}));
const value = <T,>(result: PromiseSettledResult<T>): T | null =>
  result.status === 'fulfilled' ? result.value : null;

async function refresh() {
  const currentRequest = ++requestId;
  loading.value = true;
  error.value = '';
  const results = await Promise.allSettled([
    getSummary({ groupBy: 'spending-category', ...range.value, ...ownerFilter.value }),
    getSummary({
      groupBy: 'day',
      ...previousRange.value,
      expensesOnly: true,
      ...ownerFilter.value,
    }),
    getSummary({ groupBy: 'day', ...range.value, expensesOnly: true, ...ownerFilter.value }),
    getCashflowSummary({ ...range.value, ...ownerFilter.value }),
    getCategories(),
    getAccounts(),
    getMembers(),
    getBudgetProgress(true, `${selectedMonth.value}-01`),
    getNeedsReviewCount(),
    getNetWorth(),
    getTransactions({
      ...range.value,
      ...ownerFilter.value,
      limit: 7,
      sortBy: 'date',
      sortOrder: 'desc',
    }),
  ] as const);
  if (currentRequest !== requestId) return;
  categorySpending.value = value(results[0])?.summary ?? [];
  previousSpending.value = value(results[1])?.summary ?? [];
  dailySpending.value = value(results[2])?.summary ?? [];
  displayedMonth.value = selectedMonth.value;
  scrubIndex.value = null;
  cashflow.value = value(results[3])?.summary[0] ?? null;
  categories.value = value(results[4])?.categories ?? [];
  accounts.value = value(results[5])?.accounts ?? [];
  members.value = value(results[6])?.members ?? [];
  monthlyBudgets.value =
    value(results[7])?.progress.filter((item) => item.budget.period === 'monthly') ?? [];
  reviewCount.value = value(results[8])?.count ?? 0;
  netWorth.value = value(results[9])?.total ?? null;
  recentTransactions.value = value(results[10])?.transactions.slice(0, 7) ?? [];
  recentFailed.value = results[10].status === 'rejected';
  const failed = (...indexes: number[]) => indexes.some((i) => results[i]!.status === 'rejected');
  spendingFailed.value = failed(0, 1, 2, 3);
  budgetsFailed.value = failed(7);
  attentionFailed.value = failed(5, 8);
  if (results.some((result) => result.status === 'rejected')) error.value = t('couldNotLoad');
  loading.value = false;
}
const { connect } = useSseConnection({
  'account-scrape-done': refresh,
  'session-completed': refresh,
});
watch([selectedMonth, selectedOwner], refresh);
onMounted(() => {
  motionPreference.addEventListener('change', syncMotion);
  refresh();
  connect();
  if (lastVisit) {
    void getActivitySince(lastVisit)
      .then((result) => {
        sinceLastVisit.value = result;
        localStorage.setItem('money-monitor:last-home-visit', visitStartedAt);
      })
      .catch(() => undefined);
  } else {
    localStorage.setItem('money-monitor:last-home-visit', visitStartedAt);
  }
});
onUnmounted(() => motionPreference.removeEventListener('change', syncMotion));

const totalSpent = computed(() =>
  Math.abs(dailySpending.value.reduce((sum, item) => sum + item.totalAmount, 0)),
);
const previousSpent = computed(() =>
  Math.abs(previousSpending.value.reduce((sum, item) => sum + item.totalAmount, 0)),
);
const spendingDelta = computed(() => totalSpent.value - previousSpent.value);
const income = computed(() => cashflow.value?.income ?? 0);
const netCashflow = computed(() => income.value - (cashflow.value?.expense ?? 0));
const categoryMap = computed(() => new Map(categories.value.map((item) => [item.name, item])));
const topCategories = computed(() =>
  [...categorySpending.value]
    .filter((item) => item.totalAmount < 0)
    .sort((a, b) => a.totalAmount - b.totalAmount)
    .slice(0, 5),
);
const staleAccounts = computed(() =>
  accounts.value.filter((account) => {
    if (!account.isActive || !account.stalenessDays) return false;
    if (!account.lastScrapedAt) return true;
    return Date.now() - Date.parse(account.lastScrapedAt) > account.stalenessDays * 86_400_000;
  }),
);
// Totals match the summary on the Budgets page.
const budgetTotals = computed(() => {
  if (!monthlyBudgets.value.length) return null;
  const planned = monthlyBudgets.value.reduce((sum, item) => sum + item.budget.amount, 0);
  const spent = monthlyBudgets.value.reduce((sum, item) => sum + item.spent, 0);
  return { planned, spent, percentage: planned > 0 ? Math.round((spent / planned) * 100) : 0 };
});
const budgetsNeedingAttention = computed(() =>
  monthlyBudgets.value.filter((item) => item.isAlertTriggered || item.isOverBudget),
);
// A new profile has nothing to total, so its first step stands alone.
const noAccounts = computed(() => !loading.value && !error.value && !accounts.value.length);
const hasAttentionItems = computed(
  () =>
    !!sinceLastVisit.value?.transactions ||
    reviewCount.value > 0 ||
    budgetsNeedingAttention.value.length > 0 ||
    staleAccounts.value.length > 0,
);
const chartOption = computed(() => {
  const end = Number(
    monthRange(
      displayedMonth.value,
      displayedMonth.value === today.slice(0, 7) ? Number(today.slice(8, 10)) : undefined,
    ).endDate.slice(-2),
  );
  const cumulativeDays = (items: SummaryItem[], month: string) => {
    const daily = new Map(items.map((item) => [item.day, Math.abs(item.totalAmount)]));
    let cumulative = 0;
    return Array.from({ length: end }, (_, index) => {
      cumulative += daily.get(`${month}-${String(index + 1).padStart(2, '0')}`) ?? 0;
      return cumulative;
    });
  };
  const days = cumulativeDays(dailySpending.value, displayedMonth.value);
  const previousDays = cumulativeDays(
    previousSpending.value,
    previousRange.value.startDate.slice(0, 7),
  );
  return {
    animation: !reduceMotion.value,
    animationDuration: 0,
    animationDurationUpdate: 250,
    animationEasingUpdate: 'cubicOut' as const,
    grid: { left: 0, right: 12, top: 16, bottom: 12, containLabel: true },
    tooltip: {
      trigger: 'axis' as const,
      confine: true,
      axisPointer: {
        type: 'line' as const,
        snap: true,
        lineStyle: { color: chartPrimary.value, width: 1 },
      },
      backgroundColor: bgPrimary.value,
      borderColor: separator.value,
      textStyle: { color: textPrimary.value },
      formatter: (items: Array<{ axisValue: string; value: number; seriesName: string }>) =>
        `${displayedMonth.value}-${items[0]?.axisValue}<br/>${items
          .map((item) => `${item.seriesName}: <b>${formatCurrency(item.value)}</b>`)
          .join('<br/>')}`,
    },
    xAxis: {
      type: 'category' as const,
      boundaryGap: false,
      data: Array.from({ length: end }, (_, index) => String(index + 1).padStart(2, '0')),
      axisLabel: {
        color: textSecondary.value,
        // Stay legible whether the month has 3 elapsed days or 31.
        interval: end <= 8 ? 0 : end <= 16 ? 2 : 6,
        fontSize: 12,
      },
      axisLine: { show: false },
      axisTick: { show: false },
    },
    yAxis: {
      type: 'value' as const,
      splitNumber: 3,
      axisLabel: {
        color: textSecondary.value,
        fontSize: 12,
        formatter: (amount: number) => formatCompactCurrency(amount),
      },
      splitLine: { lineStyle: { color: separator.value, type: 'dashed' as const } },
    },
    series: [
      {
        id: 'daily-spending',
        name: t('thisMonth'),
        type: 'line' as const,
        data: days,
        smooth: false,
        showSymbol: end === 1,
        symbolSize: 8,
        areaStyle: { color: chartPrimary.value, opacity: 0.07 },
        itemStyle: { color: chartPrimary.value },
        lineStyle: { color: chartPrimary.value, width: 2.5 },
      },
      {
        id: 'previous-spending',
        name: t('previousMonth'),
        type: 'line' as const,
        data: previousSpending.value.length ? previousDays : [],
        showSymbol: end === 1,
        itemStyle: { color: chartComparison.value },
        lineStyle: { color: chartComparison.value, width: 2, type: 'dashed' as const },
      },
    ],
  };
});
const scrubAmount = computed(() =>
  scrubIndex.value == null
    ? totalSpent.value
    : (chartOption.value.series[0]!.data[scrubIndex.value] ?? 0),
);
const scrubDate = computed(() =>
  scrubIndex.value == null
    ? copy.value.spendingPace
    : `${displayedMonth.value}-${String(scrubIndex.value + 1).padStart(2, '0')}`,
);
function pointAt(event: unknown) {
  if (
    !event ||
    typeof event !== 'object' ||
    !('axesInfo' in event) ||
    !Array.isArray(event.axesInfo)
  )
    return;
  const value = Number(event.axesInfo[0]?.value);
  if (Number.isFinite(value))
    scrubIndex.value = Math.max(0, Math.min(chartOption.value.series[0]!.data.length - 1, value));
}
function scrubWithKeyboard(event: KeyboardEvent) {
  if (!['ArrowLeft', 'ArrowRight', 'Home', 'End', 'Escape'].includes(event.key)) return;
  event.preventDefault();
  const last = chartOption.value.series[0]!.data.length - 1;
  if (event.key === 'Escape') {
    scrubIndex.value = null;
    chart.value?.dispatchAction({ type: 'hideTip' });
    return;
  }
  scrubIndex.value =
    event.key === 'Home'
      ? 0
      : event.key === 'End'
        ? last
        : Math.max(
            0,
            Math.min(last, (scrubIndex.value ?? last) + (event.key === 'ArrowLeft' ? -1 : 1)),
          );
  chart.value?.dispatchAction({ type: 'showTip', seriesIndex: 0, dataIndex: scrubIndex.value });
}
function activityLink(
  category?: string,
  reportedOnly = true,
  transactionId?: number,
  direction?: string,
) {
  return {
    path: '/transactions',
    query: {
      month: selectedMonth.value,
      ...range.value,
      owner: selectedOwner.value,
      ...(category ? { category } : {}),
      ...(transactionId ? { transactionId } : {}),
      ...(reportedOnly ? { status: 'completed', inclusion: 'included' } : {}),
      ...(direction ? { direction } : {}),
    },
  };
}
function categoryLink(category: string) {
  return activityLink(category);
}
</script>

<template>
  <div class="ledger-page home-page month-swipe-surface" v-bind="monthSwipe" :aria-busy="loading">
    <Teleport defer to="#toolbar-actions">
      <div class="toolbar-controls">
        <MonthControl v-model="selectedMonth" />
        <SelectField
          v-model="selectedOwner"
          :aria-label="t('everyone')"
          class="ledger-select"
          :options="[
            { value: 'all', label: t('everyone') },
            { value: 'shared', label: t('together') },
            ...members
              .filter((item) => item.isActive)
              .map((member) => ({ value: `member:${member.id}`, label: member.name })),
            { value: 'unassigned', label: t('unassigned') },
          ]"
        />
        <button
          class="toolbar-icon-button"
          :aria-label="t('refresh')"
          :title="t('refresh')"
          @click="refresh"
        >
          <RefreshCw :size="16" />
        </button>
      </div>
    </Teleport>
    <div v-if="error" class="ledger-notice" role="alert">
      {{ error }} <button @click="refresh">{{ t('retry') }}</button>
    </div>
    <section v-if="noAccounts" class="mb-6 space-y-3" aria-labelledby="first-account-heading">
      <h2 id="first-account-heading" class="text-lg font-semibold">
        {{
          language === 'he'
            ? 'התמונה הכלכלית מתחילה בחשבון הראשון'
            : 'Start with your first account'
        }}
      </h2>
      <p class="text-text-secondary">
        {{
          language === 'he'
            ? 'חברו בנק או חברת אשראי כדי לראות תנועות ולעקוב אחר ההוצאות.'
            : 'Add a bank or credit card account to see your transactions and track spending.'
        }}
      </p>
      <Button as-child
        ><RouterLink to="/accounts?add=1">{{
          language === 'he' ? 'הוספת חשבון' : 'Add account'
        }}</RouterLink></Button
      >
    </section>
    <template v-if="!noAccounts">
      <div class="home-top-grid">
        <section class="workspace-surface home-chart-panel">
          <div class="home-summary-item">
            <div class="home-hero-top">
              <h2>{{ t('totalSpending') }}</h2>
            </div>
            <RouterLink
              :to="activityLink(undefined, true, undefined, 'expense')"
              class="home-summary-value"
              ><span
                v-if="loading"
                class="home-total home-amount-loading skeleton-shimmer"
                aria-hidden="true" /><span v-else-if="spendingFailed" class="home-total">—</span
              ><span v-else class="home-total" dir="ltr"
                ><AnimatedAmount :value="totalSpent" :animate="false" /></span
            ></RouterLink>
            <p v-if="!loading && !spendingFailed" class="home-comparison">
              {{
                spendingDelta === 0
                  ? t('sameAsLastMonth')
                  : `${formatCurrency(Math.abs(spendingDelta))} ${spendingDelta > 0 ? t('more') : t('less')} ${selectedMonth === today.slice(0, 7) ? t('samePointLastMonth') : t('thanLastMonth')}`
              }}
            </p>
          </div>
          <div class="home-chart-heading">
            <h2 class="home-chart-title">{{ scrubDate }}</h2>
            <div class="home-chart-readout">
              <strong
                :class="{ invisible: scrubIndex == null }"
                :aria-hidden="scrubIndex == null"
                dir="ltr"
                ><AnimatedAmount :value="scrubAmount" :animate="false"
              /></strong>
              <div
                class="home-chart-legend"
                :class="{ invisible: scrubIndex != null || spendingFailed }"
                :aria-hidden="scrubIndex != null || spendingFailed"
              >
                <span class="current">{{ t('thisMonth') }}</span>
                <span v-if="previousSpending.length" class="previous">{{
                  t('previousMonth')
                }}</span>
              </div>
            </div>
          </div>
          <div
            class="home-chart"
            data-scrub
            tabindex="0"
            role="slider"
            :aria-label="t('totalSpending')"
            :aria-valuemin="1"
            :aria-valuemax="chartOption.series[0]!.data.length"
            :aria-valuenow="(scrubIndex ?? chartOption.series[0]!.data.length - 1) + 1"
            :aria-valuetext="`${scrubDate}: ${formatCurrency(scrubAmount)}`"
            aria-describedby="home-chart-hint"
            @keydown="scrubWithKeyboard"
          >
            <div v-if="loading" class="home-chart-loading skeleton-shimmer" aria-hidden="true" />
            <div v-else-if="spendingFailed" class="home-chart-empty" />
            <div v-else-if="!dailySpending.length" class="home-chart-empty">
              <Receipt :size="28" />
              <span>{{ t('noPostedSpendingYet') }}</span>
            </div>
            <VChart
              v-else
              ref="chart"
              :option="chartOption"
              autoresize
              class="h-full w-full"
              @update-axis-pointer="pointAt"
              @globalout="scrubIndex = null"
            />
          </div>
          <p id="home-chart-hint" class="sr-only">{{ t('chartKeyboardHint') }}</p>
        </section>
        <section class="workspace-surface home-summary">
          <RouterLink
            :to="activityLink(undefined, true, undefined, 'income')"
            class="metric income"
          >
            <ArrowDownLeft class="metric-icon" />
            <span
              >{{ t('postedIncome')
              }}<strong dir="ltr">{{
                loading || spendingFailed ? '—' : formatCurrency(income)
              }}</strong></span
            >
            <ChevronRight :size="17" />
          </RouterLink>
          <RouterLink
            :to="
              selectedOwner === 'all'
                ? { path: '/cash-flow', query: { month: selectedMonth } }
                : activityLink()
            "
            class="metric"
          >
            <ArrowLeftRight class="metric-icon" />
            <span
              >{{ t('netCashFlow')
              }}<strong dir="ltr">{{
                loading || spendingFailed
                  ? '—'
                  : (netCashflow < 0 ? '−' : '') + formatCurrency(netCashflow)
              }}</strong></span
            >
            <ChevronRight :size="17" />
          </RouterLink>
          <RouterLink to="/net-worth" class="metric wealth">
            <Landmark class="metric-icon" />
            <span
              >{{ copy.householdNetWorth
              }}<strong dir="ltr">{{
                loading || netWorth == null
                  ? '—'
                  : (netWorth < 0 ? '−' : '') + formatCurrency(netWorth)
              }}</strong></span
            >
            <ChevronRight :size="17" />
          </RouterLink>
        </section>
      </div>
      <section v-if="hasAttentionItems || attentionFailed" class="workspace-surface home-attention">
        <h2>{{ reviewCount ? `${reviewCount} ${t('toReview')}` : t('needsAttention') }}</h2>
        <div class="attention-list">
          <RouterLink
            v-for="item in recentTransactions.filter((row) => row.needsReview).slice(0, 3)"
            :key="item.id"
            :to="{ path: '/insights', query: { transactionId: item.id } }"
            class="attention-row"
            ><MerchantMark :description="item.description" /><span
              ><strong
                ><bdi dir="auto">{{ normalizeMerchant(item.description) }}</bdi></strong
              ><small
                ><bdi dir="ltr"
                  >{{ item.chargedAmount < 0 ? '−' : item.chargedAmount > 0 ? '+' : ''
                  }}{{ formatAmount(item.chargedAmount, item.chargedCurrency) }}</bdi
                >
                · {{ item.reviewReason ?? item.ownerReviewReason ?? t('needsReview') }}</small
              ></span
            ><ArrowRight :size="15"
          /></RouterLink>
          <RouterLink v-if="sinceLastVisit?.transactions" to="/transactions" class="attention-row"
            ><RefreshCw :size="17" /><span
              ><strong>{{ t('sinceLastVisit') }}</strong
              ><small
                >{{ sinceLastVisit.transactions }} {{ t('newTransactions') }} ·
                {{ formatCurrency(sinceLastVisit.spent) }} {{ t('spent') }}</small
              ></span
            ><ArrowRight :size="15"
          /></RouterLink>
          <RouterLink
            v-if="budgetsNeedingAttention.length"
            :to="{ path: '/budgets', query: { month: selectedMonth } }"
            class="attention-row"
            ><AlertCircle :size="17" /><span
              ><strong>{{ t('budgetNeedsAttention') }}</strong
              ><small>{{
                budgetsNeedingAttention.map((item) => item.budget.name).join(', ')
              }}</small></span
            ><ArrowRight :size="15"
          /></RouterLink>
          <RouterLink v-if="staleAccounts.length" to="/accounts" class="attention-row"
            ><AlertCircle :size="17" /><span
              ><strong>{{ staleAccounts.length }} {{ t('accountsNeedAttention') }}</strong></span
            ><ArrowRight :size="15"
          /></RouterLink>
          <p v-if="!loading && attentionFailed" class="home-unavailable">
            {{ t('couldNotLoad') }}
          </p>
        </div>
        <Button v-if="reviewCount" variant="filled" as-child class="home-review-action"
          ><RouterLink to="/insights">{{ copy.review }}<ArrowRight :size="16" /></RouterLink
        ></Button>
      </section>
      <div class="home-bottom-grid">
        <section class="workspace-surface home-categories">
          <div class="ledger-section-heading">
            <h2>{{ copy.categories }}</h2>
            <RouterLink :to="activityLink()"
              >{{ t('viewActivity') }}<ArrowRight :size="15"
            /></RouterLink>
          </div>
          <div class="ledger-list">
            <RouterLink
              v-for="item in topCategories"
              :key="item.category"
              :to="categoryLink(item.category ?? 'uncategorized')"
              class="category-ledger-row"
              ><CategoryMark
                :name="item.category ?? 'uncategorized'"
                :color="categoryMap.get(item.category ?? '')?.color" /><span
                class="category-row-content"
                ><span>{{
                  categoryMap.get(item.category ?? '')?.label ??
                  (item.category === 'uncategorized' ? t('uncategorized') : item.category)
                }}</span
                ><span class="category-track"
                  ><span
                    :style="{
                      backgroundColor: categoryMap.get(item.category ?? '')?.color ?? undefined,
                      width: `${Math.min(100, (Math.abs(item.totalAmount) / Math.max(totalSpent, 1)) * 100)}%`,
                    }" /></span></span
              ><strong dir="ltr">{{ formatCurrency(Math.abs(item.totalAmount)) }}</strong
              ><ArrowRight :size="14" class="row-chevron"
            /></RouterLink>
            <p v-if="!loading && !spendingFailed && !topCategories.length" class="ledger-empty">
              {{ t('noSpendingThisMonth') }}
            </p>
            <p v-if="!loading && spendingFailed" class="ledger-empty">—</p>
          </div>
          <RouterLink
            v-if="!loading && !spendingFailed"
            :to="activityLink(undefined, true, undefined, 'expense')"
            class="home-category-total"
            ><span>{{ copy.original }}</span
            ><strong dir="ltr">{{ formatCurrency(totalSpent) }}</strong></RouterLink
          >
        </section>
        <section class="workspace-surface home-recent">
          <div class="ledger-section-heading">
            <h2>{{ copy.recent }}</h2>
            <RouterLink :to="activityLink(undefined, false)"
              >{{ t('viewActivity') }}<ArrowRight :size="15"
            /></RouterLink>
          </div>
          <div class="recent-activity-list">
            <RouterLink
              v-for="item in recentTransactions"
              :key="item.id"
              :to="activityLink(undefined, false, item.id)"
              class="recent-activity-row"
              ><MerchantMark :description="item.description" /><bdi
                dir="auto"
                class="recent-merchant"
                >{{ normalizeMerchant(item.description) }}</bdi
              ><span class="recent-date"
                ><bdi dir="ltr">{{
                  new Date(`${item.reportingDate.slice(0, 10)}T12:00:00`).toLocaleDateString(
                    language === 'he' ? 'he-IL' : 'en-US',
                    { month: 'short', day: 'numeric' },
                  )
                }}</bdi></span
              ><span class="recent-amount" :class="{ positive: item.chargedAmount > 0 }"
                ><bdi dir="ltr"
                  >{{ item.chargedAmount < 0 ? '−' : item.chargedAmount > 0 ? '+' : ''
                  }}{{ formatAmount(item.chargedAmount, item.chargedCurrency) }}</bdi
                ></span
              ><ArrowRight :size="14"
            /></RouterLink>
            <p v-if="loading" class="ledger-empty">{{ t('loadingTransactions') }}</p>
            <p v-else-if="recentFailed" class="ledger-empty">{{ t('couldNotLoad') }}</p>
            <p v-else-if="!recentTransactions.length" class="ledger-empty">
              {{ t('noTransactionsFound') }}
            </p>
          </div>
        </section>
      </div>
      <section v-if="budgetTotals || budgetsFailed" class="workspace-surface home-budget-section">
        <div class="ledger-section-heading">
          <h2>{{ t('budgetPace') }}</h2>
          <RouterLink :to="{ path: '/budgets', query: { month: selectedMonth } }"
            >{{ t('budgets') }}<ArrowRight :size="15"
          /></RouterLink>
        </div>
        <div v-if="budgetTotals" class="home-budget-content">
          <strong>{{ budgetTotals.percentage }}%</strong
          ><span>{{ formatCurrency(budgetTotals.planned) }} {{ t('planned') }}</span>
          <div class="budget-track">
            <span :style="{ width: `${Math.min(100, budgetTotals.percentage)}%` }" />
          </div>
          <span
            >{{ formatCurrency(Math.max(0, budgetTotals.planned - budgetTotals.spent)) }}
            {{ t('remaining') }}</span
          >
        </div>
        <p v-else class="ledger-empty">—</p>
      </section>
    </template>
  </div>
</template>

<style scoped>
.home-top-grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(300px, 32%);
  gap: var(--panel-gap);
}
.home-chart-panel {
  padding: var(--panel-padding);
  padding-bottom: 16px;
}
.home-hero-top h2,
.metric {
  font-size: 14px;
  font-weight: 500;
  color: var(--text-secondary);
}
.home-summary-value {
  display: inline-block;
  border-radius: var(--control-radius);
  color: var(--text-primary);
}
.home-summary-value:hover,
.metric:hover strong {
  color: var(--accent);
}
.home-total {
  display: block;
  font-size: clamp(34px, 3.2vw, 44px);
  letter-spacing: -0.045em;
  font-weight: 650;
  line-height: 1.2;
  margin: 4px 0;
  font-variant-numeric: tabular-nums;
}
.home-amount-loading {
  width: 180px;
  height: 1.2em;
}
.home-comparison {
  margin: 0;
  font-size: 13px;
  color: var(--text-secondary);
}
.home-chart-heading {
  margin: 20px 0 10px;
  gap: 8px;
}
.home-chart-title {
  font-size: 14px;
  font-weight: 600;
}
.home-chart {
  height: clamp(175px, 22vh, 230px);
  margin: 0;
}
.home-chart-legend {
  font-size: 12px;
  gap: 12px;
}
.home-summary {
  display: grid;
  grid-template-rows: repeat(3, 1fr);
  padding: 6px;
  min-width: 0;
}
.metric {
  position: relative;
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 16px calc(var(--panel-padding) - 6px);
  border-radius: calc(var(--panel-radius) - 6px);
}
.metric:hover {
  background: var(--row-hover);
}
.metric + .metric::before {
  content: '';
  position: absolute;
  inset: 0 16px auto;
  height: 1px;
  background: var(--separator);
}
.metric-icon {
  color: var(--accent);
  background: var(--selection);
  padding: 10px;
  width: 42px;
  height: 42px;
  border-radius: 14px;
  flex: none;
}
.income .metric-icon {
  color: var(--success);
  background: color-mix(in srgb, currentColor 11%, transparent);
}
.wealth .metric-icon {
  color: color-mix(in srgb, var(--accent), #b350ce);
  background: color-mix(in srgb, currentColor 11%, transparent);
}
.metric > span {
  flex: 1;
  min-width: 0;
}
.metric strong {
  display: block;
  text-align: inherit;
  margin-top: 4px;
  font-size: clamp(23px, 2vw, 30px);
  line-height: 1.2;
  letter-spacing: -0.035em;
  color: var(--text-primary);
  font-weight: 600;
  overflow-wrap: anywhere;
}
.metric:dir(rtl) strong {
  text-align: right;
}
.metric:dir(rtl) svg:last-child {
  transform: scaleX(-1);
}
.home-attention {
  display: flex;
  align-items: center;
  gap: 18px;
  padding: 14px var(--panel-padding);
  margin-block: var(--panel-gap);
}
.home-attention h2 {
  font-size: 15px;
  font-weight: 600;
  white-space: nowrap;
}
.attention-list {
  display: grid;
  flex: 1;
  min-width: 0;
  grid-template-columns: repeat(auto-fit, minmax(min(182px, 100%), 1fr));
  gap: 4px;
}
.home-attention .attention-row {
  padding: 8px;
  min-height: 50px;
  gap: 10px;
  min-width: 0;
  border: 0;
  border-radius: var(--control-radius);
}
.home-attention .attention-row strong,
.home-attention .attention-row small {
  white-space: nowrap;
  text-overflow: ellipsis;
  overflow: hidden;
}
.home-attention .attention-row strong {
  font-size: 13px;
  font-weight: 550;
}
.home-attention .attention-row small,
.home-unavailable {
  font-size: 12px;
  color: var(--text-secondary);
}
.home-bottom-grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1.2fr);
  gap: var(--panel-gap);
  margin-top: var(--panel-gap);
  align-items: start;
}
.home-categories,
.home-recent {
  min-width: 0;
}
.ledger-section-heading {
  padding: var(--panel-padding) var(--panel-padding) 12px;
  margin: 0;
  gap: 12px;
}
.ledger-section-heading h2 {
  font-size: 16px;
  font-weight: 600;
  letter-spacing: -0.015em;
}
.ledger-section-heading > a {
  font-size: 12px;
  white-space: nowrap;
}
.ledger-list {
  margin: 0;
  padding: 0 var(--panel-padding);
}
.category-ledger-row {
  padding: 12px 0;
  min-height: 50px;
  border-bottom: 1px solid color-mix(in srgb, var(--separator) 55%, transparent);
  gap: 12px;
}
.category-row-content {
  display: grid;
  grid-template-columns: 84px minmax(24px, 1fr);
  align-items: center;
  gap: 12px;
  min-width: 0;
  flex: 1;
}
.category-row-content > span:first-child {
  font-size: 13px;
  overflow-wrap: anywhere;
}
.category-track {
  height: 6px;
  margin: 0;
  background: var(--bg-tertiary);
  border-radius: 4px;
}
.category-track > span {
  height: 100%;
  border-radius: 4px;
  background: var(--accent);
}
.category-ledger-row > strong {
  font-size: 13px;
  font-weight: 450;
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}
.category-ledger-row .row-chevron {
  display: none;
}
.home-category-total {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 17px var(--panel-padding);
  color: var(--text-primary);
  font-size: 12px;
}
.home-category-total strong {
  font-size: 16px;
  font-variant-numeric: tabular-nums;
}
.recent-activity-list {
  padding: 0 calc(var(--panel-padding) - 8px) 10px;
}
.recent-activity-row {
  display: flex;
  align-items: center;
  gap: 9px;
  padding: 8px;
  color: var(--text-primary);
  border-bottom: 1px solid color-mix(in srgb, var(--separator) 55%, transparent);
  text-decoration: none;
  font-size: 13px;
}
.recent-activity-row:last-child {
  border: 0;
}
.recent-activity-row:hover {
  background: var(--row-hover);
  border-radius: var(--control-radius);
}
.recent-merchant {
  min-width: 0;
  flex: 1;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.recent-date {
  color: var(--text-secondary);
  font-size: 12px;
  white-space: nowrap;
}
.recent-amount {
  min-width: 102px;
  text-align: end;
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}
.recent-amount.positive {
  color: var(--success);
}
.recent-activity-row > svg {
  color: var(--text-secondary);
}
.home-budget-section {
  margin-top: 22px;
}
.home-budget-content {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 14px;
  padding: 0 20px 20px;
  font-size: 13px;
  color: var(--text-secondary);
}
.home-budget-content > strong {
  font-size: 22px;
  font-variant-numeric: tabular-nums;
  color: var(--text-primary);
}
.home-budget-content .budget-track {
  flex: 1;
  min-width: 100px;
  margin: 0;
}
.home-budget-content .budget-track > span {
  display: block;
  height: 100%;
  background: var(--accent);
}
@media (max-width: 1120px) {
  .home-chart-heading {
    grid-template-columns: 1fr;
  }
  .home-chart-readout {
    justify-items: start;
  }
}
@media (max-width: 960px) {
  .home-top-grid,
  .home-bottom-grid {
    grid-template-columns: minmax(0, 1fr);
  }
  .home-summary {
    grid-template-rows: auto;
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
  .metric {
    padding: 12px;
    gap: 8px;
  }
  .metric-icon {
    display: none;
  }
  .metric + .metric::before {
    inset: auto;
    inset-block: 10px;
    inset-inline-start: 0;
    width: 1px;
    height: auto;
  }
}
@media (max-width: 640px) {
  .home-attention {
    display: grid;
    gap: 8px;
  }
  .home-summary {
    grid-template-columns: 1fr;
  }
  .metric-icon {
    display: block;
  }
  .metric + .metric::before {
    inset: 0 12px auto;
    width: auto;
    height: 1px;
  }
  .home-chart-heading {
    grid-template-columns: 1fr;
  }
  .home-chart-readout {
    justify-items: start;
  }
  .home-chart {
    height: 220px;
  }
  .home-chart-panel {
    padding: 16px 14px;
  }
  .home-top-grid,
  .home-bottom-grid {
    gap: 16px;
  }
  .ledger-section-heading {
    padding-inline: 16px;
    flex-wrap: wrap;
  }
  .ledger-list {
    padding-inline: 16px;
  }
  .recent-date {
    display: none;
  }
  .recent-amount {
    min-width: 88px;
    font-size: 12px;
  }
  .category-row-content {
    grid-template-columns: 70px minmax(24px, 1fr);
    gap: 8px;
  }
}

.home-categories .ledger-list {
  background: var(--surface);
}
.category-row-content > span:first-child {
  font-weight: 400;
}
.home-comparison {
  font-weight: 400;
}
</style>
