<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, shallowRef } from 'vue';
import {
  ApiError,
  getRecurringPaymentDetail,
  getRecurringPayments,
  saveRecurringPaymentDecision,
  type RecurringPayment,
  type RecurringPaymentDetail,
  type RecurringPayments,
} from '../api/client';
import { formatAmount } from '@/lib/format';
import { language, t } from '@/lib/language';
import MerchantMark from '@/components/MerchantMark.vue';
import SubscriptionCalendar from '@/components/SubscriptionCalendar.vue';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';

const result = ref<RecurringPayments | null>(null);
const loading = ref(true);
const error = ref('');
const saving = ref('');
const detailOpen = ref(false);
const detail = ref<RecurringPaymentDetail | null>(null);
const detailLoading = ref(false);
const detailError = ref(false);
const matchedCharges = computed(
  () => detail.value?.transactions.filter((row) => row.inPattern) ?? [],
);
const otherCharges = computed(
  () => detail.value?.transactions.filter((row) => !row.inPattern) ?? [],
);
let detailRequest = 0;
let refreshTimer: ReturnType<typeof setTimeout> | undefined;
let requestVersion = 0;
let disposed = false;
let pollFailures = 0;
const pendingDecision = shallowRef<{
  key: string;
  decision: 'include' | 'exclude' | 'auto';
  commandId: string;
  payment: RecurringPayment;
} | null>(null);

function scheduleRefresh(delay = 5000) {
  clearTimeout(refreshTimer);
  if (!result.value?.classificationPending || disposed) return;
  refreshTimer = setTimeout(async () => {
    const version = requestVersion;
    try {
      const refreshed = await getRecurringPayments();
      if (disposed || version !== requestVersion) return;
      result.value = refreshed;
      pollFailures = 0;
      error.value = '';
    } catch {
      if (!disposed && version === requestVersion) {
        pollFailures++;
        error.value = t('recurringLoadError');
      }
    } finally {
      if (!disposed && version === requestVersion)
        scheduleRefresh(Math.min(30000, 5000 * 2 ** Math.min(pollFailures, 3)));
    }
  }, delay);
}

async function load() {
  if (saving.value || pendingDecision.value) return;
  const version = ++requestVersion;
  clearTimeout(refreshTimer);
  loading.value = true;
  error.value = '';
  try {
    const loaded = await getRecurringPayments();
    if (disposed || version !== requestVersion) return;
    result.value = loaded;
    scheduleRefresh();
  } catch {
    if (!disposed && version === requestVersion) error.value = t('recurringLoadError');
  } finally {
    if (!disposed && version === requestVersion) loading.value = false;
  }
}

async function decide(payment: RecurringPayment, decision: 'include' | 'exclude' | 'auto') {
  if (saving.value) return;
  const key = paymentKey(payment);
  if (
    pendingDecision.value &&
    (pendingDecision.value.key !== key || pendingDecision.value.decision !== decision)
  ) {
    error.value =
      language.value === 'he'
        ? 'יש לנסות שוב את הבחירה הקודמת.'
        : 'Retry the previous choice first.';
    return;
  }
  pendingDecision.value ??= {
    key,
    decision,
    commandId: crypto.randomUUID(),
    payment: { ...payment },
  };
  const version = ++requestVersion;
  clearTimeout(refreshTimer);
  saving.value = key;
  error.value = '';
  try {
    const saved = await saveRecurringPaymentDecision(
      pendingDecision.value.payment,
      decision,
      pendingDecision.value.commandId,
    );
    if (disposed || version !== requestVersion) return;
    pendingDecision.value = null;
    if (saved.result) {
      result.value = saved.result;
      scheduleRefresh();
    } else {
      saving.value = '';
      await load();
    }
  } catch (cause) {
    if (cause instanceof ApiError && cause.status < 500) {
      pendingDecision.value = null;
      if (cause.code === 'mutation_conflict') {
        const current = await getRecurringPayments().catch(() => null);
        if (current && !disposed && version === requestVersion) result.value = current;
      }
    }
    if (!disposed && version === requestVersion)
      error.value =
        language.value === 'he'
          ? 'לא ניתן לשמור את הבחירה. נסו שוב.'
          : 'Could not save your choice. Try again.';
  } finally {
    if (!disposed && version === requestVersion) saving.value = '';
  }
}

async function openDetail(payment: RecurringPayment) {
  const request = ++detailRequest;
  detailOpen.value = true;
  detail.value = null;
  detailLoading.value = true;
  detailError.value = false;
  try {
    const loaded = await getRecurringPaymentDetail(payment);
    if (request === detailRequest && detailOpen.value) detail.value = loaded;
  } catch {
    if (request === detailRequest && detailOpen.value) detailError.value = true;
  } finally {
    if (request === detailRequest) detailLoading.value = false;
  }
}

function shortDate(value: string) {
  return new Intl.DateTimeFormat(language.value === 'he' ? 'he-IL' : 'en-GB', {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  }).format(new Date(`${value}T00:00:00Z`));
}

function paymentKey(payment: RecurringPayment) {
  return `${payment.accountId}:${payment.currencyCode}:${payment.merchantKey}`;
}

function frequencyLabel(value: string) {
  if (value === 'everyTwoMonths') return t('everyTwoMonths');
  return t('monthly');
}

onMounted(load);
onUnmounted(() => {
  disposed = true;
  requestVersion++;
  clearTimeout(refreshTimer);
  detailRequest++;
});
</script>

<template>
  <section
    class="subscriptions-page min-w-0 w-full space-y-10"
    :aria-label="t('subscriptionsAndServices')"
  >
    <div v-if="loading" class="space-y-3" :aria-label="t('loadingTransactions')">
      <Skeleton class="h-20 w-full" />
      <Skeleton class="h-60 w-full" />
    </div>
    <div v-else-if="error && !result" class="py-12 px-6 text-center">
      <p class="text-sm text-text-secondary">{{ error }}</p>
      <Button class="mt-4" variant="secondary" @click="load">{{ t('tryAgain') }}</Button>
    </div>
    <template v-else-if="result">
      <p v-if="error" role="alert" class="text-sm text-destructive">
        {{ error }}
        <Button
          v-if="pendingDecision"
          variant="secondary"
          size="sm"
          @click="decide(pendingDecision.payment, pendingDecision.decision)"
          >{{ t('retry') }}</Button
        >
      </p>
      <div
        v-if="result.classificationStatus === 'unavailable'"
        role="status"
        class="text-sm text-text-secondary"
      >
        {{
          language === 'he'
            ? 'הסיווג האוטומטי אינו זמין כרגע.'
            : 'Automatic classification is currently unavailable.'
        }}
        <Button
          variant="secondary"
          size="sm"
          :disabled="!!saving || !!pendingDecision"
          @click="load"
          >{{ t('retry') }}</Button
        >
      </div>
      <SubscriptionCalendar
        v-if="result.payments.length"
        :payments="result.payments"
        :as-of-date="result.asOfDate"
        @open="openDetail"
      />
      <div
        v-if="!result.payments.length && !result.suggestions.length"
        class="px-6 py-12 text-center"
      >
        <p class="font-medium text-text-primary">{{ t('noSubscriptions') }}</p>
        <p class="mt-1 text-sm text-text-secondary">
          {{ t('recurringEmptyHint') }}
        </p>
      </div>
      <section v-else-if="result.payments.length" :aria-label="t('subscriptions')">
        <div class="subscription-totals">
          <h2>{{ t('subscriptions') }}</h2>
          <dl class="figure-asides">
            <div
              v-for="total in result.totals"
              :key="total.currencyCode"
              class="subscription-total"
            >
              <dt>{{ t('estimatedMonthly') }}</dt>
              <dd dir="ltr">{{ formatAmount(total.monthlyCost, total.currencyCode) }}</dd>
              <dd class="page-figure-note">
                <bdi dir="ltr">{{ formatAmount(total.annualCost, total.currencyCode) }}</bdi>
                {{ t('aYear') }}
              </dd>
            </div>
          </dl>
        </div>
        <div v-for="payment in result.payments" :key="paymentKey(payment)" class="list-row">
          <button type="button" class="list-row-main" @click="openDetail(payment)">
            <MerchantMark :description="payment.name" />
            <span class="list-row-text">
              <strong
                ><bdi dir="auto">{{ payment.name }}</bdi></strong
              >
              <small
                >{{ frequencyLabel(payment.frequency) }} · {{ payment.occurrences }}
                {{ t('charges') }} · {{ t('lastCharged') }}
                {{ shortDate(payment.lastChargeDate) }} · {{ t('nextExpected') }}
                {{ shortDate(payment.nextExpectedDate) }} ·
                <bdi dir="auto">{{ payment.accountName }}</bdi></small
              >
            </span>
            <span class="list-row-amount" dir="ltr">{{
              formatAmount(payment.usualAmount, payment.currencyCode)
            }}</span>
          </button>
          <Button
            size="sm"
            variant="ghost"
            :disabled="!!saving"
            :aria-label="`${t('exclude')}: ${payment.name}`"
            @click="decide(payment, 'exclude')"
            >{{ t('exclude') }}</Button
          >
        </div>
      </section>
      <section v-if="result.suggestions.length" :aria-label="t('reviewRecurring')">
        <h2>{{ t('reviewRecurring') }}</h2>
        <div v-for="payment in result.suggestions" :key="paymentKey(payment)" class="list-row">
          <button type="button" class="list-row-main" @click="openDetail(payment)">
            <MerchantMark :description="payment.name" />
            <span class="list-row-text">
              <strong
                ><bdi dir="auto">{{ payment.name }}</bdi></strong
              >
              <small
                >{{ frequencyLabel(payment.frequency) }} · {{ payment.occurrences }}
                {{ t('charges') }} · <bdi dir="auto">{{ payment.accountName }}</bdi></small
              >
            </span>
            <span class="list-row-amount" dir="ltr">{{
              formatAmount(payment.usualAmount, payment.currencyCode)
            }}</span>
          </button>
          <Button
            size="sm"
            variant="ghost"
            :disabled="!!saving"
            @click="decide(payment, 'exclude')"
            >{{ t('notRecurring') }}</Button
          >
          <Button size="sm" :disabled="!!saving" @click="decide(payment, 'include')">{{
            t('include')
          }}</Button>
        </div>
      </section>
      <details v-if="result.excluded.length">
        <summary class="text-sm font-medium text-text-secondary">
          {{ t('excluded') }} ({{ result.excluded.length }})
        </summary>
        <div v-for="payment in result.excluded" :key="paymentKey(payment)" class="list-row">
          <button type="button" class="list-row-main" @click="openDetail(payment)">
            <MerchantMark :description="payment.name" />
            <span class="list-row-text">
              <strong
                ><bdi dir="auto">{{ payment.name }}</bdi></strong
              >
            </span>
          </button>
          <Button size="sm" variant="ghost" :disabled="!!saving" @click="decide(payment, 'auto')">{{
            t('undo')
          }}</Button>
        </div>
      </details>
    </template>
    <Dialog v-model:open="detailOpen">
      <DialogContent :aria-describedby="undefined" class="max-h-[85vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle class="flex items-center gap-3"
            ><MerchantMark v-if="detail" :description="detail.payment.name" /><bdi dir="auto">{{
              detail?.payment.name ?? t('paymentDetails')
            }}</bdi></DialogTitle
          >
        </DialogHeader>
        <Skeleton v-if="detailLoading" class="h-40 w-full" />
        <p v-else-if="detailError" role="alert" class="text-sm text-destructive">
          {{ t('paymentDetailsLoadError') }}
        </p>
        <template v-else-if="detail">
          <p class="text-sm text-text-secondary" dir="auto">
            {{ detail.payment.accountName }} · {{ frequencyLabel(detail.payment.frequency) }}
          </p>
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-6 py-2">
            <div>
              <p class="text-xs text-text-secondary">{{ t('usualCharge') }}</p>
              <p class="text-lg font-semibold tabular-nums text-text-primary">
                {{ formatAmount(detail.payment.usualAmount, detail.payment.currencyCode) }}
              </p>
            </div>
            <div>
              <p class="text-xs text-text-secondary">{{ t('estimatedPerYear') }}</p>
              <p class="text-lg font-semibold tabular-nums text-text-primary">
                {{ formatAmount(detail.payment.annualCost, detail.payment.currencyCode) }}
              </p>
            </div>
          </div>
          <p v-if="detail.previousAmount !== null" class="text-sm text-text-secondary">
            Recent charge changed from
            {{ formatAmount(detail.previousAmount, detail.payment.currencyCode) }} to
            {{ formatAmount(detail.payment.usualAmount, detail.payment.currencyCode) }} on
            {{ shortDate(detail.changedOnDate!) }}. The estimate uses the newer amount.
          </p>
          <p class="text-xs text-text-secondary">
            Next expected around {{ shortDate(detail.payment.nextExpectedDate) }} · An estimate, not
            a billing schedule.
          </p>
          <section>
            <h3 class="mb-2 text-sm font-semibold text-text-primary">
              {{ t('chargesInPattern') }}
            </h3>
            <div class="payment-charges">
              <RouterLink
                v-for="row in matchedCharges"
                :key="row.id"
                :to="{ path: '/transactions', query: { transactionId: row.id } }"
                class="list-row"
              >
                <span class="list-row-text">
                  <strong
                    ><bdi dir="auto">{{ row.description }}</bdi></strong
                  >
                  <small>{{ shortDate(row.date) }}</small>
                </span>
                <span dir="ltr" class="list-row-amount">{{
                  formatAmount(row.amount, detail.payment.currencyCode)
                }}</span>
              </RouterLink>
            </div>
          </section>
          <details v-if="otherCharges.length" class="text-sm">
            <summary class="cursor-pointer font-medium text-text-secondary">
              {{ t('otherMerchantCharges') }} ({{ otherCharges.length }})
            </summary>
            <div class="payment-charges mt-2">
              <RouterLink
                v-for="row in otherCharges"
                :key="row.id"
                :to="{ path: '/transactions', query: { transactionId: row.id } }"
                class="list-row"
              >
                <span class="list-row-text">
                  <strong
                    ><bdi dir="auto">{{ row.description }}</bdi></strong
                  >
                  <small>{{ shortDate(row.date) }}</small>
                </span>
                <span dir="ltr" class="list-row-amount">{{
                  formatAmount(row.amount, detail.payment.currencyCode)
                }}</span>
              </RouterLink>
            </div>
          </details>
        </template>
      </DialogContent>
    </Dialog>
  </section>
</template>

<style scoped>
.list-row-text small {
  white-space: normal;
}
.subscriptions-page h2 {
  margin-block-end: 8px;
  font-size: var(--type-section);
  font-weight: 600;
}
.subscription-totals {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  justify-content: space-between;
  gap: 16px 40px;
  margin-block-end: 8px;
}
</style>
