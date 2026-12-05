import { createHash } from 'node:crypto';
import { toIsraelDateStr } from '../shared/dates.js';
import type { ScraperTransaction } from '../shared/types.js';

export interface ExistingBaseHashRecord {
  identifier: number | string | null;
  processedDate?: string | null;
  installmentNumber?: number | null;
  memo?: string | null;
}

function sha256(raw: string): string {
  return createHash('sha256').update(raw).digest('hex');
}

function baseHashInput(accountId: number, txn: ScraperTransaction): string {
  return `${accountId}:${txn.date}:${txn.chargedAmount}:${txn.description}`;
}

export function computeBaseHash(accountId: number, txn: ScraperTransaction): string {
  return sha256(baseHashInput(accountId, txn));
}

export function normalizedIdentifier(
  identifier: number | string | null | undefined,
): string | null {
  if (identifier === undefined || identifier === null) return null;
  const trimmed = String(identifier).trim();
  if (!trimmed || /^0+$/.test(trimmed)) return null;
  return trimmed;
}

export function parseNumericIdentifier(
  identifier: number | string | null | undefined,
): number | null {
  if (identifier === undefined || identifier === null) return null;
  const num = Number(identifier);
  return Number.isFinite(num) ? num : null;
}

function normalizedDateKey(value: string | null | undefined): string {
  if (!value) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  return toIsraelDateStr(value);
}

export function billingIdentityKey(
  fields: {
    processedDate?: string | null;
    installmentNumber?: number | null;
    memo?: string | null;
  },
  includeMemo = false,
): string {
  const parts = [
    normalizedDateKey(fields.processedDate),
    fields.installmentNumber == null ? '' : String(fields.installmentNumber),
  ];
  if (includeMemo) parts.push(fields.memo ?? '');
  return parts.join('\0');
}

function txnBillingKey(txn: ScraperTransaction, includeMemo: boolean): string {
  return billingIdentityKey(
    {
      processedDate: txn.processedDate,
      installmentNumber: txn.installments?.number ?? null,
      memo: txn.memo ?? null,
    },
    includeMemo,
  );
}

function hasStoredBilling(existing: ExistingBaseHashRecord | undefined): boolean {
  return (
    existing !== undefined &&
    (existing.processedDate !== undefined ||
      existing.installmentNumber !== undefined ||
      existing.memo !== undefined)
  );
}

function identifiersMatch(
  incoming: number | string | null | undefined,
  stored: number | string | null | undefined,
): boolean {
  const normIncoming = normalizedIdentifier(incoming);
  const normStored = normalizedIdentifier(stored);
  if (!normIncoming || !normStored) return false;
  const numIncoming = parseNumericIdentifier(normIncoming);
  const numStored = parseNumericIdentifier(normStored);
  if (numIncoming !== null && numStored !== null) return numIncoming === numStored;
  return normIncoming === normStored;
}

function matchesStoredRecord(txn: ScraperTransaction, existing: ExistingBaseHashRecord): boolean {
  const existingId = normalizedIdentifier(existing.identifier);
  const incomingId = normalizedIdentifier(txn.identifier);
  if (existingId) {
    if (!identifiersMatch(incomingId, existingId)) return false;
    return (
      !hasStoredBilling(existing) ||
      txnBillingKey(txn, false) === billingIdentityKey(existing, false)
    );
  }
  if (hasStoredBilling(existing)) {
    const includeMemo = incomingId === null;
    return txnBillingKey(txn, includeMemo) === billingIdentityKey(existing, includeMemo);
  }
  return true;
}

function exactIdentityKey(txn: ScraperTransaction): string | null {
  const rawId = normalizedIdentifier(txn.identifier);
  if (!rawId) return null;
  return `${rawId}\0${txnBillingKey(txn, false)}`;
}

function tieBreaker(txn: ScraperTransaction): string {
  const rawId = normalizedIdentifier(txn.identifier);
  return [rawId ?? '', txnBillingKey(txn, rawId === null)].join('\0');
}

function compareStrings(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function disambiguatedIdHash(baseRaw: string, rawId: string, txn: ScraperTransaction): string {
  return sha256(`${baseRaw}:id:${rawId}:bill:${txnBillingKey(txn, false)}`);
}

export function computeDisambiguatedIdHash(
  accountId: number,
  txn: ScraperTransaction,
): string | null {
  const rawId = normalizedIdentifier(txn.identifier);
  if (!rawId) return null;
  return disambiguatedIdHash(baseHashInput(accountId, txn), rawId, txn);
}

/**
 * Assign deterministic, backwards-compatible hashes for a scraped batch.
 *
 * Non-colliding transactions keep the legacy base hash (`accountId:date:chargedAmount:description`)
 * so existing database rows are never duplicated. When multiple transactions share a base hash
 * (in the same scrape or across scrapes against an existing DB row), the row matching the stored
 * charge retains the legacy base hash and each additional distinct charge gets a stable hash
 * independent of batch composition.
 */
export function assignTransactionHashes(
  accountId: number,
  txns: ScraperTransaction[],
  existingByBaseHash: ReadonlyMap<string, ExistingBaseHashRecord> = new Map(),
  existingDisambiguatedHashes: ReadonlySet<string> = new Set(),
): string[] {
  const baseRaws = txns.map((txn) => baseHashInput(accountId, txn));
  const baseHashes = baseRaws.map(sha256);
  const groups = new Map<string, number[]>();

  for (let i = 0; i < baseHashes.length; i++) {
    const hash = baseHashes[i];
    const indices = groups.get(hash);
    if (indices) indices.push(i);
    else groups.set(hash, [i]);
  }

  const assigned = [...baseHashes];

  for (const [baseHash, indices] of groups) {
    const existing = existingByBaseHash.get(baseHash);
    const existingId = normalizedIdentifier(existing?.identifier);
    const storedBilling = hasStoredBilling(existing);

    // Deduplicate exact repeats (same non-zero bank identifier + billing details from overlapping
    // billing-month fetches) before choosing hashes so [B] and [B, B] always agree.
    const reps: number[] = [];
    const duplicatesByRep = new Map<number, number[]>();
    const repByExactKey = new Map<string, number>();
    for (const idx of indices) {
      const exactKey = exactIdentityKey(txns[idx]);
      if (exactKey) {
        const existingRep = repByExactKey.get(exactKey);
        if (existingRep !== undefined) {
          duplicatesByRep.get(existingRep)!.push(idx);
          continue;
        }
        repByExactKey.set(exactKey, idx);
      }
      reps.push(idx);
      duplicatesByRep.set(idx, [idx]);
    }

    const assignGroup = (repIdx: number, hash: string) => {
      for (const idx of duplicatesByRep.get(repIdx)!) {
        assigned[idx] = hash;
      }
    };

    const knownDisambiguatedHash = (idx: number): string | null => {
      const rawId = normalizedIdentifier(txns[idx].identifier);
      if (!rawId) return null;
      const candidate = disambiguatedIdHash(baseRaws[idx], rawId, txns[idx]);
      return existingDisambiguatedHashes.has(candidate) ? candidate : null;
    };

    if (reps.length === 1) {
      const repIdx = reps[0];
      const txn = txns[repIdx];
      const rawId = normalizedIdentifier(txn.identifier);
      const storedDisambiguated = knownDisambiguatedHash(repIdx);
      if (storedDisambiguated) {
        assignGroup(repIdx, storedDisambiguated);
      } else if (existing && !matchesStoredRecord(txn, existing)) {
        assignGroup(
          repIdx,
          rawId
            ? disambiguatedIdHash(baseRaws[repIdx], rawId, txn)
            : sha256(`${baseRaws[repIdx]}:bill:${txnBillingKey(txn, true)}`),
        );
      } else {
        assignGroup(repIdx, baseHash);
      }
      continue;
    }

    const orderedReps = [...reps].sort((a, b) =>
      compareStrings(tieBreaker(txns[a]), tieBreaker(txns[b])),
    );

    let legacyOwnerIdx = orderedReps.find((idx) => knownDisambiguatedHash(idx) === null) ?? -1;
    if (existing && (existingId || storedBilling)) {
      const eligible = orderedReps.filter((idx) => knownDisambiguatedHash(idx) === null);
      const matched = existingId
        ? eligible.find((idx) => matchesStoredRecord(txns[idx], existing))
        : (eligible.find(
            (idx) =>
              !normalizedIdentifier(txns[idx].identifier) &&
              matchesStoredRecord(txns[idx], existing),
          ) ?? eligible.find((idx) => matchesStoredRecord(txns[idx], existing)));
      legacyOwnerIdx = matched ?? -1;
    }

    const noIdBillOccurrences = new Map<string, number>();
    if (existing && storedBilling && !existingId) {
      noIdBillOccurrences.set(billingIdentityKey(existing, true), 1);
    } else if (legacyOwnerIdx !== -1 && !normalizedIdentifier(txns[legacyOwnerIdx].identifier)) {
      noIdBillOccurrences.set(txnBillingKey(txns[legacyOwnerIdx], true), 1);
    }

    for (const repIdx of orderedReps) {
      if (repIdx === legacyOwnerIdx) {
        assignGroup(repIdx, baseHash);
        continue;
      }

      const txn = txns[repIdx];
      const baseRaw = baseRaws[repIdx];
      const rawId = normalizedIdentifier(txn.identifier);
      if (rawId) {
        assignGroup(repIdx, disambiguatedIdHash(baseRaw, rawId, txn));
        continue;
      }

      const bill = txnBillingKey(txn, true);
      const occ = noIdBillOccurrences.get(bill) ?? 0;
      noIdBillOccurrences.set(bill, occ + 1);
      assignGroup(
        repIdx,
        occ === 0
          ? sha256(`${baseRaw}:bill:${bill}`)
          : sha256(`${baseRaw}:bill:${bill}:occ:${occ}`),
      );
    }
  }

  return assigned;
}
