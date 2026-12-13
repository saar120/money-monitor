<script setup lang="ts">
import { useFormOperation } from '@/composables/useFormOperation';
import { computed, ref, onMounted, onScopeDispose } from 'vue';
import {
  getAlertSettings,
  updateAlertSettings,
  resetAlertSettings,
  sendTestAlert,
  type AlertSettings,
} from '../api/client';
import { SettingsGroup, SettingsRow } from '@/components/ui/settings-group';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { CheckCircle, AlertCircle, RotateCcw, SendHorizonal } from 'lucide-vue-next';
import { language, t } from '@/lib/language';
const copy = computed(() =>
  language.value === 'he'
    ? {
        reset: 'איפוס',
        test: 'בדיקה',
        sending: 'שולח…',
        save: 'שמירה',
        saving: 'שומר…',
        saved: 'ההגדרות נשמרו',
        resetDone: 'ברירות המחדל שוחזרו',
        sent: 'התראת בדיקה נשלחה לטלגרם',
        enabled: 'התראות פעילות',
        enabledHint: 'התראות לטלגרם על פעילות שדורשת תשומת לב',
        activity: 'אחרי סנכרון',
        activityHint: 'בדיקה של תנועות חדשות ושינויים חריגים',
        largeCharge: 'סכום חיוב גדול (₪)',
        unusual: 'שינוי חריג בהוצאות (%)',
        errors: 'שגיאות סנכרון',
        monthly: 'סיכום חודשי',
        monthlyHint: 'סקירה של החודש הקודם',
        monthlyEnabled: 'שליחת סיכום',
        day: 'יום בחודש',
      }
    : {
        reset: 'Reset',
        test: 'Send test',
        sending: 'Sending…',
        save: 'Save',
        saving: 'Saving…',
        saved: 'Settings saved',
        resetDone: 'Defaults restored',
        sent: 'Test alert sent to Telegram',
        enabled: 'Alerts enabled',
        enabledHint: 'Telegram notifications for activity that needs attention',
        activity: 'After sync',
        activityHint: 'Review new transactions and unusual changes',
        largeCharge: 'Large charge (₪)',
        unusual: 'Unusual spending change (%)',
        errors: 'Sync errors',
        monthly: 'Monthly summary',
        monthlyHint: 'A review of the previous month',
        monthlyEnabled: 'Send summary',
        day: 'Day of month',
      },
);

const loading = ref(true);
const loadFailed = ref(false);
const operation = useFormOperation();
const saving = operation.pending;
const error = ref('');
const success = ref('');
const pendingAction = computed(() =>
  operation.state.value.phase === 'submitting' ? operation.state.value.operation.target : null,
);
let successTimer: ReturnType<typeof setTimeout> | undefined;
let alive = true;
onScopeDispose(() => {
  alive = false;
  clearTimeout(successTimer);
});
function showSuccess(value: string) {
  clearTimeout(successTimer);
  success.value = value;
  successTimer = setTimeout(() => {
    success.value = '';
  }, 3000);
}

const settings = ref<AlertSettings>({
  enabled: true,
  largeChargeThreshold: 500,
  unusualSpendingPercent: 30,
  monthlySummary: { enabled: true, dayOfMonth: 1 },
  reportScrapeErrors: true,
});

onMounted(load);
async function load() {
  loading.value = true;
  loadFailed.value = false;
  error.value = '';
  try {
    const data = await getAlertSettings();
    if (!alive) return;
    settings.value = data;
  } catch {
    loadFailed.value = true;
  } finally {
    loading.value = false;
  }
}

async function save() {
  if (saving.value || loading.value || loadFailed.value) return;
  clearTimeout(successTimer);
  error.value = '';
  success.value = '';
  const outcome = await operation.run(
    'save',
    JSON.parse(JSON.stringify(settings.value)) as AlertSettings,
    (draft) => updateAlertSettings(draft),
  );
  if (outcome.status === 'accepted') {
    settings.value = outcome.result;
    showSuccess(copy.value.saved);
  } else if (outcome.status === 'failed')
    error.value = outcome.error instanceof Error ? outcome.error.message : 'Request failed';
}

async function reset() {
  if (saving.value || loading.value || loadFailed.value) return;
  clearTimeout(successTimer);
  error.value = '';
  success.value = '';
  const outcome = await operation.run(
    'reset',
    JSON.parse(JSON.stringify(settings.value)) as AlertSettings,
    () => resetAlertSettings(),
  );
  if (outcome.status === 'accepted') {
    settings.value = outcome.result;
    showSuccess(copy.value.resetDone);
  } else if (outcome.status === 'failed')
    error.value = outcome.error instanceof Error ? outcome.error.message : 'Request failed';
}

async function testAlert() {
  if (saving.value || loading.value || loadFailed.value) return;
  clearTimeout(successTimer);
  error.value = '';
  success.value = '';
  const outcome = await operation.run(
    'test',
    JSON.parse(JSON.stringify(settings.value)) as AlertSettings,
    () => sendTestAlert(),
  );
  if (outcome.status === 'accepted') {
    showSuccess(copy.value.sent);
  } else if (outcome.status === 'failed')
    error.value = outcome.error instanceof Error ? outcome.error.message : 'Request failed';
}
</script>

<template>
  <div class="alerts-page w-full min-w-0 space-y-7 pb-6">
    <Teleport v-if="!loading && !loadFailed" to="#toolbar-actions">
      <div class="flex flex-wrap items-center gap-2">
        <div v-if="success" class="flex items-center gap-1.5 text-[14px] text-success">
          <CheckCircle class="h-3.5 w-3.5" />
          {{ success }}
        </div>
        <div v-if="error" class="flex items-center gap-1.5 text-[14px] text-destructive">
          <AlertCircle class="h-3.5 w-3.5" />
          {{ error }}
        </div>
        <Button variant="secondary" size="sm" :disabled="saving" @click="reset">
          <RotateCcw class="h-3 w-3 mr-1.5" />
          {{ copy.reset }}
        </Button>
        <Button variant="secondary" size="sm" :disabled="saving" @click="testAlert">
          <SendHorizonal class="h-3 w-3 mr-1.5" />
          {{ pendingAction === 'test' ? copy.sending : copy.test }}
        </Button>
        <Button variant="filled" size="sm" :disabled="saving" @click="save">
          {{ pendingAction === 'save' ? copy.saving : copy.save }}
        </Button>
      </div>
    </Teleport>

    <p v-if="loadFailed" class="ledger-notice" role="alert">
      {{ t('couldNotLoad') }} <button @click="load">{{ t('retry') }}</button>
    </p>
    <template v-else-if="!loading">
      <SettingsGroup>
        <SettingsRow :label="copy.enabled" :description="copy.enabledHint">
          <Switch v-model="settings.enabled" :disabled="saving" />
        </SettingsRow>
      </SettingsGroup>

      <SettingsGroup
        :title="copy.activity"
        :description="copy.activityHint"
        :class="{ 'opacity-50 pointer-events-none': !settings.enabled }"
      >
        <SettingsRow :label="copy.largeCharge">
          <Input
            v-model.number="settings.largeChargeThreshold"
            :disabled="saving || !settings.enabled"
            type="number"
            class="w-28"
            min="0"
          />
        </SettingsRow>
        <SettingsRow :label="copy.unusual">
          <Input
            v-model.number="settings.unusualSpendingPercent"
            :disabled="saving || !settings.enabled"
            type="number"
            class="w-28"
            min="10"
            max="200"
          />
        </SettingsRow>
        <SettingsRow :label="copy.errors">
          <Switch v-model="settings.reportScrapeErrors" :disabled="saving || !settings.enabled" />
        </SettingsRow>
      </SettingsGroup>

      <SettingsGroup
        :title="copy.monthly"
        :description="copy.monthlyHint"
        :class="{ 'opacity-50 pointer-events-none': !settings.enabled }"
      >
        <SettingsRow :label="copy.monthlyEnabled">
          <Switch
            v-model="settings.monthlySummary.enabled"
            :disabled="saving || !settings.enabled"
          />
        </SettingsRow>
        <SettingsRow v-if="settings.monthlySummary.enabled" :label="copy.day">
          <Input
            v-model.number="settings.monthlySummary.dayOfMonth"
            :disabled="saving || !settings.enabled"
            type="number"
            class="w-28"
            min="1"
            max="28"
          />
        </SettingsRow>
      </SettingsGroup>
    </template>

    <!-- Loading skeleton -->
    <template v-else>
      <div v-for="i in 3" :key="i" class="h-24 bg-bg-secondary animate-pulse rounded-xl" />
    </template>
  </div>
</template>

<style scoped>
.alerts-page {
  line-height: 1.6;
}
.alerts-page :deep(input) {
  min-height: var(--control-height);
}
</style>
