import { describe, expect, it, vi } from 'vitest';

vi.mock('@/platform/bridge', () => ({ bridge: null }));

import { applyUpdateSnapshot, type UpdateSnapshot } from './desktop';

describe('applyUpdateSnapshot', () => {
  const checking: UpdateSnapshot = { status: 'checking', operationId: 1, revision: 2 };
  const available: UpdateSnapshot = {
    status: 'available',
    version: '1.2.0',
    operationId: 1,
    revision: 3,
  };
  const stale: UpdateSnapshot = { status: 'idle', operationId: 0, revision: 1 };

  it('accepts initial and newer snapshots and ignores stale revisions', () => {
    expect(applyUpdateSnapshot(null, checking)).toEqual(checking);
    expect(applyUpdateSnapshot(checking, available)).toEqual(available);
    expect(applyUpdateSnapshot(available, stale)).toEqual(available);
    expect(applyUpdateSnapshot(available, { ...available })).toEqual(available);
  });
});
