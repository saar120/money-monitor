import { describe, expect, it } from 'vitest';
import { createCommandTracker, payloadKey } from './command';
import { ApiError } from './errors';

function makeTracker() {
  let seq = 0;
  return createCommandTracker(() => `cmd-${++seq}`);
}

describe('command id tracker', () => {
  it('blocks overlapping submits and issues a fresh id after success', () => {
    const tracker = makeTracker();
    const first = tracker.begin({ id: 1, decision: 'include' });
    expect(first).toBe('cmd-1');
    expect(tracker.isRunning()).toBe(true);
    expect(tracker.begin({ id: 1, decision: 'include' })).toBeNull();

    tracker.settle('cmd-1');
    expect(tracker.isRunning()).toBe(false);
    expect(tracker.begin({ id: 1, decision: 'include' })).toBe('cmd-2');
  });

  it('repeats the same id for the same payload after an unknown outcome', () => {
    const tracker = makeTracker();
    const first = tracker.begin({ a: 1, b: 2, ignored: undefined });
    expect(first).toBe('cmd-1');

    // Network loss (plain TypeError) leaves the outcome unknown.
    tracker.settle('cmd-1', new TypeError('Failed to fetch'));
    const retry = tracker.begin({ b: 2, a: 1 });
    expect(retry).toBe('cmd-1');

    // A 503 also leaves the outcome unknown.
    tracker.settle('cmd-1', new ApiError(503, { error: 'Unavailable' }));
    expect(tracker.begin({ a: 1, b: 2 })).toBe('cmd-1');
  });

  it('issues a new id when the payload changes after an unknown outcome', () => {
    const tracker = makeTracker();
    expect(tracker.begin({ id: 1, decision: 'include' })).toBe('cmd-1');
    tracker.settle('cmd-1', new TypeError('Network error'));

    expect(tracker.begin({ id: 1, decision: 'exclude' })).toBe('cmd-2');
  });

  it('issues a new id after a known 4xx rejection or reset', () => {
    const tracker = makeTracker();
    expect(tracker.begin({ id: 1 })).toBe('cmd-1');
    tracker.settle(
      'cmd-1',
      new ApiError(409, { error: 'mutation_conflict', code: 'mutation_conflict' }),
    );
    expect(tracker.begin({ id: 1 })).toBe('cmd-2');

    tracker.settle('cmd-2', new TypeError('Lost reply'));
    tracker.reset();
    expect(tracker.begin({ id: 1 })).toBe('cmd-3');
  });

  it('ignores a stale settle for another command id', () => {
    const tracker = makeTracker();
    expect(tracker.begin({ id: 1 })).toBe('cmd-1');
    tracker.settle('cmd-999', new TypeError('Stale'));
    expect(tracker.isRunning()).toBe(true);
  });

  it('distinguishes File payloads by metadata', () => {
    const fileA = new File(['abc'], 'jan.xlsx', { lastModified: 100 });
    const fileB = new File(['abc'], 'feb.xlsx', { lastModified: 100 });
    expect(payloadKey({ accountId: 3, file: fileA })).not.toBe(
      payloadKey({ accountId: 3, file: fileB }),
    );
    expect(payloadKey({ accountId: 3, file: fileA })).toBe(
      payloadKey({ file: fileA, accountId: 3 }),
    );
  });
});
