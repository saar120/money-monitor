import { createHash, randomUUID } from 'node:crypto';
import { Type } from '@earendil-works/pi-ai';
import { StringEnum } from '@earendil-works/pi-ai';
import { sql, eq, desc } from 'drizzle-orm';
import { db } from '../db/connection.js';
import { accounts, members, transactions, scrapeSessions, scrapeLogs } from '../db/schema.js';
import { appendMemory, writeMemory } from './memory.js';
import {
  listTransactions,
  categorizeTransaction as categorizeTx,
} from '../services/transactions.js';
import {
  createCategory as createCategoryService,
  updateCategory as updateCategoryService,
  listCategories,
} from '../services/categories.js';
import {
  getSpendingSummary as getSpendingSummaryService,
  comparePeriods as comparePeriodsService,
  getSpendingTrends as getSpendingTrendsService,
  detectRecurringTransactions as detectRecurringService,
  getTopMerchants as getTopMerchantsService,
} from '../services/summary.js';
import { createAgentTool } from './tool-adapter.js';

// ── Individual tool builders ────────────────────────────────────────────────────

export function buildQueryTransactionsTool() {
  return createAgentTool({
    name: 'query_transactions',
    description:
      'Search and filter transactions from the database. Date filters use reportingDate (effectiveDate when set, otherwise the bank date). Each result includes all three dates for clarity, plus review status and confidence.',
    label: 'Searching transactions',
    parameters: Type.Object({
      account_id: Type.Optional(Type.Number({ description: 'Filter by account ID' })),
      start_date: Type.Optional(
        Type.String({ description: 'Reporting-period start date (ISO, e.g. "2026-01-01")' }),
      ),
      end_date: Type.Optional(
        Type.String({ description: 'Reporting-period end date (ISO, e.g. "2026-01-31")' }),
      ),
      category: Type.Optional(Type.String({ description: 'Filter by category' })),
      status: Type.Optional(
        StringEnum(['completed', 'pending'], { description: 'Transaction status' }),
      ),
      min_amount: Type.Optional(Type.Number({ description: 'Minimum charged amount' })),
      max_amount: Type.Optional(Type.Number({ description: 'Maximum charged amount' })),
      search: Type.Optional(
        Type.String({
          description: 'Full-text search across description and memo (supports multiple words)',
        }),
      ),
      needs_review: Type.Optional(
        Type.Boolean({
          description:
            'Filter by review status. true = transactions needing review (low confidence), false = already reviewed/confirmed transactions',
        }),
      ),
      owner_type: Type.Optional(
        StringEnum(['member', 'shared', 'unassigned'], {
          description: 'Filter by transaction owner type. Use member with owner_member_id.',
        }),
      ),
      owner_member_id: Type.Optional(
        Type.Number({ description: 'Member ID when owner_type is member' }),
      ),
      limit: Type.Optional(
        Type.Number({ description: 'Max results to return (default 50, max 200)' }),
      ),
    }),
    execute: async (args) => queryTransactions(args as Parameters<typeof queryTransactions>[0]),
  });
}

export function buildGetSpendingSummaryTool() {
  return createAgentTool({
    name: 'get_spending_summary',
    description:
      'Get aggregated spending totals by reporting date. Group by category, month, account, or expense-owner to understand spending patterns.',
    label: 'Analyzing spending',
    parameters: Type.Object({
      group_by: Type.Optional(
        StringEnum(['category', 'month', 'account', 'expense-owner'], {
          description: 'How to group the results (default: category)',
        }),
      ),
      account_id: Type.Optional(Type.Number({ description: 'Filter by account ID' })),
      start_date: Type.Optional(Type.String({ description: 'Start date (ISO string)' })),
      end_date: Type.Optional(Type.String({ description: 'End date (ISO string)' })),
      owner_type: Type.Optional(
        StringEnum(['member', 'shared', 'unassigned'], {
          description: 'Filter by transaction owner type. Use member with owner_member_id.',
        }),
      ),
      owner_member_id: Type.Optional(
        Type.Number({ description: 'Member ID when owner_type is member' }),
      ),
    }),
    execute: async (args) => getSpendingSummary(args as Parameters<typeof getSpendingSummary>[0]),
  });
}

export function buildCategorizeTransactionTool(
  categoryNames: string[],
  replyId: string = randomUUID(),
) {
  const categorySchema =
    categoryNames.length > 0
      ? StringEnum(categoryNames as unknown as string[], { description: 'The category to assign' })
      : Type.String({ description: 'The category to assign' });

  return createAgentTool({
    name: 'categorize_transaction',
    description:
      'Assign a category to a specific transaction by its ID. You must provide a confidence score (0-1).',
    label: 'Categorizing transaction',
    parameters: Type.Object({
      transaction_id: Type.Number({ description: 'The transaction ID' }),
      expected_version: Type.Number({
        minimum: 1,
        description: 'The resourceVersion returned by query_transactions. Never infer it.',
      }),
      category: categorySchema,
      confidence: Type.Number({
        minimum: 0,
        maximum: 1,
        description: 'Confidence level 0.0-1.0 for this categorization',
      }),
      review_reason: Type.Optional(
        Type.String({ description: 'Reason if confidence is low (<0.8)' }),
      ),
    }),
    execute: async (args, context) => {
      const digest = createHash('sha256')
        .update(replyId + ':' + context.toolCallId)
        .digest('hex');
      const commandId = `${digest.slice(0, 8)}-${digest.slice(8, 12)}-4${digest.slice(13, 16)}-8${digest.slice(17, 20)}-${digest.slice(20, 32)}`;
      return categorizeTransaction({
        command_id: commandId,
        expected_version: args.expected_version,
        transaction_id: args.transaction_id,
        category: String(args.category),
        confidence: args.confidence,
        review_reason: args.review_reason,
      });
    },
  });
}

export function buildGetAccountBalancesTool() {
  return createAgentTool({
    name: 'get_account_balances',
    description:
      'Get a list of all configured accounts with their latest scrape info and transaction counts.',
    label: 'Checking account balances',
    parameters: Type.Object({}),
    execute: async () => getAccountBalances(),
  });
}

export function buildComparePeriodsTool() {
  return createAgentTool({
    name: 'compare_periods',
    description:
      'Compare spending between two time periods. Returns a side-by-side breakdown by category showing totals, transaction counts, and percentage change. Use this when the user asks to compare months, weeks, or any two date ranges.',
    label: 'Comparing periods',
    parameters: Type.Object({
      period1_start: Type.String({
        description: 'Start date of first period (ISO string, e.g. "2026-01-01")',
      }),
      period1_end: Type.String({
        description: 'End date of first period (ISO string, e.g. "2026-01-31")',
      }),
      period2_start: Type.String({
        description: 'Start date of second period (ISO string, e.g. "2026-02-01")',
      }),
      period2_end: Type.String({
        description: 'End date of second period (ISO string, e.g. "2026-02-28")',
      }),
      account_id: Type.Optional(Type.Number({ description: 'Filter by account ID' })),
    }),
    execute: async (args) => comparePeriods(args),
  });
}

export function buildGetSpendingTrendsTool() {
  return createAgentTool({
    name: 'get_spending_trends',
    description:
      'Analyze spending trends over time. Returns monthly totals with trend direction (increasing/decreasing/stable), average, and month-over-month changes. Use this when the user asks about spending trends, whether costs are rising, or wants to see patterns over time.',
    label: 'Analyzing trends',
    parameters: Type.Object({
      months: Type.Optional(
        Type.Number({ description: 'Number of months to analyze (default 6, max 24)' }),
      ),
      category: Type.Optional(
        Type.String({ description: 'Filter to a specific category (omit for overall spending)' }),
      ),
      account_id: Type.Optional(Type.Number({ description: 'Filter by account ID' })),
    }),
    execute: async (args) => getSpendingTrends(args),
  });
}

export function buildDetectRecurringTransactionsTool() {
  return createAgentTool({
    name: 'detect_recurring_transactions',
    description:
      'Detect recurring transactions such as subscriptions, memberships, and regular bills. Analyzes transaction history to find charges that repeat at regular intervals. Returns merchant name, amount, frequency, estimated annual cost, and last charge date.',
    label: 'Detecting recurring charges',
    parameters: Type.Object({
      months_back: Type.Optional(
        Type.Number({ description: 'How many months of history to analyze (default 6, max 12)' }),
      ),
      min_occurrences: Type.Optional(
        Type.Number({
          description: 'Minimum times a charge must appear to be considered recurring (default 2)',
        }),
      ),
    }),
    execute: async (args) => detectRecurringTransactions(args),
  });
}

export function buildGetTopMerchantsTool() {
  return createAgentTool({
    name: 'get_top_merchants',
    description:
      'Get top merchants/payees ranked by total spending, transaction frequency, or average transaction amount. Use this when the user asks where they spend the most, their most frequent charges, or top spending destinations.',
    label: 'Finding top merchants',
    parameters: Type.Object({
      start_date: Type.Optional(Type.String({ description: 'Start date (ISO string)' })),
      end_date: Type.Optional(Type.String({ description: 'End date (ISO string)' })),
      sort_by: Type.Optional(
        StringEnum(['total', 'count', 'average'], {
          description: 'Sort by total spending (default), transaction count, or average amount',
        }),
      ),
      limit: Type.Optional(
        Type.Number({ description: 'Number of top merchants to return (default 15, max 50)' }),
      ),
      category: Type.Optional(Type.String({ description: 'Filter to a specific category' })),
      account_id: Type.Optional(Type.Number({ description: 'Filter by account ID' })),
    }),
    execute: async (args) => getTopMerchants(args as Parameters<typeof getTopMerchants>[0]),
  });
}

export function buildSaveMemoryTool() {
  return createAgentTool({
    name: 'save_memory',
    description:
      'Save an important fact, user preference, or pattern to your long-term memory. This persists across conversations. Use this when: (1) the user explicitly asks you to remember something, (2) you discover an important user preference or financial pattern worth remembering.',
    label: 'Saving to memory',
    parameters: Type.Object({
      entry: Type.String({
        minLength: 1,
        maxLength: 500,
        description: 'The fact or preference to remember. Be concise and specific.',
      }),
    }),
    execute: async (args) => {
      appendMemory(args.entry);
      return 'Saved to memory.';
    },
  });
}

export function buildUpdateMemoryTool() {
  return createAgentTool({
    name: 'update_memory',
    description:
      'Replace your entire long-term memory with updated content. Use this when you need to correct, consolidate, or remove outdated memory entries. Read your current memory first, then provide the full updated version.',
    label: 'Updating memory',
    parameters: Type.Object({
      content: Type.String({
        minLength: 1,
        description:
          'The full updated memory content. This replaces all existing memory, so include everything you want to keep.',
      }),
    }),
    execute: async (args) => {
      writeMemory(args.content);
      return 'Memory updated.';
    },
  });
}

export function buildAddCategoryTool() {
  return createAgentTool({
    name: 'add_category',
    description:
      'Create a new spending category. Requires a unique machine-friendly name (lowercase, dashes/underscores) and a human-readable label. Optionally set a color and categorization rules.',
    label: 'Adding category',
    parameters: Type.Object({
      name: Type.String({
        pattern: '^[a-z0-9][a-z0-9_-]*$',
        description:
          'Unique machine name (lowercase, dashes/underscores, e.g. "groceries" or "eating-out")',
      }),
      label: Type.String({ description: 'Human-readable display name (e.g. "Groceries & Food")' }),
      color: Type.Optional(Type.String({ description: 'Hex color code (e.g. "#4CAF50")' })),
      rules: Type.Optional(
        Type.String({
          description:
            'Categorization hints for the AI (e.g. "Supermarkets, markets, food delivery")',
        }),
      ),
    }),
    execute: async (args) => addCategory(args),
  });
}

export function buildGetCategoryRulesTool() {
  return createAgentTool({
    name: 'get_category_rules',
    description:
      'Get the current categorization rules for one or all categories. Use this BEFORE updating rules to understand what already exists and avoid overriding useful rules.',
    label: 'Reading category rules',
    parameters: Type.Object({
      category_name: Type.Optional(
        Type.String({
          description:
            'Machine name of a specific category (e.g. "groceries"). Omit to get rules for all categories.',
        }),
      ),
    }),
    execute: async (args) => getCategoryRules(args),
  });
}

export function buildUpdateCategoryRulesTool() {
  return createAgentTool({
    name: 'update_category_rules',
    description:
      'Update the categorization rules for an existing category. IMPORTANT: Always call get_category_rules first to see existing rules before updating — do not blindly overwrite. Rules are hints that guide AI categorization (e.g. "Supermarkets, markets, food delivery").',
    label: 'Updating category rules',
    parameters: Type.Object({
      category_name: Type.String({
        description: 'The machine name of the category to update (e.g. "groceries", "eating-out")',
      }),
      rules: Type.String({
        description:
          'New categorization rules/hints for the AI (e.g. "Supermarkets, grocery stores, food delivery apps like Wolt")',
      }),
    }),
    execute: async (args) => updateCategoryRules(args),
  });
}

export function buildGetLatestScrapeTransactionsTool() {
  return createAgentTool({
    name: 'get_latest_scrape_transactions',
    description:
      "Get all transactions that were newly found in the latest scrape session. Use this when the user asks what was scraped, what's new, or what transactions were found.",
    label: 'Looking up latest scrape results',
    parameters: Type.Object({}),
    execute: async () => getLatestScrapeTransactions(),
  });
}

// ── Thin wrappers that delegate to service layer ────────────────────────────────

export function queryTransactions(input: {
  account_id?: number;
  start_date?: string;
  end_date?: string;
  category?: string;
  status?: string;
  min_amount?: number;
  max_amount?: number;
  search?: string;
  needs_review?: boolean;
  owner_type?: 'member' | 'shared' | 'unassigned';
  owner_member_id?: number;
  limit?: number;
}): string {
  const limit = Math.min(input.limit ?? 50, 200);
  const result = listTransactions(
    {
      accountId: input.account_id,
      startDate: input.start_date,
      endDate: input.end_date,
      category: input.category,
      status: input.status,
      minAmount: input.min_amount,
      maxAmount: input.max_amount,
      search: input.search,
      needsReview: input.needs_review,
      ownerType: input.owner_type,
      ownerMemberId: input.owner_member_id,
    },
    { limit, sortBy: 'date', sortOrder: 'desc' },
  );
  return JSON.stringify({
    transactions: result.transactions,
    total: result.pagination.total,
    returned: result.transactions.length,
  });
}

export function addCategory(input: {
  name: string;
  label: string;
  color?: string;
  rules?: string;
}): string {
  const result = createCategoryService(input);
  if (!result.ok) return JSON.stringify({ error: result.error });
  return JSON.stringify({ success: true, category: result.category });
}

export function getCategoryRules(input: { category_name?: string }): string {
  const allCats = listCategories();
  if (input.category_name) {
    const cat = allCats.find((c) => c.name === input.category_name);
    if (!cat) return JSON.stringify({ error: `Category "${input.category_name}" not found` });
    return JSON.stringify({ category: cat.name, rules: cat.rules ?? null });
  }
  return JSON.stringify(allCats.map((c) => ({ category: c.name, rules: c.rules ?? null })));
}

export function updateCategoryRules(input: { category_name: string; rules: string }): string {
  const allCats = listCategories();
  const cat = allCats.find((c) => c.name === input.category_name);
  if (!cat) return JSON.stringify({ error: `Category "${input.category_name}" not found` });

  const previousRules = cat.rules ?? null;
  const result = updateCategoryService(cat.id, { rules: input.rules });
  if (!result.ok) return JSON.stringify({ error: result.error });
  return JSON.stringify({
    success: true,
    category: input.category_name,
    previousRules,
    newRules: input.rules,
  });
}

export function getSpendingSummary(input: {
  group_by?: 'category' | 'month' | 'account' | 'expense-owner';
  account_id?: number;
  start_date?: string;
  end_date?: string;
  owner_type?: 'member' | 'shared' | 'unassigned';
  owner_member_id?: number;
}): string {
  const result = getSpendingSummaryService(
    {
      accountId: input.account_id,
      startDate: input.start_date,
      endDate: input.end_date,
      ownerType: input.owner_type,
      ownerMemberId: input.owner_member_id,
    },
    input.group_by ?? 'category',
  );
  return JSON.stringify(result);
}

export function categorizeTransaction(input: {
  command_id: string;
  expected_version: number;
  transaction_id: number;
  category: string;
  confidence?: number;
  review_reason?: string;
}): string {
  const result = categorizeTx({
    transactionId: input.transaction_id,
    commandId: input.command_id,
    expectedVersion: input.expected_version,
    category: input.category,
    confidence: input.confidence,
    reviewReason: input.review_reason,
  });
  if (!result.ok) return JSON.stringify({ error: result.error });
  return JSON.stringify({
    success: true,
    transactionId: result.transactionId,
    category: result.category,
  });
}

export function comparePeriods(input: {
  period1_start: string;
  period1_end: string;
  period2_start: string;
  period2_end: string;
  account_id?: number;
}): string {
  const result = comparePeriodsService({
    period1Start: input.period1_start,
    period1End: input.period1_end,
    period2Start: input.period2_start,
    period2End: input.period2_end,
    accountId: input.account_id,
  });
  return JSON.stringify(result);
}

export function getSpendingTrends(input: {
  months?: number;
  category?: string;
  account_id?: number;
}): string {
  const result = getSpendingTrendsService({
    months: input.months,
    category: input.category,
    accountId: input.account_id,
  });
  return JSON.stringify(result);
}

export function detectRecurringTransactions(input: {
  months_back?: number;
  min_occurrences?: number;
}): string {
  const result = detectRecurringService({
    monthsBack: input.months_back,
    minOccurrences: input.min_occurrences,
  });
  return JSON.stringify(result);
}

export function getTopMerchants(input: {
  start_date?: string;
  end_date?: string;
  sort_by?: 'total' | 'count' | 'average';
  limit?: number;
  category?: string;
  account_id?: number;
}): string {
  const result = getTopMerchantsService({
    startDate: input.start_date,
    endDate: input.end_date,
    sortBy: input.sort_by,
    limit: input.limit,
    category: input.category,
    accountId: input.account_id,
  });
  return JSON.stringify(result);
}

// ── Direct DB query (only used by AI tools, not duplicated in services) ─────────

export function getAccountBalances(): string {
  const rows = db
    .select({
      id: accounts.id,
      companyId: accounts.companyId,
      displayName: accounts.displayName,
      memberId: accounts.memberId,
      memberName: members.name,
      accountNumber: accounts.accountNumber,
      isActive: accounts.isActive,
      lastScrapedAt: accounts.lastScrapedAt,
      transactionCount:
        sql<number>`(SELECT COUNT(*) FROM transactions WHERE account_id = ${accounts.id})`.as(
          'transaction_count',
        ),
      totalSpending:
        sql<number>`(SELECT COALESCE(SUM(charged_amount), 0) FROM transactions WHERE account_id = ${accounts.id})`.as(
          'total_spending',
        ),
    })
    .from(accounts)
    .leftJoin(members, eq(members.id, accounts.memberId))
    .all();

  return JSON.stringify({ accounts: rows });
}

export function getLatestScrapeTransactions(): string {
  // 1. Find latest finished session (completed or error — a session marked
  //    "error" may still have successful per-account results with new txns)
  const session = db
    .select()
    .from(scrapeSessions)
    .where(sql`${scrapeSessions.status} IN ('completed', 'error')`)
    .orderBy(desc(scrapeSessions.completedAt))
    .limit(1)
    .get();

  if (!session) {
    return JSON.stringify({ error: 'No scrape sessions found' });
  }

  // 2. Get per-account stats from scrape logs
  const logs = db
    .select({
      accountId: scrapeLogs.accountId,
      displayName: accounts.displayName,
      status: scrapeLogs.status,
      transactionsFound: scrapeLogs.transactionsFound,
      transactionsNew: scrapeLogs.transactionsNew,
      errorType: scrapeLogs.errorType,
      errorMessage: scrapeLogs.errorMessage,
    })
    .from(scrapeLogs)
    .leftJoin(accounts, eq(scrapeLogs.accountId, accounts.id))
    .where(eq(scrapeLogs.sessionId, session.id))
    .all();

  // 3. Get new transactions from this session (with account name)
  const MAX_TRANSACTIONS = 200;
  // Latest scrape is an operational view, so ordering stays on the bank date.
  const newTxns = db
    .select({
      id: transactions.id,
      date: transactions.date,
      effectiveDate: transactions.effectiveDate,
      reportingDate: transactions.reportingDate,
      chargedAmount: transactions.chargedAmount,
      description: transactions.description,
      category: transactions.category,
      memo: transactions.memo,
      note: transactions.note,
      needsReview: transactions.needsReview,
      confidence: transactions.confidence,
      reviewReason: transactions.reviewReason,
      expenseOwnerType: transactions.expenseOwnerType,
      expenseOwnerMemberId: transactions.expenseOwnerMemberId,
      ownerSource: transactions.ownerSource,
      ownerMemberName: members.name,
      accountName: accounts.displayName,
    })
    .from(transactions)
    .leftJoin(accounts, eq(transactions.accountId, accounts.id))
    .leftJoin(members, eq(members.id, transactions.expenseOwnerMemberId))
    .where(eq(transactions.scrapeSessionId, session.id))
    .orderBy(desc(transactions.date))
    .limit(MAX_TRANSACTIONS + 1)
    .all();

  const truncated = newTxns.length > MAX_TRANSACTIONS;
  const txnsToReturn = truncated ? newTxns.slice(0, MAX_TRANSACTIONS) : newTxns;

  // 4. Count total if truncated
  const totalNew = truncated
    ? db
        .select({ count: sql<number>`count(*)` })
        .from(transactions)
        .where(eq(transactions.scrapeSessionId, session.id))
        .get()!.count
    : newTxns.length;

  return JSON.stringify({
    session: {
      id: session.id,
      trigger: session.trigger,
      startedAt: session.startedAt,
      completedAt: session.completedAt,
    },
    accounts: logs.map((l) => ({
      accountId: l.accountId,
      displayName: l.displayName,
      status: l.status,
      transactionsFound: l.transactionsFound,
      transactionsNew: l.transactionsNew,
      ...(l.errorType ? { errorType: l.errorType, errorMessage: l.errorMessage } : {}),
    })),
    newTransactions: txnsToReturn,
    totalNew,
    ...(truncated ? { truncated: true } : {}),
  });
}
