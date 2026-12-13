<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted } from 'vue';
import { getAccounts, getScrapeSessions, type Account, type ScrapeSession } from '../api/client';
import { useLiveScrape } from '../composables/useLiveScrape';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Play,
  Square,
  CheckCircle2,
  XCircle,
  Clock,
  Loader2,
  ChevronDown,
  Landmark,
  CreditCard,
  X,
} from 'lucide-vue-next';
import { formatDateTime } from '@/lib/format';
import { language, t } from '@/lib/language';

const copy = computed(() =>
  language.value === 'he'
    ? {
        syncAll: 'סנכרון כל החשבונות',
        syncing: 'מתחיל סנכרון…',
        accounts: 'חשבונות מחוברים',
        active: 'פעילים',
        lastSync: 'סנכרון אחרון',
        neverSynced: 'טרם סונכרן',
        syncAccount: 'סנכרון חשבון',
        bank: 'בנק',
        card: 'כרטיס אשראי',
        history: 'סנכרונים אחרונים',
        showAll: 'הצגת כל הסנכרונים',
        showLess: 'הצגת פחות',
        noHistory: 'אין סנכרונים עדיין',
        noHistoryHint: 'סנכרנו חשבון כדי לראות כאן את העדכונים. פרטי הגישה נשארים במחשב הזה.',
        noAccounts: 'אין חשבונות פעילים לסנכרון.',
        running: 'סנכרון מתבצע',
        starting: 'מתחיל סנכרון…',
        categorizingStage: 'מסווג תנועות…',
        finishingStage: 'מסיים סנכרון…',
        cancellingStage: 'מבטל…',
        stepFetch: 'שליפת תנועות',
        stepCategorize: 'סיווג',
        stepFinish: 'סיום',
        cancel: 'ביטול',
        queued: 'ממתין',
        scraping: 'מסנכרן…',
        waitingOtp: 'ממתין לקוד אימות…',
        waitingLogin: 'ממתין לכניסה…',
        done: 'הושלם',
        failed: 'נכשל',
        newItems: 'חדשות',
        categorized: 'סווגו',
        categorizationFailed: 'הסיווג נכשל',
        transactions: 'תנועות',
        scheduled: 'אוטומטי',
        single: 'חשבון בודד',
        manual: 'ידני',
        results: 'אין תוצאות',
        succeededCount: 'הצליחו',
        succeededOne: 'הצליח',
        failedCount: 'נכשלו',
        failedOne: 'נכשל',
        statusCompleted: 'הושלם',
        statusError: 'שגיאה',
        statusCancelled: 'בוטל',
        syncComplete: 'הסנכרון הושלם',
        syncWithErrors: 'הסנכרון הסתיים עם שגיאה',
        syncCancelled: 'הסנכרון בוטל',
      }
    : {
        syncAll: 'Sync all accounts',
        syncing: 'Starting sync…',
        accounts: 'Connected accounts',
        active: 'active',
        lastSync: 'Last synced',
        neverSynced: 'Not synced yet',
        syncAccount: 'Sync account',
        bank: 'Bank',
        card: 'Credit card',
        history: 'Recent syncs',
        showAll: 'Show all syncs',
        showLess: 'Show fewer',
        noHistory: 'No syncs yet',
        noHistoryHint: 'Sync an account to see updates here. Credentials stay on this computer.',
        noAccounts: 'No active accounts to sync.',
        running: 'Sync in progress',
        starting: 'Starting sync…',
        categorizingStage: 'Categorizing transactions…',
        finishingStage: 'Finishing sync…',
        cancellingStage: 'Cancelling…',
        stepFetch: 'Fetch',
        stepCategorize: 'Categorize',
        stepFinish: 'Finish',
        cancel: 'Cancel',
        queued: 'Queued',
        scraping: 'Syncing…',
        waitingOtp: 'Waiting for code…',
        waitingLogin: 'Waiting for sign-in…',
        done: 'Done',
        failed: 'Failed',
        newItems: 'new',
        categorized: 'categorized',
        categorizationFailed: 'Categorization failed',
        transactions: 'transactions',
        scheduled: 'Scheduled',
        single: 'Single account',
        manual: 'Manual',
        results: 'No results',
        succeededCount: 'succeeded',
        succeededOne: 'succeeded',
        failedCount: 'failed',
        failedOne: 'failed',
        statusCompleted: 'Completed',
        statusError: 'Error',
        statusCancelled: 'Cancelled',
        syncComplete: 'Sync complete',
        syncWithErrors: 'Sync finished with errors',
        syncCancelled: 'Sync cancelled',
      },
);

// ─── State ───
const accounts = ref<Account[]>([]);
const sessions = ref<ScrapeSession[]>([]);
const loading = ref(true);
const expandedSessions = ref<Set<number>>(new Set());
const showAllSessions = ref(false);

const {
  liveSession,
  lastOutcome,
  errorMessage,
  triggerLoading,
  elapsedSeconds,
  getAccountName,
  rememberAccounts,
  startAccountScrape,
  startScrapeAll,
  cancelLiveSession,
  dismissOutcome,
  clearError,
  onScrapeCompleted,
} = useLiveScrape();

const liveHeading = computed(() => {
  const stage = liveSession.value?.stage;
  if (stage === 'starting') return copy.value.starting;
  if (stage === 'categorizing') return copy.value.categorizingStage;
  if (stage === 'alerts') return copy.value.finishingStage;
  if (stage === 'cancelling') return copy.value.cancellingStage;
  return copy.value.running;
});

type StepState = 'pending' | 'active' | 'done' | 'error';

const liveSteps = computed<Array<{ key: string; label: string; state: StepState }>>(() => {
  const session = liveSession.value;
  if (!session) return [];
  const stage = session.stage;
  const fetchDone = stage === 'categorizing' || stage === 'alerts';
  const fetchHasError = Object.values(session.accounts).some((a) => a.status === 'error');
  const fetchState: StepState = fetchDone ? (fetchHasError ? 'error' : 'done') : 'active';
  const categorizeState: StepState =
    stage === 'categorizing'
      ? 'active'
      : stage === 'alerts'
        ? session.categorizationError
          ? 'error'
          : 'done'
        : 'pending';
  const finishState: StepState = stage === 'alerts' ? 'active' : 'pending';
  return [
    { key: 'fetch', label: copy.value.stepFetch, state: fetchState },
    { key: 'categorize', label: copy.value.stepCategorize, state: categorizeState },
    { key: 'finish', label: copy.value.stepFinish, state: finishState },
  ];
});

function formatDuration(ms: number): string {
  if (ms < 1000) return `${ms}ms`;
  const seconds = Math.round(ms / 1000);
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.floor(seconds / 60);
  const remainingSec = seconds % 60;
  return `${minutes}m ${remainingSec}s`;
}

function triggerLabel(trigger: string): string {
  if (trigger === 'scheduled') return copy.value.scheduled;
  if (trigger === 'single') return copy.value.single;
  return copy.value.manual;
}

function statusLabel(status: string): string {
  if (status === 'completed' || status === 'success') return copy.value.statusCompleted;
  if (status === 'error') return copy.value.statusError;
  if (status === 'cancelled') return copy.value.statusCancelled;
  return copy.value.running;
}

function sessionAccountNames(session: ScrapeSession): string {
  const logs = session.logs ?? [];
  if (logs.length === 0) return '';
  const names = [...new Set(logs.map((l) => l.accountName))];
  return names.join(', ');
}

function sessionSummary(session: ScrapeSession): string {
  const logs = session.logs ?? [];
  if (logs.length === 0) return copy.value.results;
  const ok = logs.filter((l) => l.status === 'success').length;
  const fail = logs.filter((l) => l.status === 'error').length;
  const totalFound = logs.reduce((sum, l) => sum + (l.transactionsFound ?? 0), 0);
  const totalNew = logs.reduce((sum, l) => sum + (l.transactionsNew ?? 0), 0);
  const parts: string[] = [];
  if (ok > 0) parts.push(`${ok} ${ok === 1 ? copy.value.succeededOne : copy.value.succeededCount}`);
  if (fail > 0) parts.push(`${fail} ${fail === 1 ? copy.value.failedOne : copy.value.failedCount}`);
  parts.push(`${totalFound} ${copy.value.transactions}`);
  if (totalNew > 0) parts.push(`${totalNew} ${copy.value.newItems}`);
  return parts.join(' · ');
}

function toggleExpand(sessionId: number) {
  if (expandedSessions.value.has(sessionId)) {
    expandedSessions.value.delete(sessionId);
  } else {
    expandedSessions.value.add(sessionId);
  }
}

// ─── Data loading ───
const loadFailed = ref(false);
async function loadData(showSkeleton = true) {
  if (showSkeleton) loading.value = true;
  loadFailed.value = false;
  try {
    const [accountsRes, sessionsRes] = await Promise.all([
      getAccounts(),
      getScrapeSessions({ limit: 50 }),
    ]);
    accounts.value = accountsRes.accounts;
    rememberAccounts(accountsRes.accounts);
    sessions.value = sessionsRes.sessions;
  } catch {
    loadFailed.value = true;
  } finally {
    loading.value = false;
  }
}

// ─── Actions ───
async function handleScrapeAll() {
  await startScrapeAll(activeAccounts.value).catch(() => {});
}

async function handleScrapeAccount(account: Account) {
  await startAccountScrape(account).catch(() => {});
}

let unsubscribeCompleted: (() => void) | null = null;
onMounted(() => {
  void loadData();
  unsubscribeCompleted = onScrapeCompleted(() => {
    void loadData(false);
  });
});

onUnmounted(() => {
  unsubscribeCompleted?.();
  unsubscribeCompleted = null;
});

const activeAccounts = computed(() => accounts.value.filter((a) => a.isActive));
const visibleSessions = computed(() =>
  showAllSessions.value ? sessions.value : sessions.value.slice(0, 8),
);
const latestSession = computed(() => sessions.value[0]);
</script>

<template>
  <div class="sync-page animate-fade-in-up">
    <Teleport to="#toolbar-actions">
      <Button
        size="sm"
        :disabled="triggerLoading || !!liveSession || loading || !activeAccounts.length"
        @click="handleScrapeAll"
      >
        <Loader2 v-if="triggerLoading" class="h-4 w-4 animate-spin" />
        <Play v-else class="h-4 w-4" />
        {{ triggerLoading ? copy.syncing : copy.syncAll }}
      </Button>
    </Teleport>

    <p v-if="loadFailed" class="ledger-notice" role="alert">
      {{ t('couldNotLoad') }} <button @click="loadData()">{{ t('retry') }}</button>
    </p>
    <div v-if="latestSession" class="sync-overview">
      <div class="sync-latest">
        <span class="sync-status-dot" :class="latestSession.status" />
        <span>{{ copy.lastSync }}</span>
        <strong>{{ formatDateTime(latestSession.startedAt) }}</strong>
        <span>· {{ statusLabel(latestSession.status) }}</span>
      </div>
    </div>

    <div v-if="errorMessage" role="alert" class="sync-error">
      <XCircle class="h-4 w-4 shrink-0" />
      <span>{{ errorMessage }}</span>
      <button type="button" :aria-label="copy.cancel" @click="clearError">×</button>
    </div>

    <section v-if="liveSession" class="sync-running" aria-live="polite">
      <div class="sync-section-heading">
        <h2><Loader2 class="h-4 w-4 animate-spin" />{{ liveHeading }}</h2>
        <div class="sync-running-actions">
          <span><Clock class="h-4 w-4" />{{ elapsedSeconds }}s</span>
          <Button
            v-if="liveSession.sessionId"
            variant="secondary"
            size="sm"
            :disabled="liveSession.stage === 'cancelling'"
            @click="cancelLiveSession"
          >
            <Square class="h-3.5 w-3.5" />{{
              liveSession.stage === 'cancelling' ? copy.cancellingStage : copy.cancel
            }}
          </Button>
        </div>
      </div>
      <ol class="sync-steps" aria-label="Sync progress">
        <li v-for="step in liveSteps" :key="step.key" class="sync-step" :class="`is-${step.state}`">
          <Loader2 v-if="step.state === 'active'" class="h-3.5 w-3.5 animate-spin" />
          <CheckCircle2 v-else-if="step.state === 'done'" class="h-3.5 w-3.5 text-success" />
          <XCircle v-else-if="step.state === 'error'" class="h-3.5 w-3.5 text-destructive" />
          <span v-else class="sync-step-dot" aria-hidden="true" />
          <span>{{ step.label }}</span>
        </li>
      </ol>
      <div class="sync-live-accounts">
        <div v-for="accountStatus in liveSession.accounts" :key="accountStatus.accountId">
          <Loader2
            v-if="
              accountStatus.status === 'scraping' ||
              accountStatus.status === 'waiting-otp' ||
              accountStatus.status === 'waiting-login'
            "
            class="h-4 w-4 animate-spin text-primary"
          />
          <CheckCircle2 v-else-if="accountStatus.status === 'done'" class="h-4 w-4 text-success" />
          <XCircle v-else-if="accountStatus.status === 'error'" class="h-4 w-4 text-destructive" />
          <Clock v-else class="h-4 w-4 text-text-tertiary" />
          <strong>{{ getAccountName(accountStatus.accountId) }}</strong>
          <span v-if="accountStatus.status === 'done'">
            {{ accountStatus.transactionsFound ?? 0 }} {{ copy.transactions }}
            <template v-if="accountStatus.transactionsNew"
              >· {{ accountStatus.transactionsNew }} {{ copy.newItems }}</template
            >
          </span>
          <span v-else-if="accountStatus.status === 'error'" class="text-destructive">{{
            accountStatus.error ?? copy.failed
          }}</span>
          <span v-else-if="accountStatus.status === 'waiting-otp'">{{ copy.waitingOtp }}</span>
          <span v-else-if="accountStatus.status === 'waiting-login'">{{ copy.waitingLogin }}</span>
          <span v-else>{{ accountStatus.status === 'queued' ? copy.queued : copy.scraping }}</span>
        </div>
      </div>
    </section>

    <section
      v-else-if="lastOutcome"
      class="sync-outcome"
      :class="`is-${lastOutcome.status}`"
      role="status"
      aria-live="polite"
    >
      <div class="sync-outcome-main">
        <CheckCircle2
          v-if="lastOutcome.status === 'completed'"
          class="h-4 w-4 shrink-0 text-success"
        />
        <XCircle
          v-else-if="lastOutcome.status === 'error'"
          class="h-4 w-4 shrink-0 text-destructive"
        />
        <Clock v-else class="h-4 w-4 shrink-0 text-text-tertiary" />
        <div class="sync-outcome-text">
          <strong>
            {{
              lastOutcome.status === 'completed'
                ? copy.syncComplete
                : lastOutcome.status === 'error'
                  ? copy.syncWithErrors
                  : copy.syncCancelled
            }}
          </strong>
          <span>
            {{ lastOutcome.transactionsFound }} {{ copy.transactions }}
            <template v-if="lastOutcome.transactionsNew > 0"
              >· {{ lastOutcome.transactionsNew }} {{ copy.newItems }}</template
            >
            <template v-if="!lastOutcome.categorizationError && lastOutcome.categorizedCount > 0"
              >· {{ lastOutcome.categorizedCount }} {{ copy.categorized }}</template
            >
          </span>
          <span v-if="lastOutcome.categorizationError" class="text-destructive">
            {{ copy.categorizationFailed }}: {{ lastOutcome.categorizationError }}
          </span>
        </div>
      </div>
      <button
        type="button"
        class="sync-outcome-dismiss"
        :aria-label="copy.cancel"
        @click="dismissOutcome"
      >
        <X :size="15" />
      </button>
    </section>

    <section class="sync-section">
      <div class="sync-section-heading">
        <h2>{{ copy.accounts }}</h2>
        <span class="sync-count">{{ activeAccounts.length }} {{ copy.active }}</span>
      </div>
      <div v-if="loading" class="sync-skeleton">
        <Skeleton v-for="i in 3" :key="i" class="h-16 w-full" />
      </div>
      <p v-else-if="!loadFailed && !activeAccounts.length" class="sync-empty-inline">
        {{ copy.noAccounts }}
      </p>
      <div v-else class="workspace-surface sync-account-list">
        <div v-for="account in activeAccounts" :key="account.id" class="sync-account-row">
          <div class="sync-account-identity">
            <span class="sync-account-icon">
              <Landmark v-if="account.accountType === 'bank'" :size="18" />
              <CreditCard v-else :size="18" />
            </span>
            <span class="sync-account-name">
              <strong>{{ account.displayName }}</strong>
              <small>{{ account.accountType === 'bank' ? copy.bank : copy.card }}</small>
            </span>
          </div>
          <span class="sync-account-updated">
            {{ account.lastScrapedAt ? formatDateTime(account.lastScrapedAt) : copy.neverSynced }}
          </span>
          <Button
            variant="secondary"
            size="sm"
            :aria-label="`${copy.syncAccount}: ${account.displayName}`"
            :disabled="triggerLoading || !!liveSession"
            @click="handleScrapeAccount(account)"
          >
            <Play class="h-3.5 w-3.5" />{{ copy.syncAccount }}
          </Button>
        </div>
      </div>
    </section>

    <section class="sync-section sync-history">
      <div class="sync-section-heading">
        <h2>{{ copy.history }}</h2>
        <button
          v-if="sessions.length > 8"
          type="button"
          class="sync-show-more"
          @click="showAllSessions = !showAllSessions"
        >
          {{ showAllSessions ? copy.showLess : copy.showAll }}
        </button>
      </div>
      <div v-if="loading" class="sync-skeleton">
        <Skeleton v-for="i in 3" :key="i" class="h-16 w-full" />
      </div>
      <div v-else-if="!loadFailed && !sessions.length" class="scrape-empty">
        <Landmark :size="28" :stroke-width="1.6" />
        <h3>{{ copy.noHistory }}</h3>
        <p>{{ copy.noHistoryHint }}</p>
      </div>
      <div v-else class="workspace-surface sync-session-list">
        <div v-for="session in visibleSessions" :key="session.id" class="sync-session">
          <button
            type="button"
            class="sync-session-button"
            :aria-expanded="expandedSessions.has(session.id)"
            @click="toggleExpand(session.id)"
          >
            <span class="sync-status-icon" :class="session.status">
              <CheckCircle2 v-if="session.status === 'completed'" :size="17" />
              <XCircle v-else-if="session.status === 'error'" :size="17" />
              <Loader2 v-else-if="session.status === 'running'" :size="17" class="animate-spin" />
              <Clock v-else :size="17" />
            </span>
            <span class="sync-session-main">
              <strong
                >{{ triggerLabel(session.trigger) }} · {{ statusLabel(session.status) }}</strong
              >
              <small>{{ sessionAccountNames(session) || copy.results }}</small>
            </span>
            <span class="sync-session-result">{{ sessionSummary(session) }}</span>
            <time class="sync-session-time">{{ formatDateTime(session.startedAt) }}</time>
            <ChevronDown
              :size="17"
              class="sync-session-chevron"
              :class="{ open: expandedSessions.has(session.id) }"
            />
          </button>
          <div
            v-if="expandedSessions.has(session.id) && session.logs.length"
            class="sync-session-logs"
          >
            <div v-for="log in session.logs" :key="log.id">
              <CheckCircle2 v-if="log.status === 'success'" :size="16" class="text-success" />
              <XCircle v-else :size="16" class="text-destructive" />
              <strong>{{ log.accountName }}</strong>
              <span v-if="log.status === 'success'"
                >{{ log.transactionsFound }} {{ copy.transactions }} ·
                {{ log.transactionsNew ?? 0 }} {{ copy.newItems }}</span
              >
              <span v-else class="text-destructive">{{
                log.errorMessage ?? log.errorType ?? copy.failed
              }}</span>
              <small v-if="log.durationMs">{{ formatDuration(log.durationMs) }}</small>
            </div>
          </div>
        </div>
      </div>
    </section>
  </div>
</template>

<style scoped>
.sync-account-row,
.sync-session-button {
  padding: 16px;
}
.sync-latest {
  flex-wrap: wrap;
  white-space: normal;
}
.sync-account-name strong,
.sync-session-main strong {
  overflow-wrap: anywhere;
  white-space: normal;
}
.sync-session-main small {
  white-space: normal;
  line-height: 1.5;
}
.sync-section-heading h2 {
  font-size: 16px;
}
.sync-account-icon {
  background: transparent;
  border-radius: 0;
}
.sync-account-name strong,
.sync-session-main strong {
  font-size: 14px;
}
.sync-running {
  padding: 24px;
  background: transparent;
  border: 0;
  border-block: 1px solid var(--separator);
  border-radius: 0;
}
.sync-steps {
  display: flex;
  flex-wrap: wrap;
  gap: 8px 18px;
  list-style: none;
  margin: 0 0 14px;
  padding: 0;
}
.sync-step {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  color: var(--text-tertiary);
}
.sync-step.is-active {
  color: var(--text-primary);
  font-weight: 600;
}
.sync-step.is-done {
  color: var(--text-secondary);
}
.sync-step.is-error {
  color: var(--destructive, #ef4444);
}
.sync-step-dot {
  width: 6px;
  height: 6px;
  border-radius: 999px;
  background: var(--separator);
}
.sync-outcome {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  margin-top: 20px;
  padding: 14px 16px;
  border: 1px solid var(--separator);
  border-radius: 10px;
  background: var(--bg-secondary);
  font-size: 13px;
}
.sync-outcome.is-error {
  border-color: color-mix(in srgb, var(--destructive, #ef4444) 35%, transparent);
}
.sync-outcome-main {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  min-width: 0;
}
.sync-outcome-text {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 4px 10px;
  min-width: 0;
}
.sync-outcome-text span {
  color: var(--text-secondary);
  overflow-wrap: anywhere;
}
.sync-outcome-dismiss {
  color: var(--text-secondary);
  padding: 2px;
  cursor: pointer;
}
.sync-outcome-dismiss:hover {
  color: var(--text-primary);
}
.sync-session-logs {
  padding: 12px 24px;
  background: transparent;
}
.sync-section-heading {
  flex-wrap: wrap;
  gap: 12px;
}
.sync-live-accounts > div,
.sync-session-logs > div {
  flex-wrap: wrap;
  padding-block: 8px;
}
.sync-live-accounts > div > svg,
.sync-session-logs > div > svg {
  flex-shrink: 0;
}
.sync-live-accounts span,
.sync-session-logs span {
  min-width: 0;
  overflow-wrap: anywhere;
}
@media (max-width: 600px) {
  .sync-session-button {
    display: grid;
    grid-template-columns: 28px minmax(0, 1fr) 18px;
    gap: 4px 8px;
  }
  .sync-status-icon {
    grid-column: 1;
    grid-row: 1 / 4;
  }
  .sync-session-main {
    grid-column: 2;
  }
  .sync-session-result {
    display: block;
    grid-column: 2;
  }
  .sync-session-time {
    grid-column: 2;
    width: auto;
    text-align: start;
  }
  .sync-session-chevron {
    grid-column: 3;
    grid-row: 1 / 4;
  }
  .sync-live-accounts > div > span,
  .sync-session-logs > div > span {
    flex-basis: 100%;
    padding-inline-start: 26px;
  }
}
</style>
