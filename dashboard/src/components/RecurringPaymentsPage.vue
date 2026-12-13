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
  const key = `${payment.accountId}:${payment.currencyCode}:${payment.merchantKey}`;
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
  saving.value = `${payment.accountId}:${payment.currencyCode}:${payment.merchantKey}`;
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
    class="subscriptions-page min-w-0 w-full space-y-8"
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
      <div v-if="result.totals.length" class="subscription-totals">
        <div v-for="total in result.totals" :key="total.currencyCode" class="subscription-total">
          <p class="text-[12px] text-text-secondary">
            {{ t('estimatedMonthly') }}
          </p>
          <p class="mt-1 text-[28px] font-semibold tabular-nums text-text-primary">
            {{ formatAmount(total.monthlyCost, total.currencyCode) }}
          </p>
          <p class="mt-1 text-[12px] text-text-secondary">
            {{ formatAmount(total.annualCost, total.currencyCode) }} {{ t('aYear') }}
          </p>
        </div>
      </div>

      <div
        v-if="!result.payments.length && !result.suggestions.length"
        class="px-6 py-12 text-center"
      >
        <p class="font-medium text-text-primary">{{ t('noSubscriptions') }}</p>
        <p class="mt-1 text-sm text-text-secondary">
          {{ t('recurringEmptyHint') }}
        </p>
      </div>
      <div
        v-else-if="result.payments.length"
        tabindex="0"
        :aria-label="t('subscriptions')"
        class="workspace-surface subscriptions-ledger overflow-x-auto"
      >
        <table class="w-full min-w-[760px] text-start text-[14px]">
          <thead class="text-[12px] text-text-secondary">
            <tr>
              <th scope="col" class="px-5 py-3 font-medium">{{ t('payment') }}</th>
              <th scope="col" class="px-4 py-3 font-medium">{{ t('pattern') }}</th>
              <th scope="col" class="px-4 py-3 font-medium text-end">{{ t('usualCharge') }}</th>
              <th scope="col" class="px-4 py-3 font-medium">{{ t('lastCharged') }}</th>
              <th scope="col" class="px-5 py-3 font-medium">{{ t('nextExpected') }}</th>
              <th scope="col" class="px-5 py-3 font-medium">{{ t('actions') }}</th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="(payment, index) in result.payments"
              :key="`${payment.accountName}-${payment.name}-${index}`"
              class="border-t border-separator/60"
            >
              <td class="px-4 py-4">
                <button
                  type="button"
                  class="font-medium text-text-primary hover:text-accent text-start"
                  dir="auto"
                  @click="openDetail(payment)"
                >
                  {{ payment.name }}
                </button>
                <p class="mt-0.5 text-[12px] text-text-secondary" dir="auto">
                  {{ payment.accountName }}
                </p>
              </td>
              <td class="px-4 py-4 text-text-secondary">
                <span>{{ frequencyLabel(payment.frequency) }}</span>
                <span class="ml-2 text-[11px]">{{ payment.occurrences }} {{ t('charges') }}</span>
              </td>
              <td class="px-4 py-4 text-end tabular-nums font-medium text-text-primary" dir="ltr">
                {{ formatAmount(payment.usualAmount, payment.currencyCode) }}
              </td>
              <td class="px-4 py-4 whitespace-nowrap text-text-secondary">
                {{ shortDate(payment.lastChargeDate) }}
              </td>
              <td class="px-4 py-4 whitespace-nowrap text-text-secondary">
                {{ t('around') }} {{ shortDate(payment.nextExpectedDate) }}
              </td>
              <td class="px-4 py-4">
                <Button
                  size="sm"
                  variant="secondary"
                  :disabled="!!saving"
                  @click="decide(payment, 'exclude')"
                  >{{ t('exclude') }}</Button
                >
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <section v-if="result.suggestions.length" :aria-label="t('reviewRecurring')">
        <h2 class="mb-2 text-lg font-semibold text-text-primary">{{ t('reviewRecurring') }}</h2>
        <div class="workspace-surface divide-y divide-separator/60 px-4">
          <div
            v-for="payment in result.suggestions"
            :key="`${payment.accountId}:${payment.currencyCode}:${payment.merchantKey}`"
            class="flex flex-wrap items-center justify-between gap-3 px-4 py-4"
          >
            <div>
              <button
                type="button"
                class="font-medium text-text-primary hover:text-accent text-start"
                dir="auto"
                @click="openDetail(payment)"
              >
                {{ payment.name }}
              </button>
              <p class="text-xs text-text-secondary">
                {{ payment.accountName }} · {{ frequencyLabel(payment.frequency) }} ·
                {{ payment.occurrences }} {{ t('charges') }} ·
                {{ formatAmount(payment.usualAmount, payment.currencyCode) }}
              </p>
            </div>
            <div class="flex gap-2">
              <Button
                size="sm"
                variant="secondary"
                :disabled="!!saving"
                @click="decide(payment, 'exclude')"
                >{{ t('notRecurring') }}</Button
              >
              <Button size="sm" :disabled="!!saving" @click="decide(payment, 'include')">{{
                t('include')
              }}</Button>
            </div>
          </div>
        </div>
      </section>
      <section v-if="result.excluded.length" :aria-label="t('excluded')">
        <h2 class="mb-2 text-sm font-medium text-text-secondary">{{ t('excluded') }}</h2>
        <div class="workspace-surface divide-y divide-separator/60 px-4">
          <div
            v-for="payment in result.excluded"
            :key="`${payment.accountId}:${payment.currencyCode}:${payment.merchantKey}`"
            class="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
          >
            <button
              type="button"
              class="text-sm text-text-secondary hover:text-accent text-start"
              dir="auto"
              @click="openDetail(payment)"
            >
              {{ payment.name }}
            </button>
            <Button
              size="sm"
              variant="ghost"
              :disabled="!!saving"
              @click="decide(payment, 'auto')"
              >{{ t('undo') }}</Button
            >
          </div>
        </div>
      </section>
    </template>
    <Dialog v-model:open="detailOpen">
      <DialogContent :aria-describedby="undefined" class="max-h-[85vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle dir="auto">{{ detail?.payment.name ?? t('paymentDetails') }}</DialogTitle>
        </DialogHeader>
        <Skeleton v-if="detailLoading" class="h-40 w-full" />
        <p v-else-if="detailError" role="alert" class="text-sm text-destructive">
          {{ t('paymentDetailsLoadError') }}
        </p>
        <template v-else-if="detail">
          <p class="text-sm text-text-secondary" dir="auto">
            {{ detail.payment.accountName }} · {{ frequencyLabel(detail.payment.frequency) }}
          </p>
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-6 border-y border-separator py-6">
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
            <div class="workspace-surface divide-y divide-separator/60 px-4">
              <RouterLink
                v-for="row in matchedCharges"
                :key="row.id"
                :to="{ path: '/transactions', query: { transactionId: row.id } }"
                class="flex flex-wrap justify-between gap-4 px-4 py-3 text-sm hover:bg-bg-secondary"
              >
                <div>
                  <p class="text-text-primary" dir="auto">{{ row.description }}</p>
                  <p class="text-xs text-text-secondary">{{ shortDate(row.date) }}</p>
                </div>
                <span dir="ltr" class="tabular-nums text-text-primary whitespace-nowrap">{{
                  formatAmount(row.amount, detail.payment.currencyCode)
                }}</span>
              </RouterLink>
            </div>
          </section>
          <details v-if="otherCharges.length" class="text-sm">
            <summary class="cursor-pointer font-medium text-text-secondary">
              {{ t('otherMerchantCharges') }} ({{ otherCharges.length }})
            </summary>
            <div class="mt-2 divide-y divide-separator/60 border-y border-separator/60">
              <RouterLink
                v-for="row in otherCharges"
                :key="row.id"
                :to="{ path: '/transactions', query: { transactionId: row.id } }"
                class="flex flex-wrap justify-between gap-4 px-4 py-3 hover:bg-bg-secondary"
              >
                <div>
                  <p class="text-text-primary" dir="auto">{{ row.description }}</p>
                  <p class="text-xs text-text-secondary">{{ shortDate(row.date) }}</p>
                </div>
                <span dir="ltr" class="tabular-nums text-text-primary whitespace-nowrap">{{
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
.subscriptions-page > header {
  max-width: 70ch;
}
.subscriptions-page > section > h2 {
  margin-block-end: 12px;
  font-size: var(--type-section);
  line-height: 1.3;
}
.subscription-totals {
  padding: 0 0 24px;
  gap: 32px;
  border-bottom: 1px solid var(--separator);
}
.subscription-total {
  padding: 0;
  border: 0;
  border-radius: 0;
  background: transparent;
  box-shadow: none;
}
.subscriptions-ledger th,
.subscriptions-ledger td {
  padding-inline: 16px;
}
.subscriptions-ledger th {
  padding-block: 12px;
}
.subscriptions-ledger td {
  padding-block: 16px;
}
</style>
