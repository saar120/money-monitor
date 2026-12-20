import { and, desc, eq, gt, gte, inArray, isNull, lt, lte, or, sql, type SQL } from 'drizzle-orm';
import type { BetterSQLite3Database } from 'drizzle-orm/better-sqlite3';
import * as schema from '../db/schema.js';
import {
  applyTransactionCommand,
  transactionCommandSchema,
} from '../services/transaction-command.js';
import { acceptFinancialCommand, FinancialCommandError } from '../services/financial-command.js';
import { MobileBootstrapSectionReadError } from './bootstrap-adapter.js';
import {
  boundedMobileText,
  maskAccountIdentifier,
  mobileTransactionDisplayName,
  mobileTransactionNote,
  projectMobileMoney,
  projectMobileTransactionDirection,
  projectMobileTransactionStatus,
} from './mobile-transaction-projection.js';
import { createMobilePublicIdProjector } from './mobile-public-id.js';
import {
  canonicalTransactionFilterFingerprint,
  createMobileTransactionCursorCodec,
  type MobileTransactionCursorPosition,
} from './transaction-cursor.js';
import type {
  MobileTransactionDetail,
  MobileTransactionListEnvelope,
  MobileTransactionItem,
  MobileTransactionQuery,
  MobileTransactionUpdate,
} from './transaction-contract.js';
import type { MobileTransactionReadContext } from './transaction-routes.js';

type MoneyMonitorDatabase = BetterSQLite3Database<typeof schema>;
type MobileTransactionListData = MobileTransactionListEnvelope['data'];

export interface ProductionMobileTransactionPortOptions {
  db: MoneyMonitorDatabase;
  publicIdKey: string;
}

export interface ProductionMobileTransactionPorts {
  list(
    query: Readonly<MobileTransactionQuery>,
    context: Readonly<MobileTransactionReadContext>,
  ): MobileTransactionListData;
  detail(
    publicId: string,
    context: Readonly<MobileTransactionReadContext>,
  ): MobileTransactionDetail | null;
  update(
    publicId: string,
    update: MobileTransactionUpdate,
    context: Readonly<MobileTransactionReadContext>,
  ): MobileTransactionDetail | null;
  categorize(
    publicIds: string[],
    context: Readonly<MobileTransactionReadContext>,
    runCategorize: (ids: number[]) => Promise<{ categorized: number }>,
  ): Promise<{ categorized: number; transactions: MobileTransactionItem[] }>;
  reviewOptions(): { categories: string[]; owners: string[] };
}

interface ProjectableTransactionRow {
  transactionId: number;
  resourceVersion: number;
  occurredOn: string;
  reportingOn: string;
  description: string;
  note: string | null;
  chargedAmount: number;
  chargedCurrency: string;
  transactionStatus: string;
  categorySuggestions: string[] | null;
  categoryName: string | null;
  categoryId: number | null;
  categoryLabel: string | null;
  accountId: number | null;
  accountName: string | null;
  accountNumber: string | null;
  needsReview: boolean;
  ignored: boolean;
  effectiveOn: string | null;
  ownerType: string | null;
  ownerName: string | null;
}

function financialDate(value: string): string {
  const candidate = value.slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(candidate)) {
    throw new MobileBootstrapSectionReadError('source_unavailable', false);
  }
  const parsed = new Date(`${candidate}T00:00:00.000Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== candidate) {
    throw new MobileBootstrapSectionReadError('source_unavailable', false);
  }
  return candidate;
}

function literalSearchExpression(query: string): string | null {
  const tokens =
    query
      .normalize('NFKC')
      .match(/[\p{L}\p{N}]+/gu)
      ?.slice(0, 12) ?? [];
  if (tokens.length === 0) return null;
  return `{description note} : (${tokens.map((token) => `"${token}"*`).join(' AND ')})`;
}

export function createProductionMobileTransactionPorts(
  options: ProductionMobileTransactionPortOptions,
): ProductionMobileTransactionPorts {
  const publicId = createMobilePublicIdProjector(options.publicIdKey);
  const cursorCodec = createMobileTransactionCursorCodec(options.publicIdKey);
  const transactionIdsByPublicId = new Map<string, number>();
  let highestMappedTransactionId = 0;

  function suggestionLabels() {
    return new Map(
      options.db
        .select({ name: schema.categories.name, label: schema.categories.label })
        .from(schema.categories)
        .all()
        .map((c) => [c.name, boundedMobileText(c.label, 'Category', 80)]),
    );
  }
  // Resolve labels at most once per response, only if a row has suggestions.
  function projector() {
    let labels: ReturnType<typeof suggestionLabels> | undefined;
    return (row: ProjectableTransactionRow) => {
      const suggestions = new Set<string>();
      if (row.needsReview && row.categorySuggestions?.length) {
        labels ??= suggestionLabels();
        for (const name of row.categorySuggestions) {
          const label = labels.get(name);
          if (label) suggestions.add(label);
          if (suggestions.size === 3) break;
        }
      }
      return projectRow(row, [...suggestions]);
    };
  }

  function projectRow(
    row: ProjectableTransactionRow,
    suggestions: string[],
  ): MobileTransactionItem {
    if (row.accountId === null || row.accountName === null) {
      throw new MobileBootstrapSectionReadError('source_unavailable', false);
    }
    const note = mobileTransactionNote(row.note);
    return {
      id: publicId('transaction', row.transactionId),
      resourceVersion: row.resourceVersion,
      occurredOn: financialDate(row.occurredOn),
      displayName: mobileTransactionDisplayName(row.description),
      amount: projectMobileMoney(Math.abs(row.chargedAmount), row.chargedCurrency),
      direction: projectMobileTransactionDirection(row.chargedAmount),
      status: projectMobileTransactionStatus(row.transactionStatus),
      category:
        row.categoryName && row.categoryId !== null
          ? {
              id: publicId('category', row.categoryId),
              label: boundedMobileText(row.categoryLabel ?? row.categoryName, 'Category', 80),
            }
          : null,
      account: {
        id: publicId('account', row.accountId),
        displayName: boundedMobileText(row.accountName, 'Account', 80),
        identifierMask: maskAccountIdentifier(row.accountNumber),
      },
      ...(suggestions.length ? { categorySuggestions: suggestions } : {}),
      needsReview: row.needsReview,
      excludedFromReports: row.ignored,
      effectiveOn: row.effectiveOn ? financialDate(row.effectiveOn) : null,
      ...(note ? { note } : {}),
      owner:
        row.ownerType === 'member' && row.ownerName
          ? { kind: 'member', displayName: boundedMobileText(row.ownerName, 'Member', 80) }
          : row.ownerType === 'shared'
            ? { kind: 'shared', displayName: null }
            : row.ownerType === 'unassigned'
              ? { kind: 'unassigned', displayName: null }
              : { kind: 'unknown', displayName: null },
    };
  }

  function localAccountId(publicAccountId: string): number | null {
    const rows = options.db.select({ id: schema.accounts.id }).from(schema.accounts).all();
    return rows.find((row) => publicId('account', row.id) === publicAccountId)?.id ?? null;
  }

  function refreshTransactionIdMap(): void {
    const rows = options.db
      .select({ id: schema.transactions.id })
      .from(schema.transactions)
      .where(gt(schema.transactions.id, highestMappedTransactionId))
      .orderBy(schema.transactions.id)
      .all();
    for (const row of rows) {
      transactionIdsByPublicId.set(publicId('transaction', row.id), row.id);
      highestMappedTransactionId = Math.max(highestMappedTransactionId, row.id);
    }
  }

  function localTransactionId(publicTransactionId: string): number | null {
    const known = transactionIdsByPublicId.get(publicTransactionId);
    if (known !== undefined) return known;
    refreshTransactionIdMap();
    return transactionIdsByPublicId.get(publicTransactionId) ?? null;
  }

  const selection = {
    transactionId: schema.transactions.id,
    resourceVersion: schema.transactions.resourceVersion,
    occurredOn: schema.transactions.date,
    reportingOn: schema.transactions.reportingDate,
    description: schema.transactions.description,
    note: schema.transactions.note,
    chargedAmount: schema.transactions.chargedAmount,
    chargedCurrency: schema.transactions.chargedCurrency,
    transactionStatus: schema.transactions.status,
    categorySuggestions: schema.transactions.categorySuggestions,
    categoryName: schema.transactions.category,
    categoryId: schema.categories.id,
    categoryLabel: schema.categories.label,
    accountId: schema.accounts.id,
    accountName: schema.accounts.displayName,
    accountNumber: schema.accounts.accountNumber,
    needsReview: schema.transactions.needsReview,
    ignored: schema.transactions.ignored,
    effectiveOn: schema.transactions.effectiveDate,
    ownerType: schema.transactions.expenseOwnerType,
    ownerName: schema.members.name,
  };

  function list(
    query: Readonly<MobileTransactionQuery>,
    context: Readonly<MobileTransactionReadContext>,
  ): MobileTransactionListData {
    const fingerprint = canonicalTransactionFilterFingerprint(query);
    const binding = { filterFingerprint: fingerprint, financialDate: context.financialDate };
    let cursor: MobileTransactionCursorPosition | null = null;
    if (query.cursor) cursor = cursorCodec.decode(query.cursor, binding);
    const snapshotCeilingId =
      cursor?.snapshotCeilingId ??
      options.db
        .select({ value: sql<number>`COALESCE(MAX(${schema.transactions.id}), 0)` })
        .from(schema.transactions)
        .get()?.value ??
      0;

    const conditions: SQL[] = [
      lte(schema.transactions.reportingDate, context.financialDate),
      lte(schema.transactions.id, snapshotCeilingId),
    ];
    if (query.startDate) conditions.push(gte(schema.transactions.reportingDate, query.startDate));
    if (query.endDate) conditions.push(lte(schema.transactions.reportingDate, query.endDate));
    if (!query.includeExcluded) conditions.push(eq(schema.transactions.ignored, false));
    if (query.needsReview !== undefined) {
      conditions.push(eq(schema.transactions.needsReview, query.needsReview));
    }
    if (query.direction === 'debit') conditions.push(lt(schema.transactions.chargedAmount, 0));
    if (query.direction === 'credit') conditions.push(gt(schema.transactions.chargedAmount, 0));
    if (query.direction === 'unknown') conditions.push(eq(schema.transactions.chargedAmount, 0));
    if (query.status === 'posted') conditions.push(eq(schema.transactions.status, 'completed'));
    if (query.status === 'pending') conditions.push(eq(schema.transactions.status, 'pending'));
    if (query.status === 'unknown') {
      conditions.push(sql`${schema.transactions.status} NOT IN ('completed', 'pending')`);
    }
    if (query.accountId) {
      const accountId = localAccountId(query.accountId);
      if (accountId === null) {
        return {
          financialDate: context.financialDate,
          transactions: [],
          page: { hasMore: false, nextCursor: null },
        };
      }
      conditions.push(eq(schema.transactions.accountId, accountId));
    }
    const selectedCategories = query.categories ?? (query.category ? [query.category] : []);
    if (selectedCategories.length > 0) {
      const namedCategories = selectedCategories.filter((name) => name !== 'Uncategorized');
      conditions.push(
        or(
          ...(selectedCategories.includes('Uncategorized')
            ? [isNull(schema.transactions.category)]
            : []),
          ...(namedCategories.length > 0
            ? [
                inArray(schema.transactions.category, namedCategories),
                inArray(schema.categories.label, namedCategories),
              ]
            : []),
        ) as SQL,
      );
    }
    if (query.q) {
      const expression = literalSearchExpression(query.q);
      if (expression === null) {
        return {
          financialDate: context.financialDate,
          transactions: [],
          page: { hasMore: false, nextCursor: null },
        };
      }
      conditions.push(
        sql`${schema.transactions.id} IN (
          SELECT rowid FROM transactions_fts WHERE transactions_fts MATCH ${expression}
        )`,
      );
    }
    if (cursor) {
      conditions.push(
        or(
          lt(schema.transactions.reportingDate, cursor.date),
          and(
            eq(schema.transactions.reportingDate, cursor.date),
            lt(schema.transactions.id, cursor.id),
          ),
        ) as SQL,
      );
    }

    const rows = options.db
      .select(selection)
      .from(schema.transactions)
      .leftJoin(schema.accounts, eq(schema.transactions.accountId, schema.accounts.id))
      .leftJoin(schema.categories, eq(schema.transactions.category, schema.categories.name))
      .leftJoin(schema.members, eq(schema.transactions.expenseOwnerMemberId, schema.members.id))
      .where(and(...conditions))
      .orderBy(desc(schema.transactions.reportingDate), desc(schema.transactions.id))
      .limit(query.limit + 1)
      .all();
    const hasMore = rows.length > query.limit;
    const pageRows = rows.slice(0, query.limit);
    const lastRow = pageRows.at(-1);
    return {
      financialDate: context.financialDate,
      transactions: pageRows.map(projector()),
      page: {
        hasMore,
        nextCursor:
          hasMore && lastRow
            ? cursorCodec.encode(
                {
                  date: financialDate(lastRow.reportingOn),
                  id: lastRow.transactionId,
                  snapshotCeilingId,
                },
                binding,
              )
            : null,
      },
    };
  }

  function detail(
    publicTransactionId: string,
    context: Readonly<MobileTransactionReadContext>,
  ): MobileTransactionDetail | null {
    const transactionId = localTransactionId(publicTransactionId);
    if (transactionId === null) return null;
    const row = options.db
      .select({
        ...selection,
      })
      .from(schema.transactions)
      .leftJoin(schema.accounts, eq(schema.transactions.accountId, schema.accounts.id))
      .leftJoin(schema.categories, eq(schema.transactions.category, schema.categories.name))
      .leftJoin(schema.members, eq(schema.transactions.expenseOwnerMemberId, schema.members.id))
      .where(
        and(
          eq(schema.transactions.id, transactionId),
          lte(schema.transactions.reportingDate, context.financialDate),
        ),
      )
      .get();
    if (!row) {
      transactionIdsByPublicId.delete(publicTransactionId);
      return null;
    }

    const item = projector()(row);
    return item as MobileTransactionDetail;
  }

  function reviewOptions() {
    const categories = options.db
      .select({ label: schema.categories.label })
      .from(schema.categories)
      .orderBy(schema.categories.label)
      .all()
      .map((row) => boundedMobileText(row.label, 'Category', 80));
    const owners = options.db
      .select({ name: schema.members.name })
      .from(schema.members)
      .where(eq(schema.members.isActive, true))
      .orderBy(schema.members.name)
      .all()
      .map((row) => boundedMobileText(row.name, 'Member', 80));
    return { categories, owners: [...owners, 'Shared', 'Unassigned'] };
  }

  function update(
    publicTransactionId: string,
    patch: MobileTransactionUpdate,
    context: Readonly<MobileTransactionReadContext>,
  ) {
    if (!patch.commandId || patch.expectedVersion === undefined)
      throw new FinancialCommandError('update_required', 426);
    return acceptFinancialCommand(
      options.db,
      context.clientId ?? 'mobile',
      patch.commandId,
      { kind: 'mobile-transaction', publicTransactionId, patch },
      () => {
        const transactionId = localTransactionId(publicTransactionId);
        if (transactionId === null) throw new FinancialCommandError('not_found', 404);
        const values: import('zod').z.infer<
          typeof import('../services/transaction-command.js').transactionCommandSchema
        >['patch'] = {};
        if (patch.category !== undefined) {
          const matches = options.db
            .select({ name: schema.categories.name, ignored: schema.categories.ignoredFromStats })
            .from(schema.categories)
            .where(
              or(
                eq(schema.categories.label, patch.category),
                eq(schema.categories.name, patch.category),
              ),
            )
            .all();
          if (matches.length !== 1) throw new FinancialCommandError('validation_error', 400);
          values.category = matches[0]!.name;
        }
        if (patch.owner !== undefined) {
          if (patch.owner === 'Shared' || patch.owner === 'Unassigned') {
            values.owner = {
              type: patch.owner === 'Shared' ? 'shared' : 'unassigned',
              memberId: null,
            };
          } else {
            const matches = options.db
              .select({ id: schema.members.id })
              .from(schema.members)
              .where(and(eq(schema.members.name, patch.owner), eq(schema.members.isActive, true)))
              .all();
            if (matches.length !== 1) throw new FinancialCommandError('validation_error', 400);
            values.owner = { type: 'member', memberId: matches[0]!.id };
          }
        }
        if (patch.included !== undefined) values.ignored = !patch.included;
        if (patch.effectiveDate !== undefined) values.effectiveDate = patch.effectiveDate;
        if (patch.note !== undefined) {
          const normalizedNote = patch.note || null;
          if (normalizedNote !== null && mobileTransactionNote(normalizedNote) === null) {
            throw new FinancialCommandError('validation_error', 400);
          }
          values.note = normalizedNote;
        }
        if (patch.reviewed) values.reviewed = true;
        // Restrict writes to resources the same authenticated read could expose.
        if (!detail(publicTransactionId, context))
          throw new FinancialCommandError('not_found', 404);
        const outcome = applyTransactionCommand(
          transactionId,
          transactionCommandSchema.parse({
            commandId: patch.commandId,
            expectedVersion: patch.expectedVersion,
            patch: values,
          }),
          options.db,
        );
        const row = outcome.transaction;
        const account = options.db
          .select()
          .from(schema.accounts)
          .where(eq(schema.accounts.id, row.accountId))
          .get();
        const category = row.category
          ? options.db
              .select()
              .from(schema.categories)
              .where(eq(schema.categories.name, row.category))
              .get()
          : null;
        const member = row.expenseOwnerMemberId
          ? options.db
              .select()
              .from(schema.members)
              .where(eq(schema.members.id, row.expenseOwnerMemberId))
              .get()
          : null;
        return projector()({
          transactionId: row.id,
          resourceVersion: row.resourceVersion,
          occurredOn: row.date,
          reportingOn: row.reportingDate,
          description: row.description,
          note: row.note,
          categorySuggestions: row.categorySuggestions,
          chargedAmount: row.chargedAmount,
          chargedCurrency: row.chargedCurrency,
          transactionStatus: row.status,
          categoryName: row.category,
          categoryId: category?.id ?? null,
          categoryLabel: category?.label ?? null,
          accountId: account?.id ?? null,
          accountName: account?.displayName ?? null,
          accountNumber: account?.accountNumber ?? null,
          needsReview: row.needsReview,
          ignored: row.ignored,
          effectiveOn: row.effectiveDate,
          ownerType: row.expenseOwnerType,
          ownerName: member?.name ?? null,
        }) as MobileTransactionDetail;
      },
    );
  }

  async function categorize(
    publicIds: string[],
    context: Readonly<MobileTransactionReadContext>,
    runCategorize: (ids: number[]) => Promise<{ categorized: number }>,
  ): Promise<{ categorized: number; transactions: MobileTransactionItem[] }> {
    const uniquePublicIds = [...new Set(publicIds)];
    const localIds: number[] = [];
    for (const id of uniquePublicIds) {
      const localId = localTransactionId(id);
      if (localId !== null) localIds.push(localId);
    }
    if (localIds.length === 0) return { categorized: 0, transactions: [] };
    // Restrict categorization to transactions visible as of the current financial date.
    const visibleIds = options.db
      .select({ id: schema.transactions.id })
      .from(schema.transactions)
      .where(
        and(
          inArray(schema.transactions.id, localIds),
          lte(schema.transactions.reportingDate, context.financialDate),
        ),
      )
      .all()
      .map((row) => row.id);
    if (visibleIds.length === 0) return { categorized: 0, transactions: [] };
    const { categorized } = await runCategorize(visibleIds);
    const updatedRows = options.db
      .select(selection)
      .from(schema.transactions)
      .leftJoin(schema.accounts, eq(schema.transactions.accountId, schema.accounts.id))
      .leftJoin(schema.categories, eq(schema.transactions.category, schema.categories.name))
      .leftJoin(schema.members, eq(schema.transactions.expenseOwnerMemberId, schema.members.id))
      .where(inArray(schema.transactions.id, visibleIds))
      .all();
    return { categorized, transactions: updatedRows.map(projector()) };
  }

  return Object.freeze({ list, detail, update, categorize, reviewOptions });
}
