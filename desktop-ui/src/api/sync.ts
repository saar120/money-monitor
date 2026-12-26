import type { AccountsResponse } from '@shared/api/accounts';
import type { SuccessResponse } from '@shared/api/common';
import type {
  ActiveScrapeSession,
  LiveAccountProgress,
  ManualConfirmInput,
  OtpSubmitInput,
  ScrapeChallenge,
  ScrapeEvent,
  ScrapeLogEntry,
  ScrapeSessionsQuery,
  ScrapeSessionsResponse,
  ScrapeSessionWithLogs,
  ScrapeStage,
  ScrapeTrigger,
  ScrapeTriggerResponse,
} from '@shared/api/sync';
import { mutationOptions, queryOptions } from '@tanstack/react-query';
import { useEffect } from 'react';
import { readEvents } from './events';
import { http, send } from './http';
import { queryClient } from './query-client';
import { refresh } from './resources';

export type {
  ActiveScrapeSession,
  LiveAccountProgress,
  ManualConfirmInput,
  OtpSubmitInput,
  ScrapeChallenge,
  ScrapeEvent,
  ScrapeLogEntry,
  ScrapeSessionsQuery,
  ScrapeSessionsResponse,
  ScrapeSessionWithLogs,
  ScrapeStage,
  ScrapeTrigger,
};

export type SyncAccountStatus =
  'queued' | 'scraping' | 'waiting-otp' | 'waiting-login' | 'done' | 'error';

export interface SyncAccountState {
  accountId: number;
  status: SyncAccountStatus;
  transactionsFound?: number;
  transactionsNew?: number;
  durationMs?: number;
  error?: string;
}

export interface SyncChallenge {
  accountId: number;
  challengeId: string;
  sessionId?: number;
  message?: string;
}

export interface ActiveSync {
  sessionId: number | null;
  trigger: string;
  accountIds: number[];
  accounts: Record<number, SyncAccountState>;
  startedAt: string;
  stage: 'starting' | ScrapeStage;
  status: string;
  transactionsFound?: number;
  transactionsNew?: number;
  categorizedCount?: number;
  categorizationError?: string;
}

export interface SyncOutcome {
  sessionId: number;
  status: 'completed' | 'error' | 'cancelled';
  accountIds: number[];
  accountsSucceeded: number;
  accountsFailed: number;
  transactionsFound: number;
  transactionsNew: number;
  categorizedCount: number;
  categorizationError?: string;
  error?: string;
  finishedAt: string;
}

export interface SyncState {
  connection: 'disconnected' | 'connecting' | 'connected';
  active: ActiveSync | null;
  otpChallenge: SyncChallenge | null;
  manualChallenge: SyncChallenge | null;
  lastOutcome: SyncOutcome | null;
}

export const initialSyncState: SyncState = {
  connection: 'disconnected',
  active: null,
  otpChallenge: null,
  manualChallenge: null,
  lastOutcome: null,
};

export type SyncAction =
  | { type: 'connection-changed'; connection: SyncState['connection'] }
  | { type: 'hydrated'; snapshot: ScrapeSessionsResponse }
  | {
      type: 'start-requested';
      trigger: 'manual' | 'single';
      accountIds: number[];
      startedAt: string;
    }
  | { type: 'start-accepted'; sessionId: number }
  | { type: 'start-failed' }
  | { type: 'otp-submitted'; accountId: number; challengeId: string }
  | { type: 'manual-confirmed'; accountId: number; challengeId: string }
  | { type: 'dismiss-outcome' }
  | { type: 'event'; event: ScrapeEvent; now: string };

function parseAccountIds(raw: string): number[] {
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((id): id is number => typeof id === 'number') : [];
  } catch {
    return [];
  }
}

function buildAccountsMap(
  accountIds: readonly number[],
  states?: Readonly<Record<number, LiveAccountProgress>>,
): Record<number, SyncAccountState> {
  const map: Record<number, SyncAccountState> = {};
  for (const id of accountIds) {
    const state = states?.[id];
    map[id] = state ? { ...state } : { accountId: id, status: 'queued' };
  }
  if (states) {
    for (const state of Object.values(states)) {
      map[state.accountId] = { ...state };
    }
  }
  return map;
}

function mergeChallenge(
  current: SyncChallenge | null,
  incoming: ScrapeChallenge | undefined,
): SyncChallenge | null {
  if (!incoming) return null;
  if (current?.challengeId === incoming.challengeId) return current;
  return {
    accountId: incoming.accountId,
    challengeId: incoming.challengeId,
    sessionId: incoming.sessionId,
  };
}

function setAccountWaiting(
  active: ActiveSync | null,
  accountId: number,
  sessionId: number | undefined,
  status: 'waiting-otp' | 'waiting-login',
): ActiveSync | null {
  if (!active || (sessionId !== undefined && active.sessionId !== sessionId)) return active;
  const existing = active.accounts[accountId] ?? { accountId, status: 'queued' };
  return {
    ...active,
    accounts: { ...active.accounts, [accountId]: { ...existing, status } },
  };
}

function clearAccountWaiting(
  active: ActiveSync | null,
  accountId: number,
  waitingStatus: 'waiting-otp' | 'waiting-login',
): ActiveSync | null {
  const existing = active?.accounts[accountId];
  if (!active || existing?.status !== waitingStatus) return active;
  return {
    ...active,
    accounts: { ...active.accounts, [accountId]: { ...existing, status: 'scraping' } },
  };
}

/** Pure state transition for the live sync session, challenges, and last outcome. */
export function reduceSyncState(state: SyncState, action: SyncAction): SyncState {
  switch (action.type) {
    case 'connection-changed':
      return state.connection === action.connection
        ? state
        : { ...state, connection: action.connection };

    case 'hydrated': {
      const serverActive = action.snapshot.activeSessions[0];
      const otpChallenge = mergeChallenge(state.otpChallenge, action.snapshot.challenges.otp[0]);
      const manualChallenge = mergeChallenge(
        state.manualChallenge,
        action.snapshot.challenges.manual[0],
      );

      let active: ActiveSync | null;
      if (serverActive) {
        const accountIds = parseAccountIds(serverActive.accountIds);
        const accounts = buildAccountsMap(accountIds, serverActive.accountStates);
        for (const challenge of action.snapshot.challenges.otp) {
          if (challenge.sessionId === undefined || challenge.sessionId === serverActive.id) {
            accounts[challenge.accountId] = {
              ...(accounts[challenge.accountId] ?? { accountId: challenge.accountId }),
              status: 'waiting-otp',
            };
          }
        }
        for (const challenge of action.snapshot.challenges.manual) {
          if (challenge.sessionId === undefined || challenge.sessionId === serverActive.id) {
            accounts[challenge.accountId] = {
              ...(accounts[challenge.accountId] ?? { accountId: challenge.accountId }),
              status: 'waiting-login',
            };
          }
        }
        active = {
          sessionId: serverActive.id,
          trigger: serverActive.trigger,
          accountIds,
          accounts,
          startedAt: serverActive.startedAt,
          stage: serverActive.stage,
          status: serverActive.status,
        };
      } else {
        // Keep an optimistic start whose POST has not returned a session id yet.
        active = state.active?.stage === 'starting' ? state.active : null;
      }

      return { ...state, active, otpChallenge, manualChallenge };
    }

    case 'start-requested':
      if (state.active) return state;
      return {
        ...state,
        lastOutcome: null,
        active: {
          sessionId: null,
          trigger: action.trigger,
          accountIds: [...action.accountIds],
          accounts: buildAccountsMap(action.accountIds),
          startedAt: action.startedAt,
          stage: 'starting',
          status: 'running',
        },
      };

    case 'start-accepted':
      if (!state.active || state.active.sessionId !== null) return state;
      return {
        ...state,
        active: { ...state.active, sessionId: action.sessionId },
      };

    case 'start-failed':
      if (state.active?.stage !== 'starting') return state;
      return { ...state, active: null };

    case 'otp-submitted': {
      const otpChallenge =
        state.otpChallenge?.challengeId === action.challengeId ? null : state.otpChallenge;
      const active = clearAccountWaiting(state.active, action.accountId, 'waiting-otp');
      if (otpChallenge === state.otpChallenge && active === state.active) return state;
      return { ...state, otpChallenge, active };
    }

    case 'manual-confirmed': {
      const manualChallenge =
        state.manualChallenge?.challengeId === action.challengeId ? null : state.manualChallenge;
      const active = clearAccountWaiting(state.active, action.accountId, 'waiting-login');
      if (manualChallenge === state.manualChallenge && active === state.active) return state;
      return { ...state, manualChallenge, active };
    }

    case 'dismiss-outcome':
      return state.lastOutcome ? { ...state, lastOutcome: null } : state;

    case 'event':
      return reduceScrapeEvent(state, action.event, action.now);
  }
}

function reduceScrapeEvent(state: SyncState, event: ScrapeEvent, now: string): SyncState {
  switch (event.type) {
    case 'connected':
      return state.connection === 'connected' ? state : { ...state, connection: 'connected' };

    case 'session-started': {
      const startedAt =
        state.active &&
        (state.active.sessionId === null || state.active.sessionId === event.sessionId)
          ? state.active.startedAt
          : now;
      return {
        ...state,
        lastOutcome: null,
        active: {
          sessionId: event.sessionId,
          trigger: event.trigger,
          accountIds: [...event.accountIds],
          accounts: buildAccountsMap(event.accountIds),
          startedAt,
          stage: event.stage,
          status: 'running',
        },
      };
    }

    case 'session-updated':
      if (state.active?.sessionId !== event.sessionId) return state;
      return {
        ...state,
        active: {
          ...state.active,
          status: event.status,
          stage: event.stage,
          ...(event.transactionsFound !== undefined && {
            transactionsFound: event.transactionsFound,
          }),
          ...(event.transactionsNew !== undefined && { transactionsNew: event.transactionsNew }),
          ...(event.categorizedCount !== undefined && { categorizedCount: event.categorizedCount }),
          ...(event.categorizationError !== undefined && {
            categorizationError: event.categorizationError,
          }),
        },
      };

    case 'account-scrape-started':
      if (state.active?.sessionId !== event.sessionId) return state;
      return {
        ...state,
        active: {
          ...state.active,
          stage: 'scraping',
          accounts: {
            ...state.active.accounts,
            [event.accountId]: { accountId: event.accountId, status: 'scraping' },
          },
        },
      };

    case 'account-scrape-done':
      if (state.active?.sessionId !== event.sessionId) return state;
      return {
        ...state,
        otpChallenge: state.otpChallenge?.accountId === event.accountId ? null : state.otpChallenge,
        manualChallenge:
          state.manualChallenge?.accountId === event.accountId ? null : state.manualChallenge,
        active: {
          ...state.active,
          accounts: {
            ...state.active.accounts,
            [event.accountId]: {
              accountId: event.accountId,
              status: 'done',
              transactionsFound: event.transactionsFound,
              transactionsNew: event.transactionsNew,
              durationMs: event.durationMs,
            },
          },
        },
      };

    case 'account-scrape-error':
      if (state.active?.sessionId !== event.sessionId) return state;
      return {
        ...state,
        otpChallenge: state.otpChallenge?.accountId === event.accountId ? null : state.otpChallenge,
        manualChallenge:
          state.manualChallenge?.accountId === event.accountId ? null : state.manualChallenge,
        active: {
          ...state.active,
          accounts: {
            ...state.active.accounts,
            [event.accountId]: {
              accountId: event.accountId,
              status: 'error',
              durationMs: event.durationMs,
              error: event.error,
            },
          },
        },
      };

    case 'otp-required': {
      const active = setAccountWaiting(
        state.active,
        event.accountId,
        event.sessionId,
        'waiting-otp',
      );
      const otpChallenge =
        state.otpChallenge?.challengeId === event.challengeId
          ? state.otpChallenge
          : {
              accountId: event.accountId,
              challengeId: event.challengeId,
              sessionId: event.sessionId,
              message: event.message,
            };
      if (active === state.active && otpChallenge === state.otpChallenge) return state;
      return { ...state, active, otpChallenge };
    }

    case 'manual-action-required': {
      const active = setAccountWaiting(
        state.active,
        event.accountId,
        event.sessionId,
        'waiting-login',
      );
      const manualChallenge =
        state.manualChallenge?.challengeId === event.challengeId
          ? state.manualChallenge
          : {
              accountId: event.accountId,
              challengeId: event.challengeId,
              sessionId: event.sessionId,
              message: event.message,
            };
      if (active === state.active && manualChallenge === state.manualChallenge) return state;
      return { ...state, active, manualChallenge };
    }

    case 'session-completed': {
      const current = state.active;
      if (current && current.sessionId !== null && current.sessionId !== event.sessionId) {
        return state;
      }
      const entries = current ? Object.values(current.accounts) : [];
      const accountsSucceeded = entries.filter((entry) => entry.status === 'done').length;
      const accountsFailed = entries.filter((entry) => entry.status === 'error').length;
      const transactionsFound =
        event.transactionsFound ??
        entries.reduce((sum, entry) => sum + (entry.transactionsFound ?? 0), 0);
      const transactionsNew =
        event.transactionsNew ??
        entries.reduce((sum, entry) => sum + (entry.transactionsNew ?? 0), 0);
      const categorizedCount = event.categorizedCount ?? current?.categorizedCount ?? 0;
      const categorizationError = event.categorizationError ?? current?.categorizationError;

      return {
        ...state,
        active: null,
        otpChallenge: null,
        manualChallenge: null,
        lastOutcome: {
          sessionId: event.sessionId,
          status: event.status,
          accountIds: current ? current.accountIds : [],
          accountsSucceeded,
          accountsFailed,
          transactionsFound,
          transactionsNew,
          categorizedCount,
          categorizationError,
          error: event.error,
          finishedAt: now,
        },
      };
    }
  }
}

// ── Query cache ──

const liveKey = ['sync', 'live'] as const;
let eventSequence = 0;

function dispatch(action: SyncAction): boolean {
  const previous = queryClient.getQueryData<SyncState>(liveKey) ?? initialSyncState;
  const next = reduceSyncState(previous, action);
  if (next === previous) return false;
  queryClient.setQueryData<SyncState>(liveKey, next);
  if (
    action.type !== 'connection-changed' &&
    action.type !== 'hydrated' &&
    !(action.type === 'event' && action.event.type === 'connected')
  ) {
    eventSequence++;
  }
  return true;
}

export const syncQueries = {
  /** Live sync session, challenges, and last outcome kept fresh by the app-wide SSE stream. */
  live: () =>
    queryOptions({
      queryKey: liveKey,
      queryFn: () => queryClient.getQueryData<SyncState>(liveKey) ?? initialSyncState,
      initialData: () => queryClient.getQueryData<SyncState>(liveKey) ?? initialSyncState,
      staleTime: Infinity,
      gcTime: Infinity,
    }),

  sessions: (query: ScrapeSessionsQuery = {}) =>
    queryOptions({
      queryKey: ['sync', 'sessions', query],
      queryFn: ({ signal }) =>
        http.get<ScrapeSessionsResponse>('/scrape/sessions', { query, signal }),
    }),
};

export function isSyncActive(): boolean {
  return queryClient.getQueryData<SyncState>(liveKey)?.active != null;
}

export function dismissSyncOutcome(): void {
  dispatch({ type: 'dismiss-outcome' });
}

// ── Live connection ──

const RECONNECT_DELAY_MS = 3_000;

let activeSubscribers = 0;
let connectionController: AbortController | null = null;

function waitForReconnect(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal.aborted) {
      resolve();
      return;
    }
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      resolve();
    };
    signal.addEventListener('abort', onAbort, { once: true });
  });
}

function refreshSyncedData(): Promise<void> {
  return refresh(queryClient, 'accounts', 'transactions', 'sync');
}

async function hydrateCurrentState(signal: AbortSignal): Promise<void> {
  try {
    let snapshot: ScrapeSessionsResponse;
    let sequenceBefore: number;
    // Events that arrive meanwhile may be newer than the snapshot, so read it again.
    do {
      sequenceBefore = eventSequence;
      snapshot = await http.get<ScrapeSessionsResponse>('/scrape/sessions', {
        query: { limit: 1 },
        signal,
      });
      if (signal.aborted) return;
    } while (eventSequence !== sequenceBefore);
    const wasActive = isSyncActive();
    dispatch({ type: 'hydrated', snapshot });
    // The sync finished while we were disconnected, so its completion event never arrived.
    if (wasActive && !isSyncActive()) void refreshSyncedData();
  } catch {
    // Keep existing state if the snapshot fails; events will catch up or reconnect will retry.
  }
}

async function readSyncStream(signal: AbortSignal): Promise<void> {
  const response = await send('GET', '/scrape/events', {
    headers: { Accept: 'text/event-stream' },
    signal,
  });
  for await (const frame of readEvents(response)) {
    if (signal.aborted) return;
    let event: ScrapeEvent;
    try {
      event = JSON.parse(frame.data) as ScrapeEvent;
    } catch {
      continue;
    }
    if (typeof event.type !== 'string') continue;
    dispatch({ type: 'event', event, now: new Date().toISOString() });
    if (event.type === 'connected') {
      void hydrateCurrentState(signal);
      // Each account's rows show as soon as it is done, even while another still waits for a code.
    } else if (event.type === 'account-scrape-done' || event.type === 'session-completed') {
      void refreshSyncedData();
    }
  }
}

async function runConnectionLoop(signal: AbortSignal): Promise<void> {
  const aborted = () => signal.aborted;
  while (!aborted()) {
    dispatch({ type: 'connection-changed', connection: 'connecting' });
    try {
      await readSyncStream(signal);
    } catch {
      if (aborted()) return;
    }
    if (aborted()) return;
    dispatch({ type: 'connection-changed', connection: 'disconnected' });
    await waitForReconnect(RECONNECT_DELAY_MS, signal);
  }
}

/**
 * Keeps one live SSE connection open for the whole app. Returns a stop function; the connection
 * closes when the last subscriber stops.
 */
export function startSyncConnection(): () => void {
  activeSubscribers++;
  if (activeSubscribers === 1) {
    const controller = new AbortController();
    connectionController = controller;
    void runConnectionLoop(controller.signal);
  }
  let stopped = false;
  return () => {
    if (stopped) return;
    stopped = true;
    activeSubscribers = Math.max(0, activeSubscribers - 1);
    if (activeSubscribers === 0) {
      connectionController?.abort();
      connectionController = null;
      dispatch({ type: 'connection-changed', connection: 'disconnected' });
    }
  };
}

/** Mounts the single app-wide sync connection. Call once in `AppShell`. */
export function useSyncConnection(): void {
  useEffect(() => startSyncConnection(), []);
}

// ── Writes ──

function cachedScheduledAccountIds(): number[] {
  const accounts = queryClient.getQueryData<AccountsResponse>(['accounts'])?.accounts ?? [];
  const scheduled = accounts.filter((account) => account.isActive && !account.manualScrapeOnly);
  return (scheduled.length ? scheduled : accounts).map((account) => account.id);
}

export const startSyncAll = mutationOptions({
  mutationFn: () => http.post<ScrapeTriggerResponse>('/scrape/all'),
  onMutate: () => ({
    started: dispatch({
      type: 'start-requested',
      trigger: 'manual',
      accountIds: cachedScheduledAccountIds(),
      startedAt: new Date().toISOString(),
    }),
  }),
  onSuccess: ({ sessionId }, _variables, context) => {
    if (context.started) dispatch({ type: 'start-accepted', sessionId });
  },
  onError: (_error, _variables, context) => {
    if (context?.started) dispatch({ type: 'start-failed' });
  },
  meta: { changes: ['sync'] },
});

export const startAccountSync = mutationOptions({
  mutationFn: (accountId: number) => http.post<ScrapeTriggerResponse>(`/scrape/${accountId}`),
  onMutate: (accountId) => ({
    started: dispatch({
      type: 'start-requested',
      trigger: 'single',
      accountIds: [accountId],
      startedAt: new Date().toISOString(),
    }),
  }),
  onSuccess: ({ sessionId }, _variables, context) => {
    if (context.started) dispatch({ type: 'start-accepted', sessionId });
  },
  onError: (_error, _variables, context) => {
    if (context?.started) dispatch({ type: 'start-failed' });
  },
  meta: { changes: ['sync'] },
});

export const cancelSync = mutationOptions({
  mutationFn: (sessionId: number) => http.post<SuccessResponse>(`/scrape/cancel/${sessionId}`),
  meta: { changes: ['sync'] },
});

export const submitSyncOtp = mutationOptions({
  mutationFn: (body: OtpSubmitInput) => http.post<SuccessResponse>('/scrape/otp', body),
  onSuccess: (_data, variables) =>
    dispatch({
      type: 'otp-submitted',
      accountId: variables.accountId,
      challengeId: variables.challengeId,
    }),
  meta: { showsOwnError: true },
});

export const confirmSyncManualLogin = mutationOptions({
  mutationFn: ({ accountId, challengeId }: ManualConfirmInput & { accountId: number }) =>
    http.post<SuccessResponse>(`/scrape/manual-confirm/${accountId}`, { challengeId }),
  onSuccess: (_data, variables) =>
    dispatch({
      type: 'manual-confirmed',
      accountId: variables.accountId,
      challengeId: variables.challengeId,
    }),
  meta: { showsOwnError: true },
});
