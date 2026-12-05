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

  it('reconciles singleton and partial batches against an already-stored charge with the same base hash', () => {
    const chargeA = makeTxn({ identifier: 100001 });
    const chargeB = makeTxn({ identifier: 100002 });
    const chargeC = makeTxn({ identifier: 100003 });
    const legacyHash = computeBaseHash(16, chargeA);
    const storedA = new Map([[legacyHash, { identifier: 100001 }]]);

    // Singleton B after A is stored gets a disambiguated hash instead of colliding with A.
    const [hashBOnly] = assignTransactionHashes(16, [chargeB], storedA);
    expect(hashBOnly).not.toBe(legacyHash);

    // Replaying [A, B], [A], or [B] reproduces the exact same pair of hashes.
    const [hashAFromPair, hashBFromPair] = assignTransactionHashes(16, [chargeA, chargeB], storedA);
    expect(hashAFromPair).toBe(legacyHash);
    expect(hashBFromPair).toBe(hashBOnly);
    expect(assignTransactionHashes(16, [chargeA], storedA)).toEqual([legacyHash]);

    // Multi-item batch [B, C] that omits stored A does not steal A's base hash.
    const [hashBFromBC, hashCFromBC] = assignTransactionHashes(16, [chargeB, chargeC], storedA);
    expect(hashBFromBC).toBe(hashBOnly);
    expect(hashCFromBC).not.toBe(legacyHash);
    expect(hashCFromBC).not.toBe(hashBOnly);

    // Overlapping billing fetch returning [B, B] produces the same identifier hash as [B].
    expect(assignTransactionHashes(16, [chargeB, chargeB], storedA)).toEqual([
      hashBOnly,
      hashBOnly,
    ]);

    // Non-numeric UUID identifiers reconcile singleton batches against stored raw identifiers.
    const uuidA = makeTxn({ identifier: 'uuid-a', description: 'Bit transfer' });
    const uuidB = makeTxn({ identifier: 'uuid-b', description: 'Bit transfer' });
    const uuidBase = computeBaseHash(4, uuidA);
    const storedUuidA = new Map([[uuidBase, { identifier: 'uuid-a' }]]);
    const [hashUuidB] = assignTransactionHashes(4, [uuidB], storedUuidA);
    expect(hashUuidB).not.toBe(uuidBase);
    expect(assignTransactionHashes(4, [uuidA], storedUuidA)).toEqual([uuidBase]);
    expect(assignTransactionHashes(4, [uuidA, uuidB], storedUuidA)).toEqual([uuidBase, hashUuidB]);
  });

  it('reconciles charges that reuse a bank identifier with distinct billing details across paired and singleton scrapes', () => {
    const inst1 = makeTxn({
      identifier: 100001,
      processedDate: '2026-12-02T00:00:00.000Z',
      installments: { number: 1, total: 2 },
    });
    const inst2 = makeTxn({
      identifier: 100001,
      processedDate: '2027-01-02T00:00:00.000Z',
      installments: { number: 2, total: 2 },
    });
    const legacyHash = computeBaseHash(16, inst1);
    const storedInst1 = new Map([
      [
        legacyHash,
        {
          identifier: 100001,
          processedDate: '2026-12-02',
          installmentNumber: 1,
          memo: null,
        },
      ],
    ]);

    const [hash1Paired, hash2Paired] = assignTransactionHashes(16, [inst1, inst2], storedInst1);
    const [hash2Alone] = assignTransactionHashes(16, [inst2], storedInst1);
    const [hash1Alone] = assignTransactionHashes(16, [inst1], storedInst1);

    expect(hash1Paired).toBe(legacyHash);
    expect(hash1Alone).toBe(legacyHash);
    expect(hash2Paired).not.toBe(legacyHash);
    expect(hash2Alone).toBe(hash2Paired);
  });

  it('produces identical batch-independent hashes when non-legacy charges share a reused identifier', () => {
    const chargeA = makeTxn({ identifier: 100001, processedDate: '2026-12-02T00:00:00.000Z' });
    const chargeB = makeTxn({
      identifier: 100002,
      processedDate: '2026-12-02T00:00:00.000Z',
      installments: { number: 1, total: 2 },
    });
    const chargeC = makeTxn({
      identifier: 100002,
      processedDate: '2027-01-02T00:00:00.000Z',
      installments: { number: 2, total: 2 },
    });
    const legacyHash = computeBaseHash(16, chargeA);
    const storedA = new Map([
      [
        legacyHash,
        {
          identifier: 100001,
          processedDate: '2026-12-02',
          installmentNumber: null,
          memo: null,
        },
      ],
    ]);

    const [hashBAlone] = assignTransactionHashes(16, [chargeB], storedA);
    const [hashBWithC, hashCWithB] = assignTransactionHashes(16, [chargeB, chargeC], storedA);
    const [hashCAlone] = assignTransactionHashes(16, [chargeC], storedA);
    const [hashAAll, hashBAll, hashCAll] = assignTransactionHashes(
      16,
      [chargeA, chargeB, chargeC],
      storedA,
    );

    expect(hashAAll).toBe(legacyHash);
    expect(hashBAlone).toBe(hashBWithC);
    expect(hashBAlone).toBe(hashBAll);
    expect(hashCAlone).toBe(hashCWithB);
    expect(hashCAlone).toBe(hashCAll);
    expect(new Set([hashAAll, hashBAll, hashCAll]).size).toBe(3);
  });

  it('prefers a matching no-ID row over an identified row for a stored no-ID legacy hash and ignores memo changes on identified replays', () => {
    const noIdA = makeTxn({ identifier: undefined, processedDate: '2026-12-02T00:00:00.000Z' });
    const identifiedB = makeTxn({
      identifier: 100001,
      processedDate: '2026-12-02T00:00:00.000Z',
    });
    const baseHash = computeBaseHash(16, noIdA);
    const storedNoIdA = new Map([
      [
        baseHash,
        {
          identifier: null,
          processedDate: '2026-12-02',
          installmentNumber: null,
          memo: null,
        },
      ],
    ]);

    const [hashAWithB, hashBWithA] = assignTransactionHashes(16, [noIdA, identifiedB], storedNoIdA);
    const [hashBWithAReversed, hashAWithBReversed] = assignTransactionHashes(
      16,
      [identifiedB, noIdA],
      storedNoIdA,
    );
    expect(hashAWithB).toBe(baseHash);
    expect(hashAWithBReversed).toBe(baseHash);
    expect(hashBWithA).not.toBe(baseHash);
    expect(hashBWithAReversed).toBe(hashBWithA);

    // Replaying B alone after B was stored at its disambiguated hash keeps B's hash, not A's.
    expect(assignTransactionHashes(16, [identifiedB], storedNoIdA, new Set([hashBWithA]))).toEqual([
      hashBWithA,
    ]);

    // Adding a memo on a subsequent replay of an identified legacy row preserves its hash.
    const storedIdentified = new Map([
      [
        baseHash,
        {
          identifier: 100001,
          processedDate: '2026-12-02',
          installmentNumber: null,
          memo: null,
        },
      ],
    ]);
    const replayedWithMemo = makeTxn({
      identifier: 100001,
      processedDate: '2026-12-02T00:00:00.000Z',
      memo: 'FX rate 3.65',
    });
    expect(assignTransactionHashes(16, [replayedWithMemo], storedIdentified)).toEqual([baseHash]);
  });
});
