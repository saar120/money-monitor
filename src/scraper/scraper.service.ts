import { createScraper, CompanyTypes } from 'israeli-bank-scrapers-core';
import { eq, and, inArray } from 'drizzle-orm';
import { db } from '../db/connection.js';
import { accounts, transactions, scrapeLogs, accountBalanceHistory } from '../db/schema.js';
import { getCredentials } from './credential-store.js';
import { config } from '../config.js';
import type {
  Account,
  ScraperTransaction,
  ScraperAccountResult,
  NewTransaction,
  CompanyId,
} from '../shared/types.js';
import { toIsraelDateStr, todayInIsrael } from '../shared/dates.js';
import { getAccountType } from '../shared/types.js';
import {
  enqueuePostImport,
  runPostImport,
  type PostImportResult,
} from '../services/post-import.js';
import { waitForOtp } from './otp-bridge.js';
import { waitForManualAction } from './manual-action-bridge.js';
import { broadcastSseEvent } from '../api/sse.js';
import { ensureChromium } from './chromium.js';
import { resolveChargedCurrency } from './transaction-currency.js';
import {
  assignTransactionHashes,
  billingIdentityKey,
  computeBaseHash,
  computeDisambiguatedIdHash,
  normalizedIdentifier,
  parseNumericIdentifier,
  type ExistingBaseHashRecord,
} from './transaction-hash.js';
import { oneZeroDateFieldsOverlap } from '../services/transaction-identity.js';

export const MANUAL_LOGIN_COMPANIES = new Set(['isracard', 'amex']);

function mapTransaction(accountId: number, txn: ScraperTransaction, hash: string): NewTransaction {
  const meta: Record<string, string> = {};
  if (txn.category) meta.bankCategory = txn.category;
  const numericIdentifier = parseNumericIdentifier(txn.identifier);
  const rawIdentifier = normalizedIdentifier(txn.identifier);
  if (numericIdentifier === null && rawIdentifier) {
    meta.rawIdentifier = rawIdentifier;
  }

  return {
    accountId,
    identifier: numericIdentifier,
    date: toIsraelDateStr(txn.date),
    processedDate: toIsraelDateStr(txn.processedDate),
    originalAmount: txn.originalAmount,
    originalCurrency: txn.originalCurrency,
    chargedAmount: txn.chargedAmount,
    chargedCurrency: resolveChargedCurrency(txn),
    description: txn.description,
    memo: txn.memo ?? null,
    type: txn.type,
    status: txn.status,
    installmentNumber: txn.installments?.number ?? null,
    installmentTotal: txn.installments?.total ?? null,
    meta: Object.keys(meta).length > 0 ? JSON.stringify(meta) : null,
    hash,
  };
}

function parseMetaObject(meta: string | null): Record<string, unknown> {
  if (!meta) return {};
  try {
    const parsed = JSON.parse(meta);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

function storedTransactionIdentifier(row: {
  identifier: number | null;
  meta: string | null;
}): number | string | null {
  if (row.identifier != null) return row.identifier;
  const raw = parseMetaObject(row.meta).rawIdentifier;
  return typeof raw === 'string' && raw.length > 0 ? raw : null;
}

function hasOneZeroReference(meta: string | null): boolean {
  try {
    return typeof JSON.parse(meta ?? '{}').oneZeroReference === 'string';
  } catch {
    return false;
  }
}

function descriptionTokens(description: string): Set<string> {
  const tokens = new Set(description.match(/[\p{L}]{3,}/gu) ?? []);
  for (const token of tokens) {
    if (/^[למב][\u0590-\u05FF]{3,}$/.test(token)) tokens.add(token.slice(1));
  }
  return tokens;
}

/** Match only when the amount/dates identify one movement, or the wording uniquely separates a repeated amount. */
function findOneZeroImportMatches(
  scraped: NewTransaction[],
  imported: (typeof transactions.$inferSelect)[],
  existingHashes: Set<string>,
): Map<number, number> {
  const candidates = scraped.map((row) =>
    existingHashes.has(row.hash)
      ? []
      : imported.filter(
          (existing) =>
            Math.round(existing.chargedAmount * 100) === Math.round(row.chargedAmount * 100) &&
            oneZeroDateFieldsOverlap(
              { movementDate: row.processedDate, valueDate: row.date },
              existing,
            ),
        ),
  );
  const matches = new Map<number, number>();
  const claimed = new Set<number>();

  for (let i = 0; i < scraped.length; i++) {
    const options = candidates[i];
    if (
      options.length === 1 &&
      candidates.filter((rows) => rows.includes(options[0])).length === 1
    ) {
      matches.set(i, options[0].id);
      claimed.add(options[0].id);
    }
  }

  // ponytail: Repeated same-amount movements need a unique shared name; uncertain pairs stay separate.
  const tokens = scraped.map((row) => descriptionTokens(row.description));
  const importedTokens = new Map(
    imported.map((row) => [row.id, descriptionTokens(row.description)]),
  );
  const score = (i: number, id: number) =>
    [...tokens[i]].filter((token) => importedTokens.get(id)?.has(token)).length;

  for (let i = 0; i < scraped.length; i++) {
    if (matches.has(i)) continue;
    const options = candidates[i];
    const ranked = options.map((row) => ({ id: row.id, score: score(i, row.id) }));
    ranked.sort((a, b) => b.score - a.score);
    const best = ranked[0];
    if (!best || claimed.has(best.id) || best.score < 2 || best.score === ranked[1]?.score)
      continue;
    const competitors = candidates
      .map((rows, index) => ({ index, matches: rows.some((row) => row.id === best.id) }))
      .filter((entry) => entry.matches && !matches.has(entry.index))
      .map((entry) => score(entry.index, best.id));
    if (
      competitors.filter((value) => value === best.score).length !== 1 ||
      competitors.some((value) => value > best.score)
    )
      continue;
    matches.set(i, best.id);
    claimed.add(best.id);
  }

  return matches;
}

/** Find or create a DB account row for a specific card returned by the scraper. */
function resolveAccountForCard(
  parentAccount: Account,
  scraperAccount: ScraperAccountResult,
): Account {
  const cardNumber = scraperAccount.accountNumber;

  // 1. If the parent account has no accountNumber yet, claim it for this card
  if (!parentAccount.accountNumber) {
    db.update(accounts)
      .set({ accountNumber: cardNumber })
      .where(eq(accounts.id, parentAccount.id))
      .run();
    return { ...parentAccount, accountNumber: cardNumber };
  }

  // 2. If this card matches the parent, return it
  if (parentAccount.accountNumber === cardNumber) {
    return parentAccount;
  }

  // 3. Look for an existing sibling account with same credentialsRef + accountNumber
  const existing = db
    .select()
    .from(accounts)
    .where(
      and(
        eq(accounts.credentialsRef, parentAccount.credentialsRef),
        eq(accounts.accountNumber, cardNumber),
      ),
    )
    .get();

  if (existing) return existing;

  // 4. Auto-create a new account for this card
  const suffix = cardNumber.slice(-4);
  const newAccount = db
    .insert(accounts)
    .values({
      companyId: parentAccount.companyId,
      displayName: `${parentAccount.displayName} (${suffix})`,
      accountNumber: cardNumber,
      accountType: getAccountType(parentAccount.companyId as CompanyId),
      credentialsRef: parentAccount.credentialsRef,
    })
    .returning()
    .get();

  return newAccount;
}

export interface ScrapeResult {
  success: boolean;
  accountId: number;
  transactionsFound: number;
  transactionsNew: number;
  durationMs: number;
  error?: string;
  errorType?: string;
}

export interface ScrapeAccountResult {
  results: ScrapeResult[];
  /** Background categorization promise — await before reading categories. */
  categorizePending: Promise<PostImportResult | void> | null;
}

export async function scrapeAccount(
  account: Account,
  sessionId?: number,
  signal?: AbortSignal,
): Promise<ScrapeAccountResult> {
  const startedAt = new Date().toISOString();
  const startMs = Date.now();

  if (signal?.aborted) {
    return {
      results: [
        {
          success: false,
          accountId: account.id,
          transactionsFound: 0,
          transactionsNew: 0,
          durationMs: 0,
          error: 'Cancelled',
          errorType: 'CANCELLED',
        },
      ],
      categorizePending: null,
    };
  }

  const credentials = getCredentials(account.credentialsRef);
  if (!credentials) {
    const durationMs = Date.now() - startMs;
    console.error(
      `[Scrape] ${account.displayName}: No credentials found (ref: ${account.credentialsRef})`,
    );
    const errorResult = {
      success: false,
      accountId: account.id,
      transactionsFound: 0,
      transactionsNew: 0,
      durationMs,
      error: 'No credentials found for this account',
      errorType: 'MISSING_CREDENTIALS',
    };
    db.insert(scrapeLogs)
      .values({
        accountId: account.id,
        sessionId: sessionId ?? null,
        status: 'error',
        errorType: 'MISSING_CREDENTIALS',
        errorMessage: errorResult.error,
        transactionsFound: 0,
        transactionsNew: 0,
        durationMs,
        startedAt,
        completedAt: new Date().toISOString(),
      })
      .run();
    return { results: [errorResult], categorizePending: null };
  }

  const startDate = new Date();
  startDate.setMonth(startDate.getMonth() - config.SCRAPE_START_DATE_MONTHS_BACK);

  try {
    const accountType = getAccountType(account.companyId as CompanyId);
    const executablePath = await ensureChromium();
    signal?.throwIfAborted();

    const scraper = createScraper({
      companyId: CompanyTypes[account.companyId as keyof typeof CompanyTypes],
      startDate,
      combineInstallments: false,
      ...(config.ISRACARD_SECTORS &&
      (account.companyId === 'isracard' || account.companyId === 'amex')
        ? { additionalTransactionInformation: true }
        : {}),
      showBrowser: account.manualLogin || account.showBrowser,
      timeout: config.SCRAPE_TIMEOUT,
      defaultTimeout: config.SCRAPE_TIMEOUT,
      executablePath,
      args: ['--disable-gpu', '--disable-blink-features=AutomationControlled'],
      ...(accountType === 'credit_card' ? { futureMonthsToScrape: 1 } : {}),
    });

    // For manual login: override login() to open the page and wait for user
    if (account.manualLogin) {
      (scraper as any).login = async () => {
        // Ask the user to log in manually via the dashboard
        await waitForManualAction(
          account.id,
          (challenge) => {
            broadcastSseEvent({
              type: 'manual-action-required',
              ...challenge,
              accountId: account.id,
              message: `Please log in manually for ${account.displayName}. A browser window is open — complete the login there, then click "Done" here.`,
            });
          },
          { sessionId, signal },
        );

        return { success: true };
      };
    }

    const otpCodeRetriever = async () => {
      return waitForOtp(
        account.id,
        (challenge) => {
          broadcastSseEvent({
            type: 'otp-required',
            ...challenge,
            accountId: account.id,
            message: `OTP required for ${account.displayName}`,
          });
        },
        { sessionId, signal },
      );
    };

    // Cast to any since credential shape varies by company
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const result = await scraper.scrape({ ...(credentials as any), otpCodeRetriever });

    signal?.throwIfAborted();

    if (!result.success) {
      console.error(
        `[Scrape] ${account.displayName} (${account.companyId}) failed: ${result.errorType} — ${result.errorMessage}`,
      );
      const durationMs = Date.now() - startMs;
      db.insert(scrapeLogs)
        .values({
          accountId: account.id,
          sessionId: sessionId ?? null,
          status: 'error',
          errorType: result.errorType ?? 'UNKNOWN_ERROR',
          errorMessage: result.errorMessage ?? 'Scrape failed',
          transactionsFound: 0,
          transactionsNew: 0,
          durationMs,
          startedAt,
          completedAt: new Date().toISOString(),
        })
        .run();

      return {
        results: [
          {
            success: false,
            accountId: account.id,
            transactionsFound: 0,
            transactionsNew: 0,
            durationMs,
            error: result.errorMessage,
            errorType: result.errorType,
          },
        ],
        categorizePending: null,
      };
    }

    const allResults: ScrapeResult[] = [];
    const newIds: number[] = [];
    let parentRef = account;

    const processingJobId = db.transaction(() => {
      for (const scraperAccount of result.accounts ?? []) {
        const targetAccount = resolveAccountForCard(parentRef, scraperAccount);

        // Keep parent reference up to date so the next card sees the correct accountNumber
        if (targetAccount.id === parentRef.id) {
          parentRef = targetAccount;
        }

        if (scraperAccount.balance != null) {
          db.update(accounts)
            .set({ balance: scraperAccount.balance })
            .where(eq(accounts.id, targetAccount.id))
            .run();

          db.insert(accountBalanceHistory)
            .values({
              accountId: targetAccount.id,
              date: todayInIsrael(),
              balance: scraperAccount.balance,
            })
            .onConflictDoUpdate({
              target: [accountBalanceHistory.accountId, accountBalanceHistory.date],
              set: { balance: scraperAccount.balance },
            })
            .run();
        }

        const txns = (scraperAccount.txns ?? []).filter((txn) => txn.status !== 'pending');
        const baseHashSet = new Set(txns.map((txn) => computeBaseHash(targetAccount.id, txn)));
        const lookupHashes = [...baseHashSet];
        for (const txn of txns) {
          const disambiguated = computeDisambiguatedIdHash(targetAccount.id, txn);
          if (disambiguated && !baseHashSet.has(disambiguated)) lookupHashes.push(disambiguated);
        }
        const uniqueLookupHashes = [...new Set(lookupHashes)];
        const existingByBaseHash = new Map<
          string,
          ExistingBaseHashRecord & { id: number; meta: string | null }
        >();
        const existingDisambiguatedHashes = new Set<string>();
        for (let offset = 0; offset < uniqueLookupHashes.length; offset += 500) {
          const existingRows = db
            .select({
              id: transactions.id,
              hash: transactions.hash,
              identifier: transactions.identifier,
              processedDate: transactions.processedDate,
              installmentNumber: transactions.installmentNumber,
              memo: transactions.memo,
              meta: transactions.meta,
            })
            .from(transactions)
            .where(
              and(
                eq(transactions.accountId, targetAccount.id),
                inArray(transactions.hash, uniqueLookupHashes.slice(offset, offset + 500)),
              ),
            )
            .all();
          for (const row of existingRows) {
            if (baseHashSet.has(row.hash)) {
              existingByBaseHash.set(row.hash, {
                id: row.id,
                identifier: storedTransactionIdentifier(row),
                processedDate: row.processedDate,
                installmentNumber: row.installmentNumber,
                memo: row.memo,
                meta: row.meta,
              });
            } else {
              existingDisambiguatedHashes.add(row.hash);
            }
          }
        }
        const assignedHashes = assignTransactionHashes(
          targetAccount.id,
          txns,
          existingByBaseHash,
          existingDisambiguatedHashes,
        );

        // Backfill rawIdentifier onto legacy rows (identifier=null, no meta.rawIdentifier) when
        // exactly one distinct incoming charge unambiguously matches the stored billing identity.
        const legacyCandidates = new Map<string, Map<string, ScraperTransaction>>();
        for (let i = 0; i < txns.length; i++) {
          const txn = txns[i];
          const baseHash = computeBaseHash(targetAccount.id, txn);
          if (assignedHashes[i] !== baseHash) continue;
          const existingRow = existingByBaseHash.get(baseHash);
          if (!existingRow || existingRow.identifier != null) continue;
          const bill = billingIdentityKey({
            processedDate: txn.processedDate,
            installmentNumber: txn.installments?.number ?? null,
            memo: txn.memo ?? null,
          });
          const repKey = `${normalizedIdentifier(txn.identifier) ?? ''}\0${bill}`;
          let group = legacyCandidates.get(baseHash);
          if (!group) {
            group = new Map();
            legacyCandidates.set(baseHash, group);
          }
          group.set(repKey, txn);
        }
        for (const [baseHash, repMap] of legacyCandidates) {
          const existingRow = existingByBaseHash.get(baseHash)!;
          const storedBill = billingIdentityKey(existingRow);
          const matches = [...repMap.values()].filter(
            (txn) =>
              billingIdentityKey({
                processedDate: txn.processedDate,
                installmentNumber: txn.installments?.number ?? null,
                memo: txn.memo ?? null,
              }) === storedBill,
          );
          if (matches.length !== 1) continue;
          const rawId = normalizedIdentifier(matches[0]!.identifier);
          if (!rawId || parseNumericIdentifier(matches[0]!.identifier) !== null) continue;
          const nextMeta = parseMetaObject(existingRow.meta);
          nextMeta.rawIdentifier = rawId;
          db.update(transactions)
            .set({ meta: JSON.stringify(nextMeta) })
            .where(eq(transactions.id, existingRow.id))
            .run();
        }
        const mappedTxns = txns.map((txn, idx) =>
          mapTransaction(targetAccount.id, txn, assignedHashes[idx]),
        );
        const existing =
          account.companyId === 'oneZero'
            ? db
                .select()
                .from(transactions)
                .where(eq(transactions.accountId, targetAccount.id))
                .all()
            : [];
        const imported = existing.filter((row) => hasOneZeroReference(row.meta));
        const existingHashes = new Set(existing.map((row) => row.hash));
        const importMatches = findOneZeroImportMatches(mappedTxns, imported, existingHashes);
        let accountFound = 0;
        let accountNew = 0;

        for (const [index, txn] of txns.entries()) {
          accountFound++;

          const mapped = mappedTxns[index];
          try {
            const importedId = importMatches.get(index);
            if (importedId != null && !existingHashes.has(mapped.hash)) {
              db.update(transactions)
                .set({ hash: mapped.hash })
                .where(eq(transactions.id, importedId))
                .run();
              existingHashes.add(mapped.hash);
              continue;
            }
            const insertResult = db
              .insert(transactions)
              .values({
                ...mapped,
                expenseOwnerType: targetAccount.memberId != null ? 'member' : 'unassigned',
                expenseOwnerMemberId: targetAccount.memberId ?? null,
                ownerSource: targetAccount.memberId != null ? 'account' : 'unassigned',
                ownerConfidence: targetAccount.memberId != null ? 1 : null,
                scrapeSessionId: sessionId ?? null,
              })
              .onConflictDoNothing({ target: transactions.hash })
              .run();
            if (insertResult.changes > 0) {
              accountNew++;
              newIds.push(Number(insertResult.lastInsertRowid));
            }
          } catch (dbErr) {
            console.error(
              `[Scrape] DB insert failed for txn "${txn.description}":`,
              dbErr instanceof Error ? dbErr.message : dbErr,
            );
            throw dbErr;
          }
        }

        const durationMs = Date.now() - startMs;
        db.insert(scrapeLogs)
          .values({
            accountId: targetAccount.id,
            sessionId: sessionId ?? null,
            status: 'success',
            transactionsFound: accountFound,
            transactionsNew: accountNew,
            durationMs,
            startedAt,
            completedAt: new Date().toISOString(),
          })
          .run();

        allResults.push({
          success: true,
          accountId: targetAccount.id,
          transactionsFound: accountFound,
          transactionsNew: accountNew,
          durationMs,
        });
      }

      // Update lastScrapedAt for all accounts sharing this credential
      db.update(accounts)
        .set({ lastScrapedAt: new Date().toISOString() })
        .where(eq(accounts.credentialsRef, account.credentialsRef))
        .run();

      return enqueuePostImport(`scrape:${sessionId ?? 'single'}:${account.id}`, newIds);
    });
    const categorizePending = runPostImport(processingJobId, signal);

    return { results: allResults, categorizePending };
  } catch (err) {
    if (signal?.aborted)
      return {
        results: [
          {
            success: false,
            accountId: account.id,
            transactionsFound: 0,
            transactionsNew: 0,
            durationMs: Date.now() - startMs,
            error: 'Cancelled',
            errorType: 'CANCELLED',
          },
        ],
        categorizePending: null,
      };
    const durationMs = Date.now() - startMs;
    const errorMessage = err instanceof Error ? err.message : String(err);
    console.error(
      `[Scrape] ${account.displayName} (${account.companyId}) exception:`,
      errorMessage,
    );
    db.insert(scrapeLogs)
      .values({
        accountId: account.id,
        sessionId: sessionId ?? null,
        status: 'error',
        errorType: 'EXCEPTION',
        errorMessage,
        transactionsFound: 0,
        transactionsNew: 0,
        durationMs,
        startedAt,
        completedAt: new Date().toISOString(),
      })
      .run();

    return {
      results: [
        {
          success: false,
          accountId: account.id,
          transactionsFound: 0,
          transactionsNew: 0,
          durationMs,
          error: errorMessage,
          errorType: 'EXCEPTION',
        },
      ],
      categorizePending: null,
    };
  }
}
