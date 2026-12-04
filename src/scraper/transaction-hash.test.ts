import { describe, expect, it } from 'vitest';
import type { ScraperTransaction } from '../shared/types.js';
import {
  assignTransactionHashes,
  computeBaseHash,
  parseNumericIdentifier,
} from './transaction-hash.js';

function makeTxn(overrides: Partial<ScraperTransaction> = {}): ScraperTransaction {
  return {
    type: 'normal',
    identifier: 100001,
    date: '2026-11-28T00:00:00.000Z',
    processedDate: '2026-12-02T00:00:00.000Z',
    originalAmount: -250.0,
    originalCurrency: 'USD',
    chargedAmount: -900.0,
    chargedCurrency: 'ILS',
    description: 'AIRLINE0001234567890',
    status: 'completed',
    ...overrides,
  };
}

describe('assignTransactionHashes', () => {
  it('keeps the legacy base hash for non-colliding transactions', () => {
    const txn = makeTxn();
    expect(assignTransactionHashes(16, [txn])).toEqual([computeBaseHash(16, txn)]);
  });

  it('disambiguates identical same-day tickets with distinct bank identifiers while preserving the existing DB hash', () => {
    const first = makeTxn({ identifier: 100001 });
    const second = makeTxn({ identifier: 100002 });
    const legacyHash = computeBaseHash(16, first);
    const existing = new Map([[legacyHash, { identifier: 100001 }]]);

    // Order-independent: even if the second ticket arrives first in the scrape response,
    // the already-stored ticket keeps the legacy hash and the new ticket gets its own hash.
    const hashesForward = assignTransactionHashes(16, [first, second], existing);
    const hashesReversed = assignTransactionHashes(16, [second, first], existing);

    expect(hashesForward[0]).toBe(legacyHash);
    expect(hashesForward[1]).not.toBe(legacyHash);
    expect(hashesReversed[1]).toBe(legacyHash);
    expect(hashesReversed[0]).toBe(hashesForward[1]);
  });

  it('disambiguates identical same-day transactions with string UUID identifiers (e.g. OneZero)', () => {
    const first = makeTxn({ identifier: 'uuid-a', description: 'Bit transfer' });
    const second = makeTxn({ identifier: 'uuid-b', description: 'Bit transfer' });

    const [h1, h2] = assignTransactionHashes(4, [first, second]);
    expect(h1).toBe(computeBaseHash(4, first));
    expect(h2).not.toBe(h1);
    expect(parseNumericIdentifier('uuid-a')).toBeNull();
  });

  it('disambiguates identical same-day charges without identifiers using stable occurrence indices', () => {
    const first = makeTxn({ identifier: undefined, description: 'Coffee' });
    const second = makeTxn({ identifier: undefined, description: 'Coffee' });

    const run1 = assignTransactionHashes(16, [first, second]);
    const run2 = assignTransactionHashes(16, [first, second]);
    expect(run1[0]).toBe(computeBaseHash(16, first));
    expect(run1[1]).not.toBe(run1[0]);
    expect(run2).toEqual(run1);
  });

  it('deduplicates repeated entries with the exact same non-zero identifier and billing date', () => {
    const original = makeTxn({ identifier: 100001 });
    const duplicate = makeTxn({ identifier: 100001 });

    const [h1, h2] = assignTransactionHashes(16, [original, duplicate]);
    expect(h1).toBe(h2);
  });
});
