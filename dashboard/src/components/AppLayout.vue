<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import {
  Activity,
  AlertCircle,
  Bell,
  Building2,
  CheckCircle2,
  Compass,
  Home,
  Loader2,
  MessageCircle,
  Receipt,
  Repeat2,
  Settings,
  Square,
  Tag,
  TrendingUp,
  Wallet,
  X,
} from 'lucide-vue-next';
import { getSettings, toggleDemoMode } from '../api/client';
import { useReviewCount } from '../composables/useReviewCount';
import { mountLiveScrape, useLiveScrape } from '../composables/useLiveScrape';
import { language, t, type LanguageLabel } from '@/lib/language';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

const desktop = (window as typeof window & { electronAPI?: { platform?: string } }).electronAPI;
const isElectron = !!desktop;
const shortcutModifier = desktop?.platform === 'darwin' ? '⌘' : 'Ctrl+';
const route = useRoute();
const router = useRouter();
const mainEl = ref<HTMLElement | null>(null);
const { reviewCount, refresh: refreshReviewCount } = useReviewCount();
const {
  liveSession,
  lastOutcome,
  elapsedSeconds,
  otpFlow,
  getAccountName,
  cancelLiveSession,
  dismissOutcome,
} = useLiveScrape();
const {
  otpLabel: otpAccountName,
  otpCode,
  otpError,
  manualLoginError,
  otpSubmitting,
  otpDialogOpen: otpDialog,
  handleOtpSubmit,
  manualLoginLabel: manualLoginAccountName,
  manualLoginSubmitting,
  manualLoginDialogOpen: manualLoginDialog,
  handleManualLoginConfirm,
} = otpFlow;
const demoMode = ref(false);
let unmountLiveScrape: (() => void) | null = null;

const showGlobalSyncBar = computed(
  () => route.path !== '/scraping' && (liveSession.value !== null || lastOutcome.value !== null),
);

const globalSyncText = computed(() => {
  const he = language.value === 'he';
  const session = liveSession.value;
  if (session) {
    const entries = Object.values(session.accounts);
    const waitingOtp = entries.find((a) => a.status === 'waiting-otp');
    if (waitingOtp) {
      const name = getAccountName(waitingOtp.accountId);
      return he ? `ממתין לקוד אימות — ${name}` : `Waiting for code — ${name}`;
    }
    const waitingLogin = entries.find((a) => a.status === 'waiting-login');
    if (waitingLogin) {
      const name = getAccountName(waitingLogin.accountId);
      return he ? `ממתין לכניסה — ${name}` : `Waiting for sign-in — ${name}`;
    }
    if (session.stage === 'starting') return he ? 'מתחיל סנכרון…' : 'Starting sync…';
    if (session.stage === 'cancelling') return he ? 'מבטל סנכרון…' : 'Cancelling sync…';
    if (session.stage === 'categorizing') {
      const count = session.transactionsNew ?? 0;
      return he
        ? count > 0
          ? `מסווג ${count} תנועות חדשות…`
          : 'מסווג תנועות…'
        : count > 0
          ? `Categorizing ${count} new transactions…`
          : 'Categorizing transactions…';
    }
    if (session.stage === 'alerts') return he ? 'מסיים סנכרון…' : 'Finishing sync…';
    const current = entries.find((a) => a.status === 'scraping');
    const done = entries.filter((a) => a.status === 'done' || a.status === 'error').length;
    const total = entries.length;
    if (current) {
      const name = getAccountName(current.accountId);
      const progress = total > 1 ? ` (${done + 1}/${total})` : '';
      return he ? `מסנכרן ${name}${progress}…` : `Syncing ${name}${progress}…`;
    }
    return he ? 'סנכרון מתבצע…' : 'Sync in progress…';
  }
  const outcome = lastOutcome.value;
  if (!outcome) return '';
  if (outcome.status === 'cancelled') return he ? 'הסנכרון בוטל' : 'Sync cancelled';
  const parts: string[] = [];
  if (outcome.transactionsNew > 0) {
    parts.push(he ? `${outcome.transactionsNew} חדשות` : `${outcome.transactionsNew} new`);
  } else if (outcome.transactionsFound > 0) {
    parts.push(
      he ? `${outcome.transactionsFound} תנועות` : `${outcome.transactionsFound} transactions`,
    );
  }
  if (outcome.categorizationError) {
    parts.push(
      he
        ? `סיווג נכשל: ${outcome.categorizationError}`
        : `Categorization failed: ${outcome.categorizationError}`,
    );
  } else if (outcome.categorizedCount > 0) {
    parts.push(
      he ? `${outcome.categorizedCount} סווגו` : `${outcome.categorizedCount} categorized`,
    );
  } else if (outcome.status === 'error' && outcome.error) {
    parts.push(outcome.error);
  }
  const prefix =
    outcome.status === 'error'
      ? he
        ? 'הסנכרון הסתיים עם שגיאה'
        : 'Sync finished with errors'
      : he
        ? 'הסנכרון הושלם'
        : 'Sync complete';
  return parts.length ? `${prefix} · ${parts.join(' · ')}` : prefix;
});
const primary = [
  { path: '/', label: 'home', icon: Home, shortcut: '1' },
  { path: '/transactions', label: 'activity', icon: Receipt, shortcut: '2' },
  { path: '/explore', label: 'explore', icon: Compass, shortcut: '3' },
  { path: '/chat', label: 'advisor', icon: MessageCircle, shortcut: '4' },
] as const;
const money = [
  { path: '/insights', label: 'review', icon: CheckCircle2 },
  { path: '/budgets', label: 'budgets', icon: Wallet },
  { path: '/recurring-payments', label: 'subscriptions', icon: Repeat2 },
  { path: '/net-worth', label: 'netWorth', icon: TrendingUp },
] as const;
const manage = [
  { path: '/accounts', label: 'accounts', icon: Building2 },
  { path: '/categories', label: 'categories', icon: Tag },
  { path: '/alerts', label: 'alerts', icon: Bell },
  { path: '/scraping', label: 'scraping', icon: Activity },
] as const;
const pageTitles: Record<string, LanguageLabel> = {
  '/': 'home',
  '/transactions': 'activity',
  '/explore': 'explore',
  '/explore/monthly-comparison': 'monthlySpending',
  '/cash-flow': 'cashFlow',
  '/chat': 'advisor',
  '/insights': 'review',
  '/budgets': 'budgets',
  '/recurring-payments': 'subscriptions',
  '/net-worth': 'netWorth',
  '/categories': 'categories',
  '/accounts': 'accounts',
  '/alerts': 'alerts',
  '/scraping': 'scraping',
  '/settings': 'settings',
};
const pageTitle = computed(() => {
  const title = pageTitles[route.path];
  return (
    (title ? t(title) : undefined) ??
    (route.path.startsWith('/explore/category/')
      ? t('categorySpending')
      : route.path.startsWith('/explore/merchant/')
        ? t('merchant')
        : route.path.startsWith('/net-worth/')
          ? t('assetDetails')
          : 'Money Monitor')
  );
});
const activityWorkspace = computed(() => route.path === '/transactions');
function isActive(path: string) {
  if (path === '/explore' && route.path === '/cash-flow') return true;
  return path === '/'
    ? route.path === '/'
    : route.path === path || route.path.startsWith(`${path}/`);
}
function onShortcut(event: KeyboardEvent) {
  if (
    !isElectron ||
    event.defaultPrevented ||
    document.querySelector('[role="dialog"], [role="alertdialog"], [role="listbox"]')
  )
    return;
  if (!(event.metaKey || event.ctrlKey) || event.altKey || event.shiftKey) return;
  if (
    event.target instanceof HTMLElement &&
    event.target.closest('input, textarea, [contenteditable]')
  )
    return;
  const target = primary.find((item) => item.shortcut === event.key);
  if (!target) return;
  event.preventDefault();
  router.push(target.path);
}
const removeAfterEach = router.afterEach((to, from, failure) => {
  if (!failure && to.path !== from.path) mainEl.value?.scrollTo(0, 0);
});
onUnmounted(() => {
  removeAfterEach();
  window.removeEventListener('keydown', onShortcut);
  unmountLiveScrape?.();
  unmountLiveScrape = null;
});
onMounted(async () => {
  window.addEventListener('keydown', onShortcut);
  unmountLiveScrape = mountLiveScrape();
  try {
    const [, settings] = await Promise.all([refreshReviewCount(), getSettings()]);
    demoMode.value = settings.demoMode;
  } catch {
    /* Home and navigation remain available if settings fail. */
  }
});
async function exitDemo() {
  try {
    await toggleDemoMode(false);
    window.location.reload();
  } catch {
    /* The settings page can show the underlying error. */
  }
}
</script>

<template>
  <div
    class="app-shell"
    :class="{ 'in-electron': isElectron, 'activity-workspace': activityWorkspace }"
  >
    <aside class="app-sidebar" :aria-label="t('mainNavigation')">
      <div v-if="isElectron" class="window-drag" />
      <RouterLink to="/" class="app-brand" aria-label="Money Monitor home">
        <img src="/icon-192.png" alt="" /><span>Money Monitor</span>
      </RouterLink>
      <nav class="sidebar-scroll">
        <div class="nav-group primary-nav">
          <RouterLink
            v-for="item in primary"
            :key="item.path"
            :to="item.path"
            class="nav-link"
            :class="{ active: isActive(item.path) }"
            :aria-current="isActive(item.path) ? 'page' : undefined"
            :title="t(item.label)"
            :aria-label="t(item.label)"
          >
            <component :is="item.icon" :size="17" :stroke-width="1.65" />
            <span>{{ t(item.label) }}</span
            ><kbd v-if="isElectron" aria-hidden="true"
              >{{ shortcutModifier }}{{ item.shortcut }}</kbd
            >
          </RouterLink>
        </div>
        <div class="nav-group secondary-nav" role="group" :aria-label="t('planning')">
          <p class="nav-heading" aria-hidden="true">{{ t('planning') }}</p>
          <RouterLink
            v-for="item in money"
            :key="item.path"
            :to="item.path"
            class="nav-link"
            :class="{ active: isActive(item.path) }"
            :aria-current="isActive(item.path) ? 'page' : undefined"
            :title="t(item.label)"
            :aria-label="t(item.label)"
          >
            <component :is="item.icon" :size="17" :stroke-width="1.65" />
            <span>{{ t(item.label) }}</span>
            <span v-if="item.path === '/insights' && reviewCount" class="nav-count">{{
              reviewCount
            }}</span>
          </RouterLink>
        </div>
        <div class="nav-group secondary-nav management-nav" role="group" :aria-label="t('manage')">
          <p class="nav-heading">{{ t('manage') }}</p>
          <RouterLink
            v-for="item in manage"
            :key="item.path"
            :to="item.path"
            class="nav-link"
            :class="{ active: isActive(item.path) }"
            :aria-current="isActive(item.path) ? 'page' : undefined"
            :title="t(item.label)"
            :aria-label="t(item.label)"
          >
            <component :is="item.icon" :size="17" :stroke-width="1.65" /><span>{{
              t(item.label)
            }}</span>
            <span
              v-if="item.path === '/scraping' && liveSession"
              class="sync-nav-dot"
              aria-hidden="true"
            />
          </RouterLink>
        </div>
      </nav>
      <div class="sidebar-bottom">
        <RouterLink
          to="/settings"
          class="nav-link"
          :class="{ active: isActive('/settings') }"
          :aria-current="isActive('/settings') ? 'page' : undefined"
          :title="t('settings')"
          :aria-label="t('settings')"
        >
          <Settings :size="17" /><span>{{ t('settings') }}</span>
        </RouterLink>
      </div>
    </aside>

    <div class="app-content">
      <div v-if="demoMode" class="demo-banner">
        <span class="demo-dot" /> {{ t('viewingSampleData') }}
        <button @click="exitDemo">{{ t('exitDemo') }}</button>
      </div>
      <div
        v-if="showGlobalSyncBar"
        class="live-sync-bar"
        :class="{
          'is-error': !liveSession && lastOutcome?.status === 'error',
          'is-done': !liveSession && lastOutcome?.status === 'completed',
        }"
        role="status"
        aria-live="polite"
      >
        <div class="live-sync-bar-main">
          <Loader2 v-if="liveSession" :size="14" class="animate-spin shrink-0" />
          <AlertCircle
            v-else-if="lastOutcome?.status === 'error'"
            :size="14"
            class="shrink-0 text-destructive"
          />
          <CheckCircle2 v-else :size="14" class="shrink-0 text-success" />
          <span class="live-sync-bar-text">{{ globalSyncText }}</span>
          <span v-if="liveSession" class="live-sync-bar-elapsed">{{ elapsedSeconds }}s</span>
        </div>
        <div class="live-sync-bar-actions">
          <RouterLink to="/scraping" class="live-sync-bar-link">{{
            language === 'he' ? 'פרטים' : 'Details'
          }}</RouterLink>
          <button
            v-if="liveSession?.sessionId"
            type="button"
            class="live-sync-bar-btn"
            :disabled="liveSession.stage === 'cancelling'"
            @click="cancelLiveSession"
          >
            <Square :size="11" />{{ language === 'he' ? 'ביטול' : 'Cancel' }}
          </button>
          <button
            v-if="!liveSession && lastOutcome"
            type="button"
            class="live-sync-bar-dismiss"
            :aria-label="t('cancel')"
            @click="dismissOutcome"
          >
            <X :size="14" />
          </button>
        </div>
      </div>
      <div class="content-toolbar" :style="isElectron ? '-webkit-app-region: drag' : undefined">
        <span class="toolbar-title" aria-hidden="true">{{ pageTitle }}</span>
        <div id="toolbar-actions" class="toolbar-actions" style="-webkit-app-region: no-drag" />
      </div>
      <main ref="mainEl" class="content-scroll">
        <div class="content-inner">
          <h1 class="sr-only">{{ pageTitle }}</h1>
          <slot />
        </div>
      </main>
    </div>

    <Dialog v-model:open="otpDialog">
      <DialogContent :aria-describedby="undefined">
        <DialogHeader>
          <DialogTitle>
            {{
              language === 'he'
                ? `קוד אימות — ${otpAccountName}`
                : `Verification code — ${otpAccountName}`
            }}
          </DialogTitle>
        </DialogHeader>
        <div class="space-y-4 py-2">
          <Input
            v-model="otpCode"
            :disabled="otpSubmitting"
            :aria-label="language === 'he' ? 'קוד אימות' : 'Verification code'"
            inputmode="numeric"
            autocomplete="one-time-code"
            :placeholder="language === 'he' ? 'הזינו קוד אימות' : 'Enter OTP code'"
            @keyup.enter="handleOtpSubmit"
          />
        </div>
        <p v-if="otpError" class="text-sm text-destructive" role="alert">{{ otpError }}</p>
        <DialogFooter>
          <Button
            variant="filled"
            :disabled="otpSubmitting || !otpCode.trim()"
            @click="handleOtpSubmit"
          >
            <Loader2 v-if="otpSubmitting" class="mr-2 h-4 w-4 animate-spin" />
            {{ language === 'he' ? 'אישור' : 'Submit' }}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>

    <Dialog v-model:open="manualLoginDialog">
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {{
              language === 'he'
                ? `כניסה ידנית — ${manualLoginAccountName}`
                : `Sign in — ${manualLoginAccountName}`
            }}
          </DialogTitle>
        </DialogHeader>
        <div class="py-2">
          <DialogDescription class="text-[14px] text-text-secondary">
            {{
              language === 'he'
                ? 'השלימו את ההתחברות בחלון הדפדפן שנפתח ולחצו על סיום.'
                : 'Complete sign-in in the open browser window, then click Done.'
            }}
          </DialogDescription>
        </div>
        <p v-if="manualLoginError" class="text-sm text-destructive" role="alert">
          {{ manualLoginError }}
        </p>
        <DialogFooter>
          <Button
            variant="filled"
            :disabled="manualLoginSubmitting"
            @click="handleManualLoginConfirm"
          >
            <Loader2 v-if="manualLoginSubmitting" class="mr-2 h-4 w-4 animate-spin" />
            {{ language === 'he' ? 'סיום' : 'Done' }}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  </div>
</template>

<style scoped>
.sync-nav-dot {
  width: 7px;
  height: 7px;
  margin-inline-start: auto;
  border-radius: 999px;
  background: var(--accent);
  animation: sync-pulse 1.6s ease-in-out infinite;
}
@keyframes sync-pulse {
  0%,
  100% {
    opacity: 1;
  }
  50% {
    opacity: 0.35;
  }
}
.live-sync-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  min-height: 36px;
  padding: 6px 20px;
  border-bottom: 1px solid var(--separator);
  background: var(--accent-15);
  color: var(--text-primary);
  font-size: 12px;
}
.live-sync-bar.is-done {
  background: var(--bg-secondary);
}
.live-sync-bar.is-error {
  background: color-mix(in srgb, var(--destructive, #ef4444) 12%, transparent);
}
.live-sync-bar-main,
.live-sync-bar-actions {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}
.live-sync-bar-text {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.live-sync-bar-elapsed {
  color: var(--text-secondary);
  font-variant-numeric: tabular-nums;
  flex-shrink: 0;
}
.live-sync-bar-link {
  color: var(--accent);
  font-weight: 600;
  text-decoration: none;
  flex-shrink: 0;
}
.live-sync-bar-link:hover {
  text-decoration: underline;
}
.live-sync-bar-btn {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 2px 8px;
  border: 1px solid var(--separator);
  border-radius: 6px;
  background: transparent;
  color: var(--text-secondary);
  font-size: 11px;
  cursor: pointer;
}
.live-sync-bar-btn:hover {
  color: var(--text-primary);
}
.live-sync-bar-dismiss {
  display: inline-flex;
  align-items: center;
  padding: 2px;
  color: var(--text-secondary);
  cursor: pointer;
}
.live-sync-bar-dismiss:hover {
  color: var(--text-primary);
}
</style>
