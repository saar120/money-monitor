import type { ScrapeSessionsResponse } from '@shared/api/sync';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/platform/bridge', () => ({ bridge: null }));
vi.mock('./http', () => ({ http: { get: vi.fn(), post: vi.fn() }, send: vi.fn() }));

import { http, send } from './http';
import { queryClient } from './query-client';
import {
  initialSyncState,
  isSyncActive,
  reduceSyncState,
  startAccountSync,
  startSyncAll,
  startSyncConnection,
  syncQueries,
  type SyncAction,
  type SyncState,
} from './sync';

function run(actions: readonly SyncAction[], start: SyncState = initialSyncState): SyncState {
  return actions.reduce(reduceSyncState, start);
}

describe('sync reducer', () => {
  it('tracks an optimistic start through session events and summarizes completion', () => {
    const state = run([
      {
        type: 'start-requested',
        trigger: 'manual',
        accountIds: [1, 2],
        startedAt: '2026-01-01T10:00:00Z',
      },
      { type: 'start-accepted', sessionId: 42 },
      {
        type: 'event',
        now: '2026-01-01T10:00:02Z',
        event: {
          type: 'session-started',
          sessionId: 42,
          accountIds: [1, 2],
          trigger: 'manual',
          stage: 'scraping',
        },
      },
      {
        type: 'event',
        now: '2026-01-01T10:00:03Z',
        event: { type: 'account-scrape-started', sessionId: 42, accountId: 1 },
      },
      {
        type: 'event',
        now: '2026-01-01T10:00:04Z',
        event: {
          type: 'account-scrape-done',
          sessionId: 42,
          accountId: 1,
          transactionsFound: 12,
          transactionsNew: 3,
          durationMs: 900,
        },
      },
      {
        type: 'event',
        now: '2026-01-01T10:00:05Z',
        event: {
          type: 'account-scrape-error',
          sessionId: 42,
          accountId: 2,
          error: 'Invalid credentials',
          durationMs: 400,
        },
      },
      {
        type: 'event',
        now: '2026-01-01T10:00:06Z',
        event: {
          type: 'session-updated',
          sessionId: 42,
          status: 'finalizing',
          stage: 'categorizing',
          revision: 2,
          categorizedCount: 2,
        },
      },
    ]);

    expect(state.active?.startedAt).toBe('2026-01-01T10:00:00Z');
    expect(state.active?.stage).toBe('categorizing');
    expect(state.active?.accounts[1]).toMatchObject({ status: 'done', transactionsNew: 3 });
    expect(state.active?.accounts[2]).toMatchObject({
      status: 'error',
      error: 'Invalid credentials',
    });

    const completed = reduceSyncState(state, {
      type: 'event',
      now: '2026-01-01T10:00:07Z',
      event: { type: 'session-completed', sessionId: 42, status: 'error', error: 'One failed' },
    });

    expect(completed.active).toBeNull();
    expect(completed.lastOutcome).toEqual({
      sessionId: 42,
      status: 'error',
      accountIds: [1, 2],
      accountsSucceeded: 1,
      accountsFailed: 1,
      transactionsFound: 12,
      transactionsNew: 3,
      categorizedCount: 2,
      categorizationError: undefined,
      error: 'One failed',
      finishedAt: '2026-01-01T10:00:07Z',
    });

    expect(reduceSyncState(completed, { type: 'dismiss-outcome' }).lastOutcome).toBeNull();
  });

  it('tracks otp and manual login challenges and clears them on submit or account finish', () => {
    const waitingOtp = run([
      {
        type: 'event',
        now: '2026-01-01T10:00:00Z',
        event: {
          type: 'session-started',
          sessionId: 10,
          accountIds: [5, 6],
          trigger: 'manual',
          stage: 'scraping',
        },
      },
      {
        type: 'event',
        now: '2026-01-01T10:00:01Z',
        event: {
          type: 'otp-required',
          sessionId: 10,
          accountId: 5,
          challengeId: 'otp-1',
          message: 'Enter code',
        },
      },
    ]);

    expect(waitingOtp.otpChallenge).toEqual({
      accountId: 5,
      challengeId: 'otp-1',
      sessionId: 10,
      message: 'Enter code',
    });
    expect(waitingOtp.active?.accounts[5]?.status).toBe('waiting-otp');

    const afterSubmit = reduceSyncState(waitingOtp, {
      type: 'otp-submitted',
      accountId: 5,
      challengeId: 'otp-1',
    });
    expect(afterSubmit.otpChallenge).toBeNull();
    expect(afterSubmit.active?.accounts[5]?.status).toBe('scraping');

    const withManual = reduceSyncState(afterSubmit, {
      type: 'event',
      now: '2026-01-01T10:00:02Z',
      event: {
        type: 'manual-action-required',
        sessionId: 10,
        accountId: 6,
        challengeId: 'manual-1',
      },
    });
    expect(withManual.active?.accounts[6]?.status).toBe('waiting-login');

    const clearedByError = reduceSyncState(withManual, {
      type: 'event',
      now: '2026-01-01T10:00:03Z',
      event: { type: 'account-scrape-error', sessionId: 10, accountId: 6, error: 'Timed out' },
    });
    expect(clearedByError.manualChallenge).toBeNull();
    expect(clearedByError.active?.accounts[6]?.status).toBe('error');
  });

  it('ignores events from another session id', () => {
    const started = reduceSyncState(initialSyncState, {
      type: 'event',
      now: '2026-01-01T10:00:00Z',
      event: {
        type: 'session-started',
        sessionId: 10,
        accountIds: [1],
        trigger: 'single',
        stage: 'scraping',
      },
    });

    const afterOther = run(
      [
        {
          type: 'event',
          now: '2026-01-01T10:00:01Z',
          event: { type: 'account-scrape-started', sessionId: 99, accountId: 1 },
        },
        {
          type: 'event',
          now: '2026-01-01T10:00:02Z',
          event: { type: 'session-completed', sessionId: 99, status: 'completed' },
        },
      ],
      started,
    );

    expect(afterOther.active?.sessionId).toBe(10);
    expect(afterOther.active?.accounts[1]?.status).toBe('queued');
    expect(afterOther.lastOutcome).toBeNull();
  });

  it('hydrates active session and challenges, while preserving an optimistic start', () => {
    const emptySnapshot: ScrapeSessionsResponse = {
      sessions: [],
      activeSessions: [],
      challenges: { otp: [], manual: [] },
    };

    const starting = reduceSyncState(initialSyncState, {
      type: 'start-requested',
      trigger: 'single',
      accountIds: [3],
      startedAt: '2026-01-01T10:00:00Z',
    });
    expect(
      reduceSyncState(starting, { type: 'hydrated', snapshot: emptySnapshot }).active?.stage,
    ).toBe('starting');
    expect(reduceSyncState(starting, { type: 'start-failed' }).active).toBeNull();

    const activeSnapshot: ScrapeSessionsResponse = {
      sessions: [],
      activeSessions: [
        {
          id: 77,
          trigger: 'manual',
          status: 'running',
          accountIds: '[1,2]',
          startedAt: '2026-01-01T10:00:00Z',
          completedAt: null,
          revision: 3,
          stage: 'scraping',
          accountStates: {
            1: { accountId: 1, status: 'done', transactionsFound: 5, transactionsNew: 1 },
            2: { accountId: 2, status: 'scraping' },
          },
          logs: [],
        },
      ],
      challenges: {
        otp: [{ accountId: 2, challengeId: 'otp-77', sessionId: 77 }],
        manual: [],
      },
    };

    const hydrated = reduceSyncState(initialSyncState, {
      type: 'hydrated',
      snapshot: activeSnapshot,
    });
    expect(hydrated.active?.sessionId).toBe(77);
    expect(hydrated.active?.accounts[1]?.status).toBe('done');
    expect(hydrated.active?.accounts[2]?.status).toBe('waiting-otp');
    expect(hydrated.otpChallenge?.challengeId).toBe('otp-77');

    // A later empty snapshot clears a non-starting session that finished while disconnected.
    const cleared = reduceSyncState(hydrated, { type: 'hydrated', snapshot: emptySnapshot });
    expect(cleared.active).toBeNull();
    expect(cleared.otpChallenge).toBeNull();
  });

  it('keeps an active sync intact when a duplicate start is requested and fails', () => {
    const running = reduceSyncState(initialSyncState, {
      type: 'event',
      now: '2026-01-01T10:00:00Z',
      event: {
        type: 'session-started',
        sessionId: 5,
        accountIds: [1, 2],
        trigger: 'manual',
        stage: 'scraping',
      },
    });

    const afterDuplicateStart = reduceSyncState(running, {
      type: 'start-requested',
      trigger: 'manual',
      accountIds: [1, 2],
      startedAt: '2026-01-01T10:00:05Z',
    });
    expect(afterDuplicateStart).toBe(running);

    const after429 = reduceSyncState(afterDuplicateStart, { type: 'start-failed' });
    expect(after429.active?.sessionId).toBe(5);
    expect(after429.active?.stage).toBe('scraping');
  });
});

describe('sync connection', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.clearAllMocks();
    queryClient.setQueryData(syncQueries.live().queryKey, initialSyncState);
  });

  it('refreshes the data when a sync finished while the connection was down', async () => {
    vi.useFakeTimers();
    const stream = (...events: object[]) =>
      new Response(events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join(''));
    vi.mocked(http.get).mockResolvedValue({
      sessions: [],
      activeSessions: [],
      challenges: { otp: [], manual: [] },
    } satisfies ScrapeSessionsResponse);
    vi.mocked(send)
      .mockResolvedValueOnce(
        stream({
          type: 'session-started',
          sessionId: 5,
          accountIds: [1],
          trigger: 'manual',
          stage: 'scraping',
        }),
      )
      .mockResolvedValueOnce(stream({ type: 'connected' }))
      .mockReturnValue(new Promise(() => {}));
    queryClient.setQueryData(['transactions', 'list'], []);

    const stop = startSyncConnection();
    await vi.advanceTimersByTimeAsync(0);
    expect(isSyncActive()).toBe(true);
    expect(queryClient.getQueryState(['transactions', 'list'])?.isInvalidated).toBe(false);

    await vi.advanceTimersByTimeAsync(3_000);
    expect(isSyncActive()).toBe(false);
    expect(queryClient.getQueryState(['transactions', 'list'])?.isInvalidated).toBe(true);
    stop();
  });

  it('reads the running sync again when an event overtakes the snapshot', async () => {
    const encoder = new TextEncoder();
    let emit!: (event: object) => void;
    const sse = new ReadableStream<Uint8Array>({
      start(controller) {
        emit = (event) => controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
      },
    });
    const challenge = {
      accountId: 2,
      challengeId: '7f1f9c8e-3a53-4f0e-9d5a-0d3d5c1f2b11',
      sessionId: 77,
      message: 'Enter the code',
    };
    const overtaken = Promise.withResolvers<ScrapeSessionsResponse>();
    vi.mocked(http.get).mockReset().mockReturnValueOnce(overtaken.promise);
    vi.mocked(send)
      .mockResolvedValueOnce(new Response(sse))
      .mockReturnValue(new Promise(() => {}));

    const stop = startSyncConnection();
    emit({ type: 'connected' });
    await vi.waitFor(() => expect(http.get).toHaveBeenCalledTimes(1));

    // The session is not known yet, so the state alone cannot tell that a sync is running.
    emit({ type: 'otp-required', ...challenge });
    await vi.waitFor(() =>
      expect(
        queryClient.getQueryData<SyncState>(syncQueries.live().queryKey)?.otpChallenge,
      ).not.toBeNull(),
    );
    vi.mocked(http.get).mockResolvedValueOnce({
      sessions: [],
      activeSessions: [
        {
          id: 77,
          trigger: 'manual',
          status: 'running',
          accountIds: '[2]',
          startedAt: '2026-01-01T10:00:00Z',
          completedAt: null,
          revision: 1,
          stage: 'scraping',
          accountStates: { 2: { accountId: 2, status: 'scraping' } },
          logs: [],
        },
      ],
      challenges: { otp: [challenge], manual: [] },
    });
    overtaken.resolve({
      sessions: [],
      activeSessions: [],
      challenges: { otp: [], manual: [] },
    });

    await vi.waitFor(() => expect(isSyncActive()).toBe(true));
    expect(queryClient.getQueryData<SyncState>(syncQueries.live().queryKey)?.active).toMatchObject({
      sessionId: 77,
      accounts: { 2: { status: 'waiting-otp' } },
    });
    stop();
  });

  it('does not erase an in-progress start when a second start request fails', () => {
    const firstContext = startSyncAll.onMutate!(undefined, {} as never) as { started: boolean };
    expect(firstContext).toEqual({ started: true });

    const secondContext = startAccountSync.onMutate!(9, {} as never) as { started: boolean };
    expect(secondContext).toEqual({ started: false });

    startAccountSync.onError!(new Error('429'), 9, secondContext, {} as never);
    expect(isSyncActive()).toBe(true);
    expect(queryClient.getQueryData<SyncState>(syncQueries.live().queryKey)?.active?.trigger).toBe(
      'manual',
    );
  });
});
