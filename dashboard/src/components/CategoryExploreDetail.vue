<script setup lang="ts">
import { categoryMotionName } from '@/lib/cardMotion';
import AnimatedAmount from './AnimatedAmount.vue';
import { computed, onMounted, ref, watch, onScopeDispose } from 'vue';
import CategoryMark from './CategoryMark.vue';
import MerchantMark from './MerchantMark.vue';
import MonthControl from './MonthControl.vue';
import { useRoute } from 'vue-router';
import { ArrowLeft, ArrowRight } from 'lucide-vue-next';
import {
  getCategories,
  getSummary,
  getTransactions,
  type Category,
  type SummaryItem,
  type Transaction,
} from '../api/client';
import { formatCurrency } from '@/lib/format';
import { normalizeMerchant } from '@/lib/merchant';
import { isValidMonth } from '@/lib/month';
import { language, t } from '@/lib/language';

const route = useRoute();
const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jerusalem' });
const month = ref(isValidMonth(route.query.month) ? route.query.month : today.slice(0, 7));
const range = ref<3 | 6 | 12>(6);
const categoryName = computed(() => String(route.params.name ?? ''));
const category = ref<Category | null>(null);
const history = ref<SummaryItem[]>([]);
const previousSpent = ref(0);
const transactions = ref<Transaction[]>([]);
const loading = ref(true);
const error = ref('');
let requestId = 0;
onScopeDispose(() => {
  requestId++;
});

function monthRange(key: string, throughDay?: number) {
  const [year, number] = key.split('-').map(Number) as [number, number];
  const lastDay = new Date(Date.UTC(year, number, 0)).getUTCDate();
  const elapsed = key === today.slice(0, 7) ? Number(today.slice(8, 10)) : lastDay;
  return {
    startDate: `${key}-01`,
    endDate: `${key}-${String(Math.min(lastDay, throughDay ?? elapsed)).padStart(2, '0')}`,
  };
}
async function load() {
  const id = ++requestId;
  loading.value = true;
  error.value = '';
  history.value = [];
  transactions.value = [];
  previousSpent.value = 0;
  category.value = null;
  try {
    const selectedRange = monthRange(month.value);
    const elapsedDay = Number(selectedRange.endDate.slice(-2));
    const [year, number] = month.value.split('-').map(Number) as [number, number];
    const priorKey = new Date(Date.UTC(year, number - 2, 1)).toISOString().slice(0, 7);
    const [categories, summary, prior] = await Promise.all([
      getCategories(),
      getSummary({
        groupBy: 'spending-category-month',
        category: categoryName.value,
        endDate: selectedRange.endDate,
      }),
      getSummary({
        groupBy: 'spending-category',
        category: categoryName.value,
        ...monthRange(priorKey, elapsedDay),
      }),
    ]);
    const rows: Transaction[] = [];
    let offset = 0;
    const seen = new Set<number>();
    while (true) {
      const page = await getTransactions({
        category: categoryName.value,
        ...selectedRange,
        ignored: false,
        limit: 500,
        offset,
      });
      if (id !== requestId) return;
      const unseen = page.transactions.filter((row) => !seen.has(row.id));
      if (page.pagination.hasMore && !unseen.length)
        throw new Error('Transaction pages did not advance');
      for (const row of unseen) seen.add(row.id);
      rows.push(...unseen);
      if (!page.pagination.hasMore) break;
      offset += page.transactions.length;
    }
    if (id !== requestId) return;
    category.value = categories.categories.find((item) => item.name === categoryName.value) ?? null;
    history.value = summary.summary;
    previousSpent.value = -prior.summary.reduce((sum, item) => sum + item.totalAmount, 0);
    transactions.value = rows.filter((item) => item.chargedAmount < 0 || item.category !== null);
  } catch (cause) {
    if (id === requestId)
      error.value = cause instanceof Error ? cause.message : 'Category could not load.';
  } finally {
    if (id === requestId) loading.value = false;
  }
}
onMounted(load);
watch([month, categoryName], load);
const title = computed(() => category.value?.label ?? categoryName.value);
const current = computed(
  () => -(history.value.find((item) => item.month === month.value)?.totalAmount ?? 0),
);
const delta = computed(() => current.value - previousSpent.value);
const months = computed(() => {
  const [year, number] = month.value.split('-').map(Number) as [number, number];
  return Array.from({ length: range.value }, (_, index) => {
    const key = new Date(Date.UTC(year, number - range.value + index, 1)).toISOString().slice(0, 7);
    return {
      key,
      total: -(history.value.find((item) => item.month === key)?.totalAmount ?? 0),
    };
  });
});
const maximum = computed(() => Math.max(1, ...months.value.map((item) => item.total)));
const merchants = computed(() => {
  const grouped = new Map<string, { name: string; total: number; count: number }>();
  for (const transaction of transactions.value) {
    const name = normalizeMerchant(transaction.description);
    const item = grouped.get(name) ?? { name, total: 0, count: 0 };
    item.total -= transaction.chargedAmount;
    item.count += 1;
    grouped.set(name, item);
  }
  return [...grouped.values()].sort((a, b) => b.total - a.total).slice(0, 8);
});
const activityLink = computed(() => ({
  path: '/transactions',
  query: { month: month.value, category: categoryName.value },
}));
const merchantLink = (name: string) => ({
  path: `/explore/merchant/${encodeURIComponent(name)}`,
  query: { month: month.value, category: categoryName.value },
});

function shortDate(date: string) {
  return new Date(`${date.slice(0, 10)}T12:00:00`).toLocaleDateString(
    language.value === 'he' ? 'he-IL' : 'en-US',
    { month: 'short', day: 'numeric' },
  );
}
</script>

<template>
  <div class="ledger-page category-detail-page">
    <RouterLink :to="{ path: '/explore', query: { month } }" class="detail-back"
      ><ArrowLeft :size="15" /> {{ t('explore') }}</RouterLink
    >
    <Teleport to="#toolbar-actions"><MonthControl v-model="month" /></Teleport>
    <div class="home-head">
      <div>
        <h1>{{ title }}</h1>
      </div>
    </div>
    <div v-if="error" class="ledger-notice" role="alert">
      {{ error }} <button @click="load">{{ t('retry') }}</button>
    </div>
    <template v-else>
      <section
        class="category-detail-hero"
        :style="{ viewTransitionName: categoryMotionName(categoryName) }"
      >
        <CategoryMark :name="categoryName" :color="category?.color" />
        <div>
          <span>{{ t('netCategorySpending') }}</span
          ><strong><span v-if="loading">—</span><AnimatedAmount v-else :value="current" /></strong>
          <small v-if="!loading" :class="delta > 0 ? 'is-warning' : 'is-positive'">{{
            delta === 0
              ? t('sameAsLastMonth')
              : `${formatCurrency(Math.abs(delta))} ${delta > 0 ? t('more') : t('less')} ${month === today.slice(0, 7) ? t('samePointLastMonth') : t('thanLastMonth')}`
          }}</small>
        </div>
        <RouterLink :to="activityLink"
          >{{ t('viewTransactions') }} <ArrowRight :size="15"
        /></RouterLink>
      </section>
      <div class="explore-grid">
        <section class="explore-main">
          <div class="ledger-section-heading">
            <h2>{{ range === 12 ? t('year') : `${range} ${t('months')}` }} {{ t('history') }}</h2>
            <div class="comparison-range" role="group" :aria-label="t('history')">
              <button
                v-for="count in [3, 6, 12] as const"
                :key="count"
                type="button"
                :class="{ selected: range === count }"
                :aria-pressed="range === count"
                @click="range = count"
              >
                {{ count === 12 ? '1Y' : `${count}M` }}
              </button>
            </div>
          </div>
          <div
            class="workspace-surface category-history"
            :style="{ '--history-months': range }"
            :aria-label="`${t('categorySpending')} ${range} ${t('months')}`"
          >
            <button
              v-for="item in months"
              :key="item.key"
              type="button"
              :class="{ selected: item.key === month }"
              :aria-pressed="item.key === month"
              :title="item.key + ' · ' + formatCurrency(item.total)"
              @click="month = item.key"
            >
              <span class="category-history-value"
                >{{ item.total < 0 ? '−' : '' }}{{ formatCurrency(item.total) }}</span
              >
              <span class="category-history-track"
                ><span
                  :style="{
                    height: `${(Math.max(0, item.total) / maximum) * 100}%`,
                    background: category?.color ?? 'var(--accent)',
                  }"
              /></span>
              <span>{{
                new Date(`${item.key}-01T12:00:00`).toLocaleDateString(
                  language === 'he' ? 'he-IL' : 'en',
                  { month: 'short' },
                )
              }}</span>
            </button>
          </div>
          <div class="ledger-section-heading explore-subheading">
            <h2>{{ t('recentTransactions') }}</h2>
            <RouterLink :to="activityLink"
              >{{ t('all') }} {{ transactions.length }} <ArrowRight :size="15"
            /></RouterLink>
          </div>
          <div class="workspace-surface ledger-list merchant-transactions">
            <RouterLink
              v-for="item in transactions.slice(0, 8)"
              :key="item.id"
              :to="{
                path: '/transactions',
                query: { month, category: categoryName, transactionId: item.id },
              }"
              class="explore-row"
            >
              <MerchantMark :description="item.description" />
              <span class="explore-row-title"
                ><bdi dir="auto">{{ item.description }}</bdi></span
              >
              <small
                ><bdi dir="ltr">{{ shortDate(item.reportingDate) }}</bdi></small
              >
              <strong :class="item.chargedAmount > 0 ? 'is-positive' : ''"
                >{{ item.chargedAmount > 0 ? '+' : ''
                }}{{ formatCurrency(item.chargedAmount) }}</strong
              >
              <ArrowRight :size="15" />
            </RouterLink>
            <p v-if="!loading && !transactions.length" class="ledger-empty">
              {{ t('noCategorySpending') }}
            </p>
          </div>
        </section>
        <aside class="explore-rail">
          <h2>{{ t('whereItWent') }}</h2>
          <div class="workspace-surface ledger-list">
            <RouterLink
              v-for="item in merchants"
              :key="item.name"
              :to="merchantLink(item.name)"
              class="category-merchant-row"
            >
              <MerchantMark :description="item.name" />
              <bdi dir="auto">{{ item.name }}</bdi
              ><small>{{ item.count }} {{ t('charges') }}</small>
              <strong>{{ item.total < 0 ? '−' : '' }}{{ formatCurrency(item.total) }}</strong>
            </RouterLink>
            <p v-if="!loading && !merchants.length" class="ledger-empty">
              {{ t('merchantsAppear') }}
            </p>
          </div>
        </aside>
      </div>
    </template>
  </div>
</template>
