import { createHash } from 'node:crypto';
import type { ScraperTransaction } from '../shared/types.js';

function sha256(raw: string): string {
  return createHash('sha256').update(raw).digest('hex');
}

function baseHashInput(accountId: number, txn: ScraperTransaction): string {
  return `${accountId}:${txn.date}:${txn.chargedAmount}:${txn.description}`;
}

export function computeBaseHash(accountId: number, txn: ScraperTransaction): string {
  return sha256(baseHashInput(accountId, txn));
}

function normalizedIdentifier(identifier: number | string | undefined): string | null {
  if (identifier === undefined || identifier === null) return null;
  const trimmed = String(identifier).trim();
  if (!trimmed || /^0+$/.test(trimmed)) return null;
  return trimmed;
}

export function parseNumericIdentifier(identifier: number | string | undefined): number | null {
  if (identifier === undefined || identifier === null) return null;
  const num = Number(identifier);
  return Number.isFinite(num) ? num : null;
}

function tieBreaker(txn: ScraperTransaction): string {
  return [
    normalizedIdentifier(txn.identifier) ?? '',
    txn.processedDate ?? '',
    String(txn.installments?.number ?? ''),
    txn.memo ?? '',
  ].join('\0');
}

/**
 * Assign deterministic, backwards-compatible hashes for a scraped batch.
 *
 * Non-colliding transactions keep the legacy base hash (`accountId:date:chargedAmount:description`)
 * so existing database rows are never duplicated. When multiple transactions in the same scrape
 * share a base hash (for example, two identical airline tickets bought on the same day), one row
 * retains the legacy base hash (preferring whichever matches an existing DB row's identifier) and
 * each additional distinct transaction gets a stable disambiguated hash.
 */
export function assignTransactionHashes(
  accountId: number,
  txns: ScraperTransaction[],
  existingByBaseHash: ReadonlyMap<string, { identifier: number | null }> = new Map(),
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
    if (indices.length <= 1) continue;

    const ordered = [...indices].sort((a, b) =>
      tieBreaker(txns[a]).localeCompare(tieBreaker(txns[b])),
    );

    const existing = existingByBaseHash.get(baseHash);
    let legacyOwnerIdx = ordered[0];
    if (existing?.identifier != null) {
      const matched = ordered.find(
        (idx) => parseNumericIdentifier(txns[idx].identifier) === existing.identifier,
      );
      if (matched !== undefined) legacyOwnerIdx = matched;
    }

    const idCounts = new Map<string, number>();
    for (const idx of ordered) {
      const rawId = normalizedIdentifier(txns[idx].identifier);
      if (rawId) idCounts.set(rawId, (idCounts.get(rawId) ?? 0) + 1);
    }

    const seenExactIdentity = new Map<string, string>();
    const legacyTxn = txns[legacyOwnerIdx];
    const legacyId = normalizedIdentifier(legacyTxn.identifier);
    if (legacyId && (idCounts.get(legacyId) ?? 0) > 1) {
      const key = `${legacyId}\0${legacyTxn.processedDate}\0${legacyTxn.installments?.number ?? ''}\0${legacyTxn.memo ?? ''}`;
      seenExactIdentity.set(key, baseHash);
    }

    let occurrence = 0;
    for (const idx of ordered) {
      if (idx === legacyOwnerIdx) {
        assigned[idx] = baseHash;
        continue;
      }

      const txn = txns[idx];
      const baseRaw = baseRaws[idx];
      const rawId = normalizedIdentifier(txn.identifier);

      if (rawId && idCounts.get(rawId) === 1) {
        assigned[idx] = sha256(`${baseRaw}:id:${rawId}`);
        continue;
      }

      if (rawId) {
        // Identical non-zero bank identifier + billing details in one scrape come from overlapping
        // billing-month fetches, not distinct charges — keep the same hash so the DB deduplicates.
        const exactKey = `${rawId}\0${txn.processedDate}\0${txn.installments?.number ?? ''}\0${txn.memo ?? ''}`;
        const existingHash = seenExactIdentity.get(exactKey);
        if (existingHash) {
          assigned[idx] = existingHash;
          continue;
        }
        occurrence += 1;
        const nextHash = sha256(`${baseRaw}:occ:${occurrence}`);
        seenExactIdentity.set(exactKey, nextHash);
        assigned[idx] = nextHash;
        continue;
      }

      occurrence += 1;
      assigned[idx] = sha256(`${baseRaw}:occ:${occurrence}`);
    }
  }

  return assigned;
}
