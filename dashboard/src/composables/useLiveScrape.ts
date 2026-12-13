import { computed, ref } from 'vue';
import {
  cancelScrapeSession,
  createScrapeEventSource,
  getAccounts,
  getScrapeSessions,
  triggerScrape,
  triggerScrapeAll,
  type Account,
  type LiveAccountProgress,
  type ScrapeStage,
} from '../api/client';
import { useOtpFlow } from './useOtpFlow';
import { useReviewCount } from './useReviewCount';

export type LiveScrapeStage = 'starting' | ScrapeStage;

export interface LiveAccountStatus {
  accountId: number;
  status: 'queued' | 'scraping' | 'waiting-otp' | 'waiting-login' | 'done' | 'error';
  transactionsFound?: number;
  transactionsNew?: number;
  durationMs?: number;
  error?: string;
}

export interface LiveScrapeSession {
  sessionId: number | null;
  clientRequestId?: number;
  trigger: string;
  accountIds: number[];
  accounts: Record<number, LiveAccountStatus>;
  startedAt: number;
  stage: LiveScrapeStage;
  status?: string;
  transactionsFound?: number;
  transactionsNew?: number;
  categorizedCount?: number;
  categorizationError?: string;
}

export interface ScrapeOutcome {
  sessionId: number;
  status: 'completed' | 'error' | 'cancelled';
  accountNames: string[];
  accountsSucceeded: number;
  accountsFailed: number;
  transactionsFound: number;
  transactionsNew: number;
  categorizedCount: number;
  categorizationError?: string;
  error?: string;
  finishedAt: number;
}

const liveSession = ref<LiveScrapeSession | null>(null);
const lastOutcome = ref<ScrapeOutcome | null>(null);
const errorMessage = ref<string | null>(null);
const triggerLoading = ref(false);
const elapsedSeconds = ref(0);
const accountNames = ref<Record<number, string>>({});

let elapsedTimer: ReturnType<typeof setInterval> | null = null;
let sseSource: ReturnType<typeof createScrapeEventSource> | null = null;
let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
let sseGeneration = 0;
let mountCount = 0;
let optimisticRequestSeq = 0;

const completedListeners = new Set<() => void>();

const otpFlow = useOtpFlow({
  onError: (msg) => {
    errorMessage.value = msg;
  },
  onOtpComplete: (id, sessionId) => {
    const session = liveSession.value;
    if (!session || (sessionId != null && session.sessionId !== sessionId)) return;
    const entry = session.accounts[id];
    if (entry?.status === 'waiting-otp') entry.status = 'scraping';
  },
  onManualLoginComplete: (id, sessionId) => {
    const session = liveSession.value;
    if (!session || (sessionId != null && session.sessionId !== sessionId)) return;
    const entry = session.accounts[id];
    if (entry?.status === 'waiting-login') entry.status = 'scraping';
  },
});

function startElapsedTimer(startedAt = Date.now()) {
  stopElapsedTimer();
  elapsedSeconds.value = Math.max(0, Math.floor((Date.now() - startedAt) / 1000));
  elapsedTimer = setInterval(() => {
    elapsedSeconds.value = Math.max(0, Math.floor((Date.now() - startedAt) / 1000));
  }, 1000);
}

function stopElapsedTimer() {
  if (elapsedTimer) {
    clearInterval(elapsedTimer);
    elapsedTimer = null;
  }
}

export function rememberAccounts(list: Account[]) {
  if (!list.length) return;
  const next = { ...accountNames.value };
  for (const account of list) {
    next[account.id] = account.displayName;
  }
  accountNames.value = next;
}

function getAccountName(id: number): string {
  return accountNames.value[id] ?? `Account #${id}`;
}

async function ensureAccountNames() {
  if (Object.keys(accountNames.value).length > 0) return;
  try {
    const res = await getAccounts();
    rememberAccounts(res.accounts);
  } catch {
    /* Fall back to Account #id if accounts cannot be loaded yet. */
  }
}

function toLiveAccountsMap(
  accountIds: number[],
  states?: Record<number, LiveAccountProgress>,
): Record<number, LiveAccountStatus> {
  const map: Record<number, LiveAccountStatus> = {};
  for (const id of accountIds) {
    const serverState = states?.[id];
    map[id] = serverState ? { ...serverState } : { accountId: id, status: 'queued' };
  }
  if (states) {
    for (const state of Object.values(states)) {
      map[state.accountId] = { ...state };
    }
  }
  return map;
}

async function hydrateActiveSession() {
  const attempt = sseGeneration;
  const previous = liveSession.value;
  await ensureAccountNames();
  try {
    const { activeSessions } = await getScrapeSessions({ limit: 1 });
    if (attempt !== sseGeneration || previous !== liveSession.value) return;
    const active = activeSessions[0];
    if (active) {
      const parsedIds: number[] = JSON.parse(active.accountIds);
      const startedAt = Date.parse(active.startedAt) || Date.now();
      liveSession.value = {
        sessionId: active.id,
        trigger: active.trigger,
        accountIds: parsedIds,
        accounts: toLiveAccountsMap(parsedIds, active.accountStates),
        startedAt,
        stage: active.stage ?? (active.status === 'cancelling' ? 'cancelling' : 'scraping'),
        status: active.status,
      };
      startElapsedTimer(startedAt);
    } else if (liveSession.value && liveSession.value.stage !== 'starting') {
      liveSession.value = null;
      stopElapsedTimer();
    }
  } catch {
    /* Leave current state intact if snapshot fails. */
  }
}

function handleSseEvent(data: Record<string, unknown>) {
  const type = data.type;
  if (type === 'connected') {
    const attempt = sseGeneration;
    void hydrateActiveSession().then(() => {
      if (attempt === sseGeneration) void otpFlow.rehydrate(getAccountName);
    });
    return;
  }

  if (type === 'session-started') {
    const accountIds = (data.accountIds as number[]) ?? [];
    const accountsMap: Record<number, LiveAccountStatus> = {};
    for (const id of accountIds) {
      accountsMap[id] = { accountId: id, status: 'queued' };
    }
    const startedAt =
      liveSession.value &&
      (liveSession.value.sessionId === null || liveSession.value.sessionId === data.sessionId)
        ? liveSession.value.startedAt
        : Date.now();
    lastOutcome.value = null;
    errorMessage.value = null;
    liveSession.value = {
      sessionId: data.sessionId as number,
      trigger: (data.trigger as string) ?? 'manual',
      accountIds,
      accounts: accountsMap,
      startedAt,
      stage: (data.stage as ScrapeStage | undefined) ?? 'scraping',
      status: 'running',
    };
    startElapsedTimer(startedAt);
    void ensureAccountNames();
    return;
  }

  if (type === 'session-updated') {
    if (!liveSession.value || liveSession.value.sessionId !== data.sessionId) return;
    if (typeof data.status === 'string') liveSession.value.status = data.status;
    if (typeof data.stage === 'string') liveSession.value.stage = data.stage as LiveScrapeStage;
    if (typeof data.transactionsFound === 'number')
      liveSession.value.transactionsFound = data.transactionsFound;
    if (typeof data.transactionsNew === 'number')
      liveSession.value.transactionsNew = data.transactionsNew;
    if (typeof data.categorizedCount === 'number')
      liveSession.value.categorizedCount = data.categorizedCount;
    if (typeof data.categorizationError === 'string')
      liveSession.value.categorizationError = data.categorizationError;
    return;
  }

  if (type === 'account-scrape-started') {
    if (!liveSession.value || liveSession.value.sessionId !== data.sessionId) return;
    const accountId = data.accountId as number;
    liveSession.value.stage = 'scraping';
    liveSession.value.accounts[accountId] = { accountId, status: 'scraping' };
    return;
  }

  if (type === 'account-scrape-done') {
    if (!liveSession.value || liveSession.value.sessionId !== data.sessionId) return;
    const accountId = data.accountId as number;
    otpFlow.dismissByAccountId(accountId);
    liveSession.value.accounts[accountId] = {
      accountId,
      status: 'done',
      transactionsFound: data.transactionsFound as number | undefined,
      transactionsNew: data.transactionsNew as number | undefined,
      durationMs: data.durationMs as number | undefined,
    };
    return;
  }

  if (type === 'account-scrape-error') {
    if (!liveSession.value || liveSession.value.sessionId !== data.sessionId) return;
    const accountId = data.accountId as number;
    otpFlow.dismissByAccountId(accountId);
    liveSession.value.accounts[accountId] = {
      accountId,
      status: 'error',
      error: data.error as string | undefined,
      durationMs: data.durationMs as number | undefined,
    };
    return;
  }

  if (type === 'otp-required') {
    const accountId = data.accountId as number;
    if (liveSession.value && liveSession.value.sessionId === data.sessionId) {
      liveSession.value.accounts[accountId] = {
        ...(liveSession.value.accounts[accountId] ?? { accountId }),
        status: 'waiting-otp',
      };
    }
    otpFlow.showOtpDialog(
      accountId,
      getAccountName(accountId),
      data.challengeId as string | undefined,
      data.sessionId as number | undefined,
    );
    return;
  }

  if (type === 'manual-action-required') {
    const accountId = data.accountId as number;
    if (liveSession.value && liveSession.value.sessionId === data.sessionId) {
      liveSession.value.accounts[accountId] = {
        ...(liveSession.value.accounts[accountId] ?? { accountId }),
        status: 'waiting-login',
      };
    }
    otpFlow.showManualLoginDialog(
      accountId,
      getAccountName(accountId),
      data.challengeId as string | undefined,
      data.sessionId as number | undefined,
    );
    return;
  }

  if (type === 'session-completed') {
    const current = liveSession.value;
    if (current && current.sessionId !== null && current.sessionId !== data.sessionId) return;
    otpFlow.dismissAll();
    stopElapsedTimer();

    const accountEntries = current ? Object.values(current.accounts) : [];
    const accountsSucceeded = accountEntries.filter((a) => a.status === 'done').length;
    const accountsFailed = accountEntries.filter((a) => a.status === 'error').length;
    const names = accountEntries.map((a) => getAccountName(a.accountId));
    const transactionsFound =
      typeof data.transactionsFound === 'number'
        ? data.transactionsFound
        : accountEntries.reduce((sum, a) => sum + (a.transactionsFound ?? 0), 0);
    const transactionsNew =
      typeof data.transactionsNew === 'number'
        ? data.transactionsNew
        : accountEntries.reduce((sum, a) => sum + (a.transactionsNew ?? 0), 0);
    const categorizedCount =
      typeof data.categorizedCount === 'number'
        ? data.categorizedCount
        : (current?.categorizedCount ?? 0);
    const categorizationError =
      typeof data.categorizationError === 'string'
        ? data.categorizationError
        : current?.categorizationError;
    const error = typeof data.error === 'string' ? data.error : undefined;
    const status = (data.status as ScrapeOutcome['status']) ?? 'completed';

    lastOutcome.value = {
      sessionId: (data.sessionId as number) ?? current?.sessionId ?? 0,
      status,
      accountNames: names,
      accountsSucceeded,
      accountsFailed,
      transactionsFound,
      transactionsNew,
      categorizedCount,
      categorizationError,
      error,
      finishedAt: Date.now(),
    };
    liveSession.value = null;
    if (status === 'error' && error && !categorizationError) {
      errorMessage.value = error;
    }

    const { refresh: refreshReviewCount } = useReviewCount();
    void refreshReviewCount();
    for (const listener of completedListeners) listener();
  }
}

function disconnectSse() {
  sseGeneration++;
  if (reconnectTimer) clearTimeout(reconnectTimer);
  reconnectTimer = null;
  sseSource?.close();
  sseSource = null;
}

function connectSse() {
  disconnectSse();
  const attempt = sseGeneration;
  const source = createScrapeEventSource();
  sseSource = source;
  source.onmessage = (event) => {
    if (attempt !== sseGeneration) return;
    let data: Record<string, unknown>;
    try {
      data = JSON.parse(event.data);
    } catch {
      return;
    }
    if (typeof data.type === 'string') handleSseEvent(data);
  };
  source.onerror = () => {
    if (attempt !== sseGeneration) return;
    source.close();
    sseSource = null;
    reconnectTimer = setTimeout(() => {
      reconnectTimer = null;
      if (attempt === sseGeneration && mountCount > 0) connectSse();
    }, 3000);
  };
}

export function mountLiveScrape() {
  mountCount++;
  if (mountCount === 1) {
    connectSse();
  }
  return () => {
    mountCount = Math.max(0, mountCount - 1);
    if (mountCount === 0) {
      disconnectSse();
      otpFlow.dismissAll();
      stopElapsedTimer();
    }
  };
}

function beginOptimisticSession(trigger: string, targetAccounts: Account[]): number {
  rememberAccounts(targetAccounts);
  const accountsMap: Record<number, LiveAccountStatus> = {};
  const ids = targetAccounts.map((a) => a.id);
  for (const id of ids) {
    accountsMap[id] = { accountId: id, status: 'queued' };
  }
  const requestId = ++optimisticRequestSeq;
  const startedAt = Date.now();
  lastOutcome.value = null;
  errorMessage.value = null;
  liveSession.value = {
    sessionId: null,
    clientRequestId: requestId,
    trigger,
    accountIds: ids,
    accounts: accountsMap,
    startedAt,
    stage: 'starting',
    status: 'running',
  };
  startElapsedTimer(startedAt);
  return requestId;
}

function attachSessionId(requestId: number, sessionId: number) {
  if (liveSession.value?.clientRequestId === requestId && liveSession.value.sessionId === null) {
    liveSession.value.sessionId = sessionId;
  }
}

function clearOptimisticSession(requestId: number) {
  if (liveSession.value?.clientRequestId === requestId) {
    liveSession.value = null;
    stopElapsedTimer();
  }
}

async function runOptimisticTrigger(
  trigger: string,
  targetAccounts: Account[],
  action: () => Promise<{ sessionId: number }>,
) {
  if (triggerLoading.value || liveSession.value) return;
  triggerLoading.value = true;
  const requestId = beginOptimisticSession(trigger, targetAccounts);
  try {
    const { sessionId } = await action();
    attachSessionId(requestId, sessionId);
  } catch (err) {
    clearOptimisticSession(requestId);
    errorMessage.value = err instanceof Error ? err.message : 'Failed to start scrape';
    throw err;
  } finally {
    triggerLoading.value = false;
  }
}

async function startAccountScrape(account: Account) {
  await runOptimisticTrigger('single', [account], () => triggerScrape(account.id));
}

async function startScrapeAll(activeAccounts: Account[]) {
  const scheduled = activeAccounts.filter((a) => a.isActive && !a.manualScrapeOnly);
  await runOptimisticTrigger('manual', scheduled.length ? scheduled : activeAccounts, () =>
    triggerScrapeAll(),
  );
}

async function cancelLiveSession() {
  const sessionId = liveSession.value?.sessionId;
  if (!sessionId) return;
  try {
    await cancelScrapeSession(sessionId);
  } catch (err) {
    errorMessage.value = err instanceof Error ? err.message : 'Failed to cancel session';
  }
}

function dismissOutcome() {
  lastOutcome.value = null;
}

function clearError() {
  errorMessage.value = null;
}

function onScrapeCompleted(listener: () => void) {
  completedListeners.add(listener);
  return () => {
    completedListeners.delete(listener);
  };
}

const isScraping = computed(() => liveSession.value !== null);

export function useLiveScrape() {
  return {
    liveSession,
    lastOutcome,
    errorMessage,
    triggerLoading,
    elapsedSeconds,
    isScraping,
    otpFlow,
    getAccountName,
    rememberAccounts,
    startAccountScrape,
    startScrapeAll,
    cancelLiveSession,
    dismissOutcome,
    clearError,
    onScrapeCompleted,
  };
}
