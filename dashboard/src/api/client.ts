import { createSseParser } from '../../../src/shared/sse-parser';
import { openScrapeStream } from './scrape-stream';
const BASE_URL = '/api';

const API_TOKEN_KEY = 'money_monitor_api_token';

// In Electron, the auth token is provided via the preload bridge.
// In standalone mode, fall back to localStorage.
const electronToken = (window as any).electronAPI?.getAuthToken?.() as string | undefined;

export function getApiToken(): string | null {
  if (electronToken) return electronToken;
  return localStorage.getItem(API_TOKEN_KEY);
}

export function setApiToken(token: string): void {
  localStorage.setItem(API_TOKEN_KEY, token);
}

export function clearApiToken(): void {
  localStorage.removeItem(API_TOKEN_KEY);
}

export class ApiError extends Error {
  readonly code: string;
  readonly status: number;
  readonly current?: Transaction;
  constructor(code: string, status: number, current?: Transaction) {
    super(code);
    this.code = code;
    this.status = status;
    this.current = current;
  }
}

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const headers: Record<string, string> = {
    ...(options?.body ? { 'Content-Type': 'application/json' } : {}),
    ...(options?.headers as Record<string, string>),
  };

  const token = getApiToken();
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  const res = await fetch(`${BASE_URL}${path}`, {
    ...options,
    headers,
  });
  if (!res.ok) {
    const error = await res.json().catch(() => ({ error: res.statusText }));
    throw new ApiError(error.code ?? error.error ?? res.statusText, res.status, error.current);
  }
  if (res.status === 204) return undefined as T;
  return res.json() as Promise<T>;
}

// ─── Accounts ───

export type OwnerType = 'member' | 'shared' | 'unassigned';

export interface Member {
  id: number;
  name: string;
  isActive: boolean;
  createdAt: string;
}

export interface Account {
  id: number;
  memberId: number | null;
  companyId: string;
  displayName: string;
  accountNumber: string | null;
  accountType: 'bank' | 'credit_card';
  balance: number | null;
  manualLogin: boolean;
  showBrowser: boolean;
  manualScrapeOnly: boolean;
  stalenessDays: number | null;
  isActive: boolean;
  lastScrapedAt: string | null;
  createdAt: string;
}

export function getAccounts() {
  return request<{ accounts: Account[] }>('/accounts');
}

export function createAccount(data: {
  companyId: string;
  displayName: string;
  memberId?: number;
  credentials: Record<string, string>;
}) {
  return request<{ account: Account }>('/accounts', { method: 'POST', body: JSON.stringify(data) });
}

export function updateAccount(
  id: number,
  data: {
    displayName?: string;
    memberId?: number;
    isActive?: boolean;
    manualLogin?: boolean;
    showBrowser?: boolean;
    manualScrapeOnly?: boolean;
    stalenessDays?: number | null;
    credentials?: Record<string, string>;
  },
) {
  return request<{ account: Account }>(`/accounts/${id}`, {
    method: 'PUT',
    body: JSON.stringify(data),
  });
}

export function deleteAccount(id: number, deleteTransactions = false) {
  return request<{ deleted: boolean }>(`/accounts/${id}?deleteTransactions=${deleteTransactions}`, {
    method: 'DELETE',
  });
}

// ─── One Zero statement import ───

export interface OneZeroImportInvalidRow {
  row: number;
  reason: string;
}

export interface OneZeroImportPreview {
  rowCount: number;
  dateRange: { from: string; to: string } | null;
  newCount: number;
  duplicateCount: number;
  matchedExistingCount: number;
  ambiguousCount: number;
  invalidRows: OneZeroImportInvalidRow[];
  rows: Array<{
    row: number;
    date: string;
    description: string;
    amount: number;
    status: 'new' | 'duplicate' | 'matched' | 'ambiguous';
  }>;
}

export interface OneZeroImportCommitResult {
  imported: number;
  linked: number;
  duplicates: number;
}

function oneZeroImportRequest<T>(
  accountId: number,
  file: File,
  commit = false,
  commandId?: string,
) {
  const query = new URLSearchParams({ fileName: file.name });
  if (commit) query.set('commit', 'true');
  return request<T>(`/accounts/${accountId}/onezero/import?${query}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/octet-stream',
      ...(commandId ? { 'X-Money-Monitor-Command-Id': commandId } : {}),
    },
    body: file,
  });
}

export function previewOneZeroImport(accountId: number, file: File) {
  return oneZeroImportRequest<OneZeroImportPreview>(accountId, file);
}

export function commitOneZeroImport(accountId: number, file: File, commandId: string) {
  return oneZeroImportRequest<OneZeroImportCommitResult>(accountId, file, true, commandId);
}

// ─── Transactions ───

export interface Transaction {
  id: number;
  resourceVersion?: number;
  categorySuggestions?: string[] | null;
  categorySource?: 'legacy' | 'manual' | 'local' | 'provider';
  inclusionSource?: 'category' | 'manual' | 'legacy';
  accountId: number;
  identifier: number | null;
  date: string;
  effectiveDate: string | null;
  reportingDate: string;
  processedDate: string;
  originalAmount: number;
  originalCurrency: string;
  chargedAmount: number;
  chargedCurrency: string;
  description: string;
  memo: string | null;
  note: string | null;
  type: string;
  status: string;
  installmentNumber: number | null;
  installmentTotal: number | null;
  category: string | null;
  expenseOwnerType: OwnerType;
  expenseOwnerMemberId: number | null;
  ownerSource: import('@shared/types').OwnerSource;
  ownerConfidence: number | null;
  ownerReviewReason: string | null;
  ignored: boolean;
  needsReview: boolean;
  reviewReason: string | null;
  confidence: number | null;
  hash: string;
  createdAt: string;
}

export interface Pagination {
  total: number;
  offset: number;
  limit: number;
  hasMore: boolean;
}

export interface LedgerTotal {
  currency: string;
  income: number;
  expense: number;
}

export interface TransactionFilters {
  accountId?: number;
  accountType?: 'bank' | 'credit_card';
  startDate?: string;
  endDate?: string;
  category?: string;
  status?: string;
  needsReview?: boolean;
  ignored?: boolean;
  minAmount?: number;
  maxAmount?: number;
  search?: string;
  ownerType?: OwnerType | 'all';
  ownerMemberId?: number;
  offset?: number;
  limit?: number;
  sortBy?: string;
  sortOrder?: 'asc' | 'desc';
}

export function getTransactions(filters: TransactionFilters = {}) {
  const params = new URLSearchParams();
  Object.entries(filters).forEach(([key, value]) => {
    if (value !== undefined && value !== '') params.set(key, String(value));
  });
  return request<{
    transactions: Transaction[];
    pagination: Pagination;
    totals: LedgerTotal[];
    contextToken?: string;
  }>(`/transactions?${params}`);
}

export function getTransaction(id: number) {
  return request<{ transaction: Transaction }>(`/transactions/${id}`);
}

export function getActivitySince(since: string) {
  return request<{ transactions: number; spent: number }>(
    `/transactions/since?${new URLSearchParams({ since })}`,
  );
}

export type TransactionPatch = {
  category?: string | null;
  ignored?: boolean;
  effectiveDate?: string | null;
  note?: string | null;
  reviewed?: true;
  owner?: { type: OwnerType; memberId?: number | null };
};
export type TransactionCommand = {
  commandId: string;
  expectedVersion: number;
  patch: TransactionPatch;
};
export function saveTransactionCommand(id: number, command: TransactionCommand) {
  return request<{ commandId: string; transaction: Transaction }>(`/transactions/${id}/commands`, {
    method: 'POST',
    body: JSON.stringify(command),
  });
}

export function getNeedsReviewCount() {
  return request<{ count: number }>('/transactions/needs-review/count');
}

// ─── Summary ───

export interface RecurringPayment {
  resourceVersion?: number;
  accountId: number;
  merchantKey: string;
  name: string;
  accountName: string;
  currencyCode: string;
  usualAmount: number;
  monthlyCost: number;
  annualCost: number;
  frequency: 'monthly' | 'everyTwoMonths';
  occurrences: number;
  lastChargeDate: string;
  nextExpectedDate: string;
  confidence: 'likely' | 'possible';
  kind: 'subscription' | 'serviceBill';
  source: 'automatic' | 'manual' | 'suggestion' | 'excluded';
  charges: import('@shared/subscription-calendar').RecurringCharge[];
}

export interface RecurringPayments {
  payments: RecurringPayment[];
  suggestions: RecurringPayment[];
  excluded: RecurringPayment[];
  totals: Array<{ currencyCode: string; monthlyCost: number; annualCost: number }>;
  asOfDate: string;
  classificationPending: boolean;
  classificationStatus?: 'pending' | 'complete' | 'unavailable';
}

export interface RecurringPaymentDetail {
  payment: RecurringPayment;
  previousAmount: number | null;
  changedOnDate: string | null;
  transactions: Array<{
    id: number;
    date: string;
    description: string;
    amount: number;
    inPattern: boolean;
  }>;
}

export function getRecurringPayments() {
  return request<RecurringPayments>('/recurring-payments');
}

export function getRecurringPaymentDetail(payment: RecurringPayment) {
  const query = new URLSearchParams({
    accountId: String(payment.accountId),
    currencyCode: payment.currencyCode,
    merchantKey: payment.merchantKey,
  });
  return request<RecurringPaymentDetail>(`/recurring-payments/detail?${query}`);
}

export function saveRecurringPaymentDecision(
  payment: RecurringPayment,
  decision: 'include' | 'exclude' | 'auto',
  commandId: string,
) {
  if (payment.resourceVersion === undefined) throw new ApiError('update_required', 426);
  return request<{
    receipt: { commandId: string; resourceVersion: number };
    result: RecurringPayments | null;
  }>('/recurring-payments/decision', {
    method: 'PUT',
    body: JSON.stringify({
      commandId,
      expectedVersion: payment.resourceVersion,
      accountId: payment.accountId,
      currencyCode: payment.currencyCode,
      merchantKey: payment.merchantKey,
      decision,
    }),
  });
}

export interface SummaryItem {
  category?: string;
  day?: string;
  month?: string;
  accountId?: number;
  displayName?: string;
  ownerType?: OwnerType;
  ownerMemberId?: number | null;
  memberName?: string | null;
  totalAmount: number;
  transactionCount: number;
}

export interface CashflowItem {
  month: string;
  income: number;
  expense: number;
}

export interface SummaryFilters {
  groupBy?:
    | 'category'
    | 'spending-category'
    | 'spending-category-month'
    | 'day'
    | 'month'
    | 'account'
    | 'expense-owner'
    | 'cashflow'
    | 'cashflow-detail';
  accountId?: number;
  accountType?: 'bank' | 'credit_card';
  category?: string;
  startDate?: string;
  endDate?: string;
  expensesOnly?: boolean;
  ownerType?: OwnerType | 'all';
  ownerMemberId?: number;
}

export function getSummary(params: SummaryFilters = {}) {
  const query = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined) query.set(key, String(value));
  });
  return request<{ groupBy: string; summary: SummaryItem[] }>(`/transactions/summary?${query}`);
}

export function getCashflowSummary(params: Omit<SummaryFilters, 'groupBy'> = {}) {
  const query = new URLSearchParams({ groupBy: 'cashflow' });
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined) query.set(key, String(value));
  });
  return request<{ groupBy: 'cashflow'; summary: CashflowItem[] }>(
    `/transactions/summary?${query}`,
  );
}

export interface CategoryAmount {
  category: string;
  amount: number;
}

export interface CashflowDetailData {
  income: CategoryAmount[];
  expenses: CategoryAmount[];
  totalIncome: number;
  totalExpenses: number;
  surplus: number;
}

export function getCashflowDetail(params: Omit<SummaryFilters, 'groupBy'> = {}) {
  const query = new URLSearchParams({ groupBy: 'cashflow-detail' });
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined) query.set(key, String(value));
  });
  return request<{ groupBy: 'cashflow-detail'; summary: CashflowDetailData }>(
    `/transactions/summary?${query}`,
  );
}

// ─── Scraping ───

export function triggerScrape(accountId: number) {
  return request<{ sessionId: number }>(`/scrape/${accountId}`, { method: 'POST' });
}

export function triggerScrapeAll() {
  return request<{ sessionId: number }>('/scrape/all', { method: 'POST' });
}

export function createScrapeEventSource() {
  return openScrapeStream(`${BASE_URL}/scrape/events`, getApiToken() ?? '');
}

export function submitOtp(accountId: number, code: string, challengeId: string) {
  return request<{ success: boolean }>('/scrape/otp', {
    method: 'POST',
    body: JSON.stringify({ accountId, code, challengeId }),
  });
}

export function confirmManualLogin(accountId: number, challengeId: string) {
  return request<{ success: boolean }>(`/scrape/manual-confirm/${accountId}`, {
    method: 'POST',
    body: JSON.stringify({ challengeId }),
  });
}

// ─── Scrape Sessions ───

export interface ScrapeLogEntry {
  id: number;
  accountId: number;
  sessionId: number | null;
  status: string;
  errorType: string | null;
  errorMessage: string | null;
  transactionsFound: number;
  transactionsNew: number | null;
  durationMs: number | null;
  startedAt: string;
  completedAt: string | null;
  accountName: string;
  companyId: string;
}

export type ScrapeStage = 'scraping' | 'categorizing' | 'alerts' | 'cancelling';

export interface LiveAccountProgress {
  accountId: number;
  status: 'queued' | 'scraping' | 'done' | 'error';
  transactionsFound?: number;
  transactionsNew?: number;
  durationMs?: number;
  error?: string;
}

export interface ScrapeSession {
  id: number;
  trigger: string;
  status: string;
  accountIds: string; // JSON array
  startedAt: string;
  completedAt: string | null;
  logs: ScrapeLogEntry[];
  revision?: number;
  stage?: ScrapeStage;
  accountStates?: Record<number, LiveAccountProgress>;
}

export function getScrapeSessions(params: { limit?: number; offset?: number } = {}) {
  const query = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined) query.set(key, String(value));
  });
  return request<{
    sessions: ScrapeSession[];
    activeSessions: ScrapeSession[];
    challenges?: {
      otp: { accountId: number; challengeId: string; sessionId?: number }[];
      manual: { accountId: number; challengeId: string; sessionId?: number }[];
    };
  }>(`/scrape/sessions?${query}`);
}

export function cancelScrapeSession(sessionId: number) {
  return request<{ success: boolean }>(`/scrape/cancel/${sessionId}`, { method: 'POST' });
}

// ─── Categories ───

export interface Category {
  id: number;
  name: string;
  label: string;
  color: string | null;
  rules: string | null;
  defaultOwnerType: OwnerType;
  defaultOwnerMemberId: number | null;
  ignoredFromStats: boolean;
  createdAt: string;
}

export type ReviewDecisionCommand = {
  commandId: string;
  expectedVersion: number;
  expected: import('@shared/transaction-review').TransactionReviewState;
  category: string;
  ownerType: OwnerType;
  ownerMemberId: number | null;
  included?: boolean;
  effectiveDate?: string | null;
};
export type ReviewUndoCommand = import('@shared/transaction-review').ReviewUndo & {
  commandId: string;
  expectedVersion: number;
};
export function reviewTransaction(id: number, command: ReviewDecisionCommand) {
  return request<{
    transaction: Transaction;
    undo: import('@shared/transaction-review').ReviewUndo;
  }>(`/transactions/${id}/review`, { method: 'PATCH', body: JSON.stringify(command) });
}
export function undoTransactionReview(id: number, command: ReviewUndoCommand) {
  return request<{ transaction: Transaction }>(`/transactions/${id}/review/undo`, {
    method: 'PATCH',
    body: JSON.stringify(command),
  });
}

export function getCategories() {
  return request<{ categories: Category[] }>('/categories');
}

export function createCategory(data: {
  name: string;
  label: string;
  color?: string;
  rules?: string;
  defaultOwnerType?: OwnerType;
  defaultOwnerMemberId?: number | null;
}) {
  return request<{ category: Category }>('/categories', {
    method: 'POST',
    body: JSON.stringify(data),
  });
}

export function updateCategory(
  id: number,
  data: {
    label?: string;
    color?: string;
    rules?: string | null;
    defaultOwnerType?: OwnerType;
    defaultOwnerMemberId?: number | null;
    ignoredFromStats?: boolean;
  },
) {
  return request<{ category: Category }>(`/categories/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(data),
  });
}

export function deleteCategory(id: number) {
  return request<{ deleted: boolean }>(`/categories/${id}`, { method: 'DELETE' });
}

// ─── Members & Ownership ───

export function getMembers() {
  return request<{ members: Member[] }>('/members');
}

export function createMember(data: { name: string }) {
  return request<{ member: Member }>('/members', {
    method: 'POST',
    body: JSON.stringify(data),
  });
}

export function updateMember(id: number, data: { name?: string; isActive?: boolean }) {
  return request<{ member: Member }>(`/members/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(data),
  });
}

export function deleteMember(id: number) {
  return request<{ member: Member }>(`/members/${id}`, { method: 'DELETE' });
}

export interface OwnershipRule {
  id: number;
  name: string;
  priority: number;
  enabled: boolean;
  accountId: number | null;
  accountMemberId: number | null;
  categoryName: string | null;
  descriptionContains: string | null;
  minAmount: number | null;
  maxAmount: number | null;
  targetOwnerType: OwnerType;
  targetOwnerMemberId: number | null;
  createdAt: string;
}

export type OwnershipRuleInput = Omit<OwnershipRule, 'id' | 'createdAt'>;

export function getOwnershipRules() {
  return request<{ rules: OwnershipRule[] }>('/ownership/rules');
}

export function createOwnershipRule(data: OwnershipRuleInput) {
  return request<{ rule: OwnershipRule }>('/ownership/rules', {
    method: 'POST',
    body: JSON.stringify(data),
  });
}

export function updateOwnershipRule(id: number, data: Partial<OwnershipRuleInput>) {
  return request<{ rule: OwnershipRule }>(`/ownership/rules/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(data),
  });
}

export function deleteOwnershipRule(id: number) {
  return request<{ deleted: boolean }>(`/ownership/rules/${id}`, { method: 'DELETE' });
}

export function applyOwnershipRules(
  params: {
    startDate?: string;
    endDate?: string;
    force?: boolean;
  } = {},
) {
  const query = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined) query.set(key, String(value));
  });
  const qs = query.toString();
  return request<{ updated: number }>(`/ownership/apply${qs ? `?${qs}` : ''}`, {
    method: 'POST',
  });
}

// ─── Chat Sessions ───

export interface SessionMeta {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
}

export interface SessionMessage {
  id?: string;
  type: 'message';
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
  chart?: AdvisorChart;
}

export interface SessionData {
  meta: SessionMeta;
  messages: SessionMessage[];
  replies?: AdvisorReply[];
}

export function getChatSessions() {
  return request<{ sessions: SessionMeta[] }>('/ai/sessions');
}

export function createChatSession(id?: string) {
  return request<{ session: SessionMeta }>('/ai/sessions', {
    method: 'POST',
    body: JSON.stringify({ id }),
  });
}

export function getChatSession(id: string) {
  return request<{ session: SessionData }>(`/ai/sessions/${id}`);
}

export function deleteChatSession(id: string) {
  return request<{ deleted: boolean }>(`/ai/sessions/${id}`, { method: 'DELETE' });
}

// ─── AI ───

export interface ChatMessage {
  id?: string;
  provisional?: boolean;
  role: 'user' | 'assistant';
  content: string;
  chart?: AdvisorChart;
}

export interface AdvisorChart {
  kind: 'bar' | 'line';
  title: string;
  currencyCode: 'ILS';
  points: { label: string; value: number }[];
}

export interface AdvisorReply {
  id: string;
  sessionId: string;
  state: 'generating' | 'completed' | 'failed' | 'interrupted' | 'cancelled';
  text?: string;
  chart?: AdvisorChart;
}
export function getChatReply(sessionId: string, replyId: string) {
  return request<{ reply: AdvisorReply }>(`/ai/sessions/${sessionId}/replies/${replyId}`);
}
export type ChatStreamEvent =
  | { type: 'accepted'; replyId: string }
  | { type: 'text_delta' | 'status' | 'result' | 'error'; text: string }
  | { type: 'chart'; chart: AdvisorChart };
export async function* aiChatStream(
  sessionId: string,
  message: string,
  submissionId: string,
  signal?: AbortSignal,
): AsyncGenerator<ChatStreamEvent> {
  const token = getApiToken();
  const response = await fetch(`${BASE_URL}/ai/chat`, {
    method: 'POST',
    signal,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify({ sessionId, message, submissionId }),
  });
  if (!response.ok || !response.body) {
    const error = await response.json().catch(() => ({ error: response.statusText }));
    throw new ApiError(error.code ?? error.error ?? response.statusText, response.status);
  }
  const events: ChatStreamEvent[] = [];
  let terminal = false;
  const parser = createSseParser(({ event, data }) => {
    const value = JSON.parse(data) as { text?: string; chart?: AdvisorChart; replyId?: string };
    if (event === 'accepted' && value.replyId)
      events.push({ type: 'accepted', replyId: value.replyId });
    else if (event === 'chart' && value.chart) events.push({ type: 'chart', chart: value.chart });
    else if (
      ['text_delta', 'status', 'result', 'error'].includes(event) &&
      typeof value.text === 'string'
    ) {
      if (event === 'result' || event === 'error') terminal = true;
      events.push({
        type: event as 'text_delta' | 'status' | 'result' | 'error',
        text: value.text,
      });
    }
  });
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) {
        parser.finish();
        while (events.length) yield events.shift()!;
        if (!terminal) throw new Error('Reply outcome unknown');
        return;
      }
      parser.push(value);
      while (events.length) yield events.shift()!;
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
}

// ─── Assets ───

export interface Holding {
  resourceVersion?: number;
  id: number;
  name: string;
  type: string;
  currency: string;
  quantity: number;
  costBasis: number;
  lastPrice: number | null;
  lastPriceDate: string | null;
  currentValue: number;
  currentValueIls: number;
  gainLoss: number | null;
  gainLossPercent: number | null;
  stale: boolean;
  notes: string | null;
}

export interface Asset {
  id: number;
  name: string;
  type: string;
  currency: string;
  institution: string | null;
  liquidity: string;
  linkedAccountId: number | null;
  linkedAccountName: string | null;
  isActive: boolean;
  notes: string | null;
  holdings: Holding[];
  totalValueIls: number;
  totalInvestedIls: number | null;
  totalReturnIls: number | null;
  totalRentEarned: number | null;
}

export interface AssetSnapshot {
  date: string;
  totalValue: number | null;
  totalValueIls: number;
}

export function getAssets(includeInactive = false) {
  const params = includeInactive ? '?includeInactive=true' : '';
  return request<Asset[]>(`/assets${params}`);
}

export function getAsset(id: number) {
  return request<Asset>(`/assets/${id}`);
}

export function createAsset(data: {
  name: string;
  type: string;
  currency?: string;
  institution?: string;
  liquidity?: string;
  linkedAccountId?: number;
  notes?: string;
  initialValue?: number;
  initialCostBasis?: number;
}) {
  return request<Asset>('/assets', { method: 'POST', body: JSON.stringify(data) });
}

export function updateAsset(
  id: number,
  data: {
    name?: string;
    type?: string;
    currency?: string;
    institution?: string | null;
    liquidity?: string;
    linkedAccountId?: number | null;
    notes?: string | null;
  },
) {
  return request<Asset>(`/assets/${id}`, { method: 'PUT', body: JSON.stringify(data) });
}

export function deleteAsset(id: number) {
  return request<void>(`/assets/${id}`, { method: 'DELETE' });
}

export function updateAssetValue(
  assetId: number,
  data: { currentValue: number; contribution?: number; date?: string; notes?: string },
): Promise<Asset> {
  return request<Asset>(`/assets/${assetId}/value`, { method: 'PUT', body: JSON.stringify(data) });
}

export function recordRentIncome(
  assetId: number,
  data: { amount: number; date?: string; notes?: string },
): Promise<{ success: boolean }> {
  return request<{ success: boolean }>(`/assets/${assetId}/rent`, {
    method: 'POST',
    body: JSON.stringify(data),
  });
}

export function getExchangeRates() {
  return request<{ rates: Record<string, number>; source: string; fetchedAt: string }>(
    '/exchange-rates',
  );
}

export function createHolding(
  assetId: number,
  data: {
    name: string;
    type: string;
    currency: string;
    quantity: number;
    costBasis?: number;
    lastPrice?: number;
    notes?: string;
  },
) {
  return request<Holding>(`/assets/${assetId}/holdings`, {
    method: 'POST',
    body: JSON.stringify(data),
  });
}

export type HoldingPricesCommand = {
  commandId: string;
  updates: Array<{
    id: number;
    expectedVersion: number;
    quantity: number;
    lastPrice: number | null;
  }>;
};
export function saveHoldingPrices(assetId: number, command: HoldingPricesCommand) {
  return request<{ commandId: string; asset: Asset }>(`/assets/${assetId}/holding-commands`, {
    method: 'POST',
    body: JSON.stringify(command),
  });
}
export function updateHolding(
  id: number,
  data: { quantity?: number; costBasis?: number; lastPrice?: number | null; notes?: string | null },
) {
  return request<Holding>(`/holdings/${id}`, { method: 'PUT', body: JSON.stringify(data) });
}

export function deleteHolding(id: number) {
  return request<void>(`/holdings/${id}`, { method: 'DELETE' });
}

export function getAssetSnapshots(id: number, startDate?: string, endDate?: string) {
  const params = new URLSearchParams();
  if (startDate) params.set('startDate', startDate);
  if (endDate) params.set('endDate', endDate);
  const qs = params.toString();
  return request<{ snapshots: AssetSnapshot[] }>(`/assets/${id}/snapshots${qs ? `?${qs}` : ''}`);
}

// ─── Movements ───

export interface Movement {
  id: number;
  assetId: number;
  holdingId: number | null;
  holdingName: string | null;
  date: string;
  type: string;
  quantity: number;
  currency: string;
  pricePerUnit: number | null;
  sourceAmount: number | null;
  sourceCurrency: string | null;
  notes: string | null;
  createdAt: string;
}

export interface MovementFilters {
  holdingId?: number;
  type?: string;
  startDate?: string;
  endDate?: string;
  offset?: number;
  limit?: number;
}

export function getMovements(assetId: number, filters: MovementFilters = {}) {
  const params = new URLSearchParams();
  Object.entries(filters).forEach(([key, value]) => {
    if (value !== undefined) params.set(key, String(value));
  });
  const qs = params.toString();
  return request<{ movements: Movement[]; total: number }>(
    `/assets/${assetId}/movements${qs ? `?${qs}` : ''}`,
  );
}

export function createMovement(
  assetId: number,
  data: {
    holdingId?: number;
    date: string;
    type: string;
    quantity: number;
    currency: string;
    pricePerUnit?: number;
    sourceAmount?: number;
    sourceCurrency?: string;
    notes?: string;
  },
) {
  return request<Movement>(`/assets/${assetId}/movements`, {
    method: 'POST',
    body: JSON.stringify(data),
  });
}

export function deleteMovement(id: number) {
  return request<void>(`/movements/${id}`, { method: 'DELETE' });
}

// ─── Liabilities ───

export interface Liability {
  id: number;
  name: string;
  type: string;
  currency: string;
  originalAmount: number;
  currentBalance: number;
  interestRate: number | null;
  startDate: string | null;
  notes: string | null;
  isActive: boolean;
  currentBalanceIls: number;
}

export function getLiabilities(includeInactive = false) {
  const params = includeInactive ? '?includeInactive=true' : '';
  return request<Liability[]>(`/liabilities${params}`);
}

export function createLiability(data: {
  name: string;
  type: string;
  currency?: string;
  originalAmount: number;
  currentBalance: number;
  interestRate?: number;
  startDate?: string;
  notes?: string;
}) {
  return request<Liability>('/liabilities', { method: 'POST', body: JSON.stringify(data) });
}

export function updateLiability(
  id: number,
  data: {
    name?: string;
    type?: string;
    currency?: string;
    originalAmount?: number;
    currentBalance?: number;
    interestRate?: number | null;
    startDate?: string | null;
    notes?: string | null;
  },
) {
  return request<Liability>(`/liabilities/${id}`, { method: 'PUT', body: JSON.stringify(data) });
}

export function deleteLiability(id: number) {
  return request<void>(`/liabilities/${id}`, { method: 'DELETE' });
}

// ─── Net Worth ───

export interface NetWorthBank {
  id: number;
  name: string;
  balance: number;
  balanceIls: number;
}

export interface NetWorthAssetHolding {
  name: string;
  currency: string;
  valueIls: number;
}

export interface NetWorthAsset {
  id: number;
  name: string;
  type: string;
  currency: string;
  liquidity: string;
  totalValueIls: number;
  holdings: NetWorthAssetHolding[];
}

export interface NetWorthLiability {
  id: number;
  name: string;
  currentBalanceIls: number;
}

export interface NetWorth {
  total: number;
  liquidTotal: number;
  banks: NetWorthBank[];
  banksTotal: number;
  assets: NetWorthAsset[];
  assetsTotal: number;
  liabilities: NetWorthLiability[];
  liabilitiesTotal: number;
  exchangeRates: Record<string, number>;
  ratesStale?: boolean;
  calculatedAt: string;
}

export interface NetWorthHistoryPoint {
  date: string;
  total: number;
  liquidTotal: number;
  banks: number;
  assets: number;
  liabilities: number;
}

export interface NetWorthHistory {
  series: NetWorthHistoryPoint[];
}

export function getNetWorth() {
  return request<NetWorth>('/net-worth');
}

export function getNetWorthHistory(params?: {
  startDate?: string;
  endDate?: string;
  granularity?: 'daily' | 'weekly' | 'monthly';
}) {
  const query = new URLSearchParams();
  if (params) {
    Object.entries(params).forEach(([key, value]) => {
      if (value !== undefined) query.set(key, String(value));
    });
  }
  const qs = query.toString();
  return request<NetWorthHistory>(`/net-worth/history${qs ? `?${qs}` : ''}`);
}

// ─── AI ───

export function aiCategorize(batchSize = 50) {
  return request<{ categorized: number }>('/ai/categorize', {
    method: 'POST',
    body: JSON.stringify({ batchSize }),
  });
}

export function aiRecategorize(startDate?: string, endDate?: string) {
  return request<{ categorized: number }>('/ai/recategorize', {
    method: 'POST',
    body: JSON.stringify({ startDate, endDate }),
  });
}

export function aiCategorizeTransactions(ids: number[], contextToken?: string) {
  return request<{ categorized: number; transactions: Transaction[]; contextToken?: string }>(
    '/ai/recategorize',
    {
      method: 'POST',
      body: JSON.stringify(contextToken ? { ids, contextToken } : { ids }),
    },
  );
}

// ─── Settings ───

export interface SettingsResponse {
  needsSetup: boolean;
  isElectron: boolean;
  settings: Record<string, string | number | boolean>;
  dataDir: string;
  oauth: { anthropic: boolean; 'openai-codex': boolean };
  demoMode: boolean;
}

export function getSettings() {
  return request<SettingsResponse>('/settings');
}

export interface AIProviderModel {
  id: string;
  name: string;
  reasoning: boolean;
}

export interface AIProvider {
  id: string;
  name: string;
  models: AIProviderModel[];
  authTypes: string[];
  apiKeyField: string;
  hasKey: boolean;
}

export function getAIProviders() {
  return request<{ providers: AIProvider[] }>('/ai/providers');
}

export function updateSettings(settings: Record<string, string | number | boolean>) {
  return request<{ success: boolean }>('/settings', {
    method: 'POST',
    body: JSON.stringify(settings),
  });
}

// ─── OAuth ───

export interface OAuthClient {
  start(): Promise<{ url: string }>;
  complete(code: string): Promise<{ success: boolean }>;
  cancel(): Promise<{ success: boolean }>;
  logout(): Promise<{ success: boolean }>;
  status(): Promise<{ connected: boolean }>;
}

function createOAuthClient(provider: string): OAuthClient {
  return {
    start: () => request<{ url: string }>(`/settings/oauth/${provider}/start`, { method: 'POST' }),
    complete: (code: string) =>
      request<{ success: boolean }>(`/settings/oauth/${provider}/complete`, {
        method: 'POST',
        body: JSON.stringify({ code }),
      }),
    cancel: () =>
      request<{ success: boolean }>(`/settings/oauth/${provider}/cancel`, { method: 'POST' }),
    logout: () =>
      request<{ success: boolean }>(`/settings/oauth/${provider}/logout`, { method: 'POST' }),
    status: () => request<{ connected: boolean }>(`/settings/oauth/${provider}/status`),
  };
}

export const anthropicOAuth = createOAuthClient('anthropic');
export const openaiCodexOAuth = createOAuthClient('openai-codex');

export function getOAuthStatus() {
  return request<{ anthropic: boolean; 'openai-codex': boolean }>('/settings/oauth/status');
}

// ─── Demo Mode ───

export function toggleDemoMode(enabled: boolean) {
  return request<{ success: boolean; demoMode: boolean }>('/demo/toggle', {
    method: 'POST',
    body: JSON.stringify({ enabled }),
  });
}

// ─── Budgets ───

export interface Budget {
  id: number;
  name: string;
  amount: number;
  period: 'monthly' | 'yearly';
  categoryNames: string[];
  alertThreshold: number;
  alertEnabled: boolean;
  color: string | null;
  isActive: boolean;
  createdAt: string;
}

export interface BudgetMonthlyBreakdown {
  month: string;
  spent: number;
  budgeted: number;
  percentage: number;
}

export interface BudgetMonthlyView {
  monthlyBudget: number;
  currentMonth: number;
  expectedSpentByNow: number;
  isOnTrack: boolean;
  breakdown: BudgetMonthlyBreakdown[];
}

export interface BudgetProgress {
  budget: Budget;
  spent: number;
  remaining: number;
  percentage: number;
  isOverBudget: boolean;
  isAlertTriggered: boolean;
  period: { startDate: string; endDate: string };
  monthlyView?: BudgetMonthlyView;
}

export function getBudgets() {
  return request<{ budgets: Budget[] }>('/budgets');
}

export function getBudgetProgress(monthlyView = false, referenceDate?: string) {
  const params = new URLSearchParams();
  if (monthlyView) params.set('monthlyView', 'true');
  if (referenceDate) params.set('referenceDate', referenceDate);
  return request<{ progress: BudgetProgress[] }>(`/budgets/progress?${params}`);
}

export function getSingleBudgetProgress(id: number, monthlyView = false, referenceDate?: string) {
  const params = new URLSearchParams();
  if (monthlyView) params.set('monthlyView', 'true');
  if (referenceDate) params.set('referenceDate', referenceDate);
  return request<BudgetProgress>(`/budgets/${id}/progress?${params}`);
}

export function createBudget(data: {
  name: string;
  amount: number;
  period?: 'monthly' | 'yearly';
  categoryNames: string[];
  alertThreshold?: number;
  alertEnabled?: boolean;
  color?: string;
}) {
  return request<{ budget: Budget }>('/budgets', { method: 'POST', body: JSON.stringify(data) });
}

export function updateBudget(
  id: number,
  data: {
    name?: string;
    amount?: number;
    period?: 'monthly' | 'yearly';
    categoryNames?: string[];
    alertThreshold?: number;
    alertEnabled?: boolean;
    color?: string | null;
    isActive?: boolean;
  },
) {
  return request<{ budget: Budget }>(`/budgets/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(data),
  });
}

export function deleteBudget(id: number) {
  return request<{ deleted: boolean }>(`/budgets/${id}`, { method: 'DELETE' });
}

// ─── Alert Settings ───

export interface AlertSettings {
  enabled: boolean;
  largeChargeThreshold: number;
  unusualSpendingPercent: number;
  monthlySummary: {
    enabled: boolean;
    dayOfMonth: number;
  };
  reportScrapeErrors: boolean;
}

export function getAlertSettings() {
  return request<AlertSettings>('/alerts/settings');
}

export function updateAlertSettings(settings: Partial<AlertSettings>) {
  return request<AlertSettings>('/alerts/settings', {
    method: 'PATCH',
    body: JSON.stringify(settings),
  });
}

export function resetAlertSettings() {
  return request<AlertSettings>('/alerts/settings/reset', { method: 'POST' });
}

export function sendTestAlert() {
  return request<{ success: boolean; message: string }>('/alerts/test', { method: 'POST' });
}
