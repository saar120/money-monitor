<script setup lang="ts">
import { computed, nextTick, onUnmounted, ref } from 'vue';
import { Check, ChevronLeft, ChevronRight } from 'lucide-vue-next';
import {
  calendarHeadline,
  calendarRange,
  chargesInMonth,
  monthGrid,
  shiftMonth,
} from '@shared/subscription-calendar';
import type { RecurringPayment } from '../api/client';
import AnimatedAmount from '@/components/AnimatedAmount.vue';
import MerchantMark from '@/components/MerchantMark.vue';
import { formatAmount } from '@/lib/format';
import { language, t } from '@/lib/language';
import { flipPage } from '@/lib/pageFlip';

const props = defineProps<{ payments: RecurringPayment[]; asOfDate: string }>();
const emit = defineEmits<{ open: [payment: RecurringPayment] }>();

const month = ref(props.asOfDate.slice(0, 7));
// The amount and list follow once the page has landed.
const landedMonth = ref(month.value);
const selectedDay = ref<string | null>(null);
const page = ref<HTMLElement | null>(null);
const stage = ref<HTMLElement | null>(null);
let finishFlip: (() => void) | undefined;

const locale = computed(() => (language.value === 'he' ? 'he-IL' : 'en-GB'));
const range = computed(() => calendarRange(props.payments, props.asOfDate));
const headline = computed(() =>
  calendarHeadline(props.payments, landedMonth.value, props.asOfDate),
);
const entries = computed(() => chargesInMonth(props.payments, landedMonth.value));
const listed = computed(() =>
  selectedDay.value
    ? entries.value.filter((entry) => entry.date === selectedDay.value)
    : entries.value,
);
const days = computed(() => {
  const charges = chargesInMonth(props.payments, month.value);
  return monthGrid(month.value).map((date) => ({
    date,
    number: Number(date.slice(8)),
    outside: !date.startsWith(month.value),
    charges: charges.filter((entry) => entry.date === date),
  }));
});
const weekdays = computed(() =>
  days.value.slice(0, 7).map(({ date }) => format(date, { weekday: 'short' })),
);
const headlineLabel = computed(() => {
  const name = format(`${landedMonth.value}-01`, { month: 'long' });
  if (headline.value.kind === 'remaining') return t('remainingThisMonth');
  return `${t(headline.value.kind === 'due' ? 'dueIn' : 'chargedIn')}${name}`;
});

function format(date: string, options: Intl.DateTimeFormatOptions) {
  return new Intl.DateTimeFormat(locale.value, { ...options, timeZone: 'UTC' }).format(
    new Date(`${date}T00:00:00Z`),
  );
}

function dayLabel(day: (typeof days.value)[number]) {
  const names = day.charges.map(
    ({ payment, amount }) => `${payment.name} ${formatAmount(amount, payment.currencyCode)}`,
  );
  return [format(day.date, { day: 'numeric', month: 'long' }), ...names].join(', ');
}

function turn(by: 1 | -1) {
  finishFlip?.();
  const next = shiftMonth(month.value, by);
  // Excluding a payment can shrink the range past this page, so only the way out is limited.
  if (by === 1 ? next > range.value.last : next < range.value.first) return;
  const land = () => {
    finishFlip = undefined;
    landedMonth.value = month.value;
  };
  const change = async () => {
    month.value = next;
    selectedDay.value = null;
    await nextTick();
  };
  if (
    !page.value ||
    !stage.value ||
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  ) {
    void change().then(land);
    return;
  }
  finishFlip = flipPage({
    page: page.value,
    stage: stage.value,
    forward: by === 1,
    change,
    done: land,
  });
}

onUnmounted(() => finishFlip?.());
</script>

<template>
  <section class="subscription-calendar">
    <div aria-live="polite">
      <Transition name="calendar-label" mode="out-in">
        <p :key="headlineLabel" class="page-figure-label">{{ headlineLabel }}</p>
      </Transition>
      <p class="calendar-amounts page-figure-amount">
        <AnimatedAmount
          v-for="total in headline.totals"
          :key="total.currencyCode"
          :value="total.amount"
          :currency="total.currencyCode"
        />
      </p>
    </div>

    <div class="calendar-columns">
      <div class="calendar-pad">
        <div ref="page" class="calendar-page" data-page>
          <header>
            <h2>
              {{ format(`${month}-01`, { month: 'long' }) }}
              <span>{{ month.slice(0, 4) }}</span>
            </h2>
            <button
              type="button"
              class="calendar-arrow"
              :aria-label="t('previousMonth')"
              :disabled="month <= range.first"
              @click="turn(-1)"
            >
              <ChevronLeft :size="18" class="rtl:rotate-180" />
            </button>
            <button
              type="button"
              class="calendar-arrow"
              :aria-label="t('nextMonth')"
              :disabled="month >= range.last"
              @click="turn(1)"
            >
              <ChevronRight :size="18" class="rtl:rotate-180" />
            </button>
          </header>
          <div class="calendar-grid" aria-hidden="true">
            <span v-for="weekday in weekdays" :key="weekday" class="calendar-weekday">{{
              weekday
            }}</span>
          </div>
          <div class="calendar-grid">
            <template v-for="day in days" :key="day.date">
              <button
                v-if="day.charges.length && !day.outside"
                type="button"
                class="calendar-day calendar-charge"
                :aria-label="dayLabel(day)"
                :aria-pressed="selectedDay === day.date"
                @click="selectedDay = selectedDay === day.date ? null : day.date"
              >
                <MerchantMark
                  v-for="{ payment } in day.charges.slice(0, 2)"
                  :key="`${payment.accountId}-${payment.merchantKey}`"
                  :description="payment.name"
                />
                <span class="calendar-badge" :class="{ today: day.date === asOfDate }">
                  <Check
                    v-if="day.charges.every((charge) => charge.status === 'charged')"
                    :size="9"
                    :stroke-width="3.5"
                    class="text-success"
                  />{{ day.number }}
                </span>
              </button>
              <span
                v-else
                class="calendar-day"
                :class="{ outside: day.outside, today: day.date === asOfDate }"
                ><span>{{ day.number }}</span></span
              >
            </template>
          </div>
        </div>
        <div ref="stage" class="calendar-stage" />
        <div class="calendar-rings" aria-hidden="true"><i v-for="ring in 14" :key="ring" /></div>
      </div>

      <ul class="calendar-list">
        <li
          v-for="entry in listed"
          :key="`${entry.payment.accountId}-${entry.payment.merchantKey}-${entry.date}`"
        >
          <button type="button" class="list-row" @click="emit('open', entry.payment)">
            <MerchantMark :description="entry.payment.name" />
            <span class="list-row-text">
              <strong
                ><bdi>{{ entry.payment.name }}</bdi></strong
              >
              <small class="flex items-center gap-1">
                {{ format(entry.date, { weekday: 'long', day: 'numeric', month: 'short' }) }}
                <Check
                  v-if="entry.status === 'charged'"
                  :size="12"
                  :stroke-width="3"
                  class="text-success"
                  :aria-label="t('charged')"
                />
              </small>
            </span>
            <span class="list-row-amount" dir="ltr">{{
              formatAmount(entry.amount, entry.payment.currencyCode)
            }}</span>
          </button>
        </li>
      </ul>
    </div>
  </section>
</template>

<style scoped>
.calendar-amounts {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 24px;
  margin-top: 4px;
}
.calendar-label-enter-active,
.calendar-label-leave-active {
  transition: opacity 120ms;
}
.calendar-label-enter-from,
.calendar-label-leave-to {
  opacity: 0;
}
.calendar-columns {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(260px, 340px);
  gap: 32px;
  align-items: start;
  margin-top: 28px;
}
.calendar-pad {
  position: relative;
  /* Sheets still on the pad show as thin edges below the page. */
  border-radius: var(--panel-radius);
  box-shadow:
    0 4px 0 -1px var(--surface),
    0 4px 0 0 var(--separator),
    0 8px 0 -3px var(--surface),
    0 8px 0 -2px var(--separator);
}
/* Unscoped descendants: the page flip fills the stage with copies of the page. */
.calendar-page {
  box-sizing: border-box;
  padding: 24px 20px 16px;
  border: 1px solid var(--separator);
  border-radius: var(--panel-radius);
  background: var(--surface);
}
.calendar-page header {
  display: flex;
  align-items: center;
  gap: 4px;
  margin-bottom: 12px;
}
.calendar-page h2 {
  flex: 1;
  padding-inline-start: 8px;
  font-size: 18px;
  font-weight: 600;
  color: var(--text-primary);
}
.calendar-page h2 span {
  font-weight: 400;
  color: var(--text-tertiary);
}
.calendar-arrow {
  display: grid;
  place-items: center;
  width: 36px;
  height: 36px;
  border-radius: 50%;
  color: var(--text-secondary);
  transition: background 120ms;
}
.calendar-arrow:hover:not(:disabled) {
  background: var(--bg-secondary);
  color: var(--text-primary);
}
.calendar-arrow:disabled {
  opacity: 0.35;
}
.calendar-grid {
  display: grid;
  grid-template-columns: repeat(7, minmax(0, 1fr));
}
.calendar-weekday {
  padding-block: 4px 8px;
  text-align: center;
  font-size: 12px;
  color: var(--text-tertiary);
}
.calendar-day {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  height: 46px;
  font-size: 14px;
  font-variant-numeric: tabular-nums;
  color: var(--text-primary);
}
.calendar-day.outside {
  color: var(--text-tertiary);
  opacity: 0.5;
}
.calendar-day.today > span {
  display: grid;
  place-items: center;
  width: 30px;
  height: 30px;
  border-radius: 50%;
  background: var(--text-primary);
  color: var(--surface);
}
.calendar-charge {
  border-radius: 12px;
}
.calendar-charge :deep(.merchant-mark) {
  flex: none;
  width: 32px;
  height: 32px;
  border-radius: 10px;
  rotate: -3deg;
  transition: transform 160ms cubic-bezier(0.22, 1, 0.36, 1);
}
.calendar-charge :deep(.merchant-mark + .merchant-mark) {
  margin-inline-start: -5px;
  rotate: 5deg;
  outline: 2px solid var(--surface);
}
/* Two charges share the day, so both logos stay readable. */
.calendar-charge :deep(.merchant-mark:has(+ .merchant-mark)),
.calendar-charge :deep(.merchant-mark + .merchant-mark) {
  width: 25px;
  height: 25px;
  border-radius: 8px;
}
.calendar-charge:hover :deep(.merchant-mark) {
  transform: translateY(-3px);
}
.calendar-charge[aria-pressed='true'] {
  background: var(--selection, var(--bg-secondary));
}
.calendar-badge {
  position: absolute;
  inset-block-end: 2px;
  inset-inline-start: calc(50% + 7px);
  display: flex;
  align-items: center;
  gap: 1px;
  padding: 0 4px;
  border-radius: 7px;
  background: var(--surface);
  color: var(--text-primary);
  font-size: 11px;
  font-weight: 600;
  line-height: 14px;
}
.calendar-badge.today {
  background: var(--text-primary);
  color: var(--surface);
}
.calendar-stage {
  position: absolute;
  z-index: 2;
  inset: 0;
  pointer-events: none;
  perspective: 1500px;
  perspective-origin: 50% 30%;
}
.calendar-stage > .calendar-page {
  position: absolute;
  inset: 0;
}
.calendar-stage :deep(.flip-sheet) {
  position: absolute;
  inset: 0;
  transform-origin: 50% 0;
  transform-style: preserve-3d;
}
.calendar-stage :deep(.flip-strip) {
  position: absolute;
  inset: 0 0 auto;
  transform-origin: 50% 0;
  transform-style: preserve-3d;
  will-change: transform;
}
.calendar-stage :deep(.flip-face) {
  position: absolute;
  inset: 0;
  overflow: hidden;
  backface-visibility: hidden;
}
.calendar-stage :deep(.flip-back) {
  background: var(--surface-overlay);
  transform: rotateX(180deg);
}
.calendar-stage :deep(.flip-strip:last-child .flip-back) {
  border-radius: var(--panel-radius) var(--panel-radius) 0 0;
}
.calendar-stage :deep(.flip-shade) {
  position: absolute;
  inset: 0;
}
.calendar-stage :deep(.flip-shadow) {
  position: absolute;
  inset: 0 6px auto;
  height: 56px;
  background: linear-gradient(rgb(0 0 0 / 0.16), transparent);
  opacity: 0;
}
.calendar-rings {
  position: absolute;
  z-index: 3;
  inset: -9px 32px auto;
  display: flex;
  justify-content: space-between;
  pointer-events: none;
}
.calendar-rings i {
  width: 6px;
  height: 20px;
  border-radius: 3px;
  background: linear-gradient(90deg, #8c8f94, #e9eaec 45%, #74777d);
}
.calendar-list {
  max-height: 400px;
  margin-inline: -8px;
  padding-inline: 8px;
  overflow-y: auto;
}
@media (max-width: 860px) {
  .calendar-columns {
    grid-template-columns: minmax(0, 1fr);
  }
  .calendar-page {
    padding-inline: 10px;
  }
}
@media (prefers-reduced-motion: reduce) {
  .calendar-charge :deep(.merchant-mark),
  .calendar-label-enter-active,
  .calendar-label-leave-active {
    transition: none;
  }
}
</style>
