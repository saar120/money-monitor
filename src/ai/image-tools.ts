import { Type } from '@earendil-works/pi-ai';
import { StringEnum } from '@earendil-works/pi-ai';
import { createAgentTool } from './tool-adapter.js';
import { renderHtmlToImage, screenshotDashboard } from '../services/html-to-image.js';
import {
  renderTransactions,
  renderSpendingSummary,
  renderSpendingTrends,
  renderPeriodComparison,
  renderTopMerchants,
  renderNetWorth,
} from '../services/table-renderer.js';
import { listTransactions } from '../services/transactions.js';
import {
  getSpendingSummary as getSpendingSummaryService,
  comparePeriods as comparePeriodsService,
  getSpendingTrends as getSpendingTrendsService,
  getTopMerchants as getTopMerchantsService,
} from '../services/summary.js';
import { getNetWorth } from '../services/net-worth.js';

// Buffers are ephemeral; delivery metadata survives restart in the outbox.
import { db } from '../db/connection.js';
import {
  getTelegramDelivery,
  addTelegramImage,
  expireTelegramImages,
  TelegramImageExpired,
} from '../telegram/delivery.js';
export type ImageOwner = { replyId: string; recipientId: number; sessionId: string };
const images = new Map<
  string,
  {
    owner: ImageOwner;
    database: typeof db;
    expires: number;
    items: Map<string, { buffer: Buffer; caption: string }>;
  }
>();
const ownerKey = (owner: ImageOwner) => `${owner.replyId}:${owner.recipientId}:${owner.sessionId}`;
const TTL = 10 * 60_000;
let expiry: ReturnType<typeof setTimeout> | undefined;
function scheduleExpiry() {
  clearTimeout(expiry);
  if (!images.size) return;
  expiry = setTimeout(
    () => {
      for (const value of images.values())
        if (value.expires <= Date.now()) discardReplyImages(value.owner);
      scheduleExpiry();
    },
    Math.max(1, Math.min(...[...images.values()].map((value) => value.expires)) - Date.now()),
  );
  expiry.unref();
}
export function discardReplyImages(owner: ImageOwner) {
  const key = ownerKey(owner);
  const value = images.get(key);
  if (!value) return;
  images.delete(key);
  if (value.database === db)
    expireTelegramImages(owner.replyId, owner.recipientId, [...value.items.keys()]);
  scheduleExpiry();
}
export function clearReplyImages() {
  for (const value of [...images.values()]) discardReplyImages(value.owner);
}
export function queueReplyImage(owner: ImageOwner, id: string, buffer: Buffer, caption: string) {
  if (buffer.length > 10 * 1024 * 1024) throw new Error('Generated image exceeds 10 MB');
  const delivery = getTelegramDelivery(owner.replyId, owner.recipientId);
  if (!delivery || delivery.sessionId !== owner.sessionId || delivery.textReady)
    throw new Error('Reply image owner is closed');
  if (
    delivery.chunks.filter((chunk) => chunk.kind === 'image').length >= 10 &&
    !delivery.chunks.some((chunk) => chunk.id === id)
  )
    throw new Error('Reply image limit reached');
  const key = ownerKey(owner);
  let value = images.get(key);
  if (value?.items.has(id)) return;
  if (value && value.items.size >= 10) throw new Error('Reply image limit reached');
  const bytes = () =>
    [...images.values()].reduce(
      (sum, entry) =>
        sum + [...entry.items.values()].reduce((n, image) => n + image.buffer.length, 0),
      0,
    );
  while ((images.size >= 20 && !value) || bytes() + buffer.length > 64 * 1024 * 1024) {
    const oldest = images.values().next().value;
    if (!oldest) break;
    discardReplyImages(oldest.owner);
    value = images.get(key);
  }
  addTelegramImage(owner.replyId, owner.recipientId, id, caption);
  if (!value) {
    value = { owner, database: db, expires: Date.now() + TTL, items: new Map() };
    images.set(key, value);
  }
  value.items.set(id, { buffer, caption });
  scheduleExpiry();
}
export function getReplyImage(owner: ImageOwner, id: string) {
  const value = images.get(ownerKey(owner));
  if (!value || value.database !== db || value.expires <= Date.now() || !value.items.has(id)) {
    if (value && (value.database !== db || value.expires <= Date.now())) discardReplyImages(owner);
    throw new TelegramImageExpired('Reply image expired. Request a new image.');
  }
  return value.items.get(id)!;
}

// ── Dashboard chart screenshots ──────────────────────────────────────────────────

export const CHART_VIEWS: Record<string, { route: string; selector: string; caption: string }> = {
  spending_chart: {
    route: '/explore',
    selector: '#chart-spending-by-category',
    caption: 'Spending by Category',
  },
  monthly_trend_chart: {
    route: '/explore/monthly-comparison',
    selector: '#chart-monthly-trend',
    caption: 'Monthly Trend',
  },
  cashflow_chart: {
    route: '/cash-flow',
    selector: '#chart-cashflow',
    caption: 'Cashflow',
  },
  networth_allocation_chart: {
    route: '/net-worth',
    selector: '#chart-networth-allocation',
    caption: 'Net Worth Allocation',
  },
  networth_trend_chart: {
    route: '/net-worth',
    selector: '#chart-networth-trend',
    caption: 'Net Worth Trend',
  },
};

type ChartViewType = keyof typeof CHART_VIEWS;

// Multi-chart views: each key maps to multiple individual chart views to send separately
const MULTI_CHART_VIEWS: Record<string, ChartViewType[]> = {
  overview_charts: ['spending_chart', 'monthly_trend_chart'],
  networth_charts: ['networth_allocation_chart', 'networth_trend_chart'],
};

// ── Table view renderers ─────────────────────────────────────────────────────────

type TableViewType =
  | 'transactions'
  | 'spending_summary'
  | 'spending_trends'
  | 'period_comparison'
  | 'top_merchants'
  | 'net_worth';

function dateRangeSubtitle(startDate?: string, endDate?: string): string {
  const parts: string[] = [];
  if (startDate) parts.push(`from ${startDate}`);
  if (endDate) parts.push(`to ${endDate}`);
  return parts.length > 0 ? parts.join(' ') : 'All time';
}

async function generateTableView(args: {
  view: TableViewType;
  start_date?: string;
  end_date?: string;
  category?: string;
  account_id?: number;
  period2_start?: string;
  period2_end?: string;
  limit?: number;
}): Promise<{ html: string; caption: string }> {
  const subtitle = dateRangeSubtitle(args.start_date, args.end_date);
  const limit = Math.min(args.limit ?? 15, 50);

  switch (args.view) {
    case 'transactions': {
      const result = listTransactions(
        {
          startDate: args.start_date,
          endDate: args.end_date,
          category: args.category,
          accountId: args.account_id,
        },
        { limit, sortBy: 'date', sortOrder: 'desc' },
      );
      const html = renderTransactions(result.transactions, { subtitle });
      const caption = `Transactions (${result.pagination.total} total)`;
      return { html, caption };
    }

    case 'spending_summary': {
      const result = getSpendingSummaryService(
        { startDate: args.start_date, endDate: args.end_date, accountId: args.account_id },
        'category',
      );
      const rows = result.summary as {
        category: string;
        totalAmount: number;
        transactionCount: number;
      }[];
      const total = rows.reduce((s, r) => s + r.totalAmount, 0);
      const html = renderSpendingSummary(rows, { subtitle });
      const caption = `Spending summary: ${rows.length} categories, total ₪${Math.abs(Math.round(total)).toLocaleString()}`;
      return { html, caption };
    }

    case 'spending_trends': {
      const result = getSpendingTrendsService({
        months: args.limit ?? 6,
        category: args.category,
        accountId: args.account_id,
      });
      const html = renderSpendingTrends(result, {
        subtitle: `${result.months.length} months, trend: ${result.trend}`,
      });
      const caption = `Spending trends: ${result.trend} (avg ₪${Math.abs(Math.round(result.average)).toLocaleString()}/mo)`;
      return { html, caption };
    }

    case 'period_comparison': {
      if (!args.start_date || !args.end_date || !args.period2_start || !args.period2_end) {
        throw new Error(
          'period_comparison requires start_date, end_date, period2_start, and period2_end',
        );
      }
      const result = comparePeriodsService({
        period1Start: args.start_date,
        period1End: args.end_date,
        period2Start: args.period2_start,
        period2End: args.period2_end,
        accountId: args.account_id,
      });
      const html = renderPeriodComparison(result);
      const changePct =
        result.summary.change_percent !== null
          ? ` (${result.summary.change_percent > 0 ? '+' : ''}${result.summary.change_percent}%)`
          : '';
      const caption = `Period comparison: ₪${Math.abs(Math.round(result.summary.change_amount)).toLocaleString()} change${changePct}`;
      return { html, caption };
    }

    case 'top_merchants': {
      const result = getTopMerchantsService({
        startDate: args.start_date,
        endDate: args.end_date,
        limit,
        category: args.category,
        accountId: args.account_id,
      });
      const html = renderTopMerchants(result.top_merchants, { subtitle });
      const caption = `Top ${result.top_merchants.length} merchants (of ${result.total_merchants_found})`;
      return { html, caption };
    }

    case 'net_worth': {
      const result = await getNetWorth();
      const html = renderNetWorth(result);
      const caption = `Net worth: ₪${Math.round(result.total).toLocaleString()} (liquid: ₪${Math.round(result.liquidTotal).toLocaleString()})`;
      return { html, caption };
    }

    default:
      throw new Error(`Unknown view: ${args.view}`);
  }
}

// ── Tool builder ─────────────────────────────────────────────────────────────────

const ALL_VIEWS = [
  // Chart views (screenshot from dashboard) — individual
  'spending_chart',
  'monthly_trend_chart',
  'cashflow_chart',
  'networth_allocation_chart',
  'networth_trend_chart',
  // Multi-chart views (sends each chart as a separate image)
  'overview_charts',
  'networth_charts',
  // Table views (server-rendered HTML)
  'transactions',
  'spending_summary',
  'spending_trends',
  'period_comparison',
  'top_merchants',
  'net_worth',
] as const;

export function buildGenerateTableImageTool(owner: ImageOwner) {
  return createAgentTool({
    name: 'generate_table_image',
    description:
      'Generate a styled PNG image of financial data and send it via Telegram. ' +
      'Use this when the user asks to "show me", "send a chart/table/image", or wants a visual summary. ' +
      'Chart views (spending_chart, monthly_trend_chart, overview_charts, cashflow_chart, networth_*) ' +
      'use the month of end_date (default this month) for spending and cash flow. Net worth shows current allocation and recent history. Table views (transactions, spending_summary, etc.) ' +
      'render styled data tables. The image is automatically delivered to the chat.',
    label: 'Generating table image',
    parameters: Type.Object({
      view: StringEnum([...ALL_VIEWS] as unknown as string[], {
        description:
          'Which view to render. Chart views: spending_chart (category tiles), monthly_trend_chart (bar), ' +
          'overview_charts (both), cashflow_chart (sankey), networth_allocation_chart, networth_trend_chart, ' +
          'networth_charts (both). Table views: transactions, spending_summary, spending_trends, ' +
          'period_comparison, top_merchants, net_worth.',
      }),
      start_date: Type.Optional(
        Type.String({ description: 'Table start date (ISO string, e.g. "2026-01-01")' }),
      ),
      end_date: Type.Optional(
        Type.String({ description: 'End date (ISO string, e.g. "2026-01-31")' }),
      ),
      category: Type.Optional(Type.String({ description: 'Filter by category name' })),
      account_id: Type.Optional(Type.Number({ description: 'Filter by account ID' })),
      period2_start: Type.Optional(
        Type.String({ description: 'Second period start date (for period_comparison only)' }),
      ),
      period2_end: Type.Optional(
        Type.String({ description: 'Second period end date (for period_comparison only)' }),
      ),
      limit: Type.Optional(
        Type.Number({
          description:
            'Max rows to show (default 15, max 50). For spending_trends, this is the number of months.',
        }),
      ),
    }),
    execute: async (args, { toolCallId }) => {
      const view = args.view as string;

      const dateOpts = { startDate: args.start_date, endDate: args.end_date };

      // Multi-chart views — send each chart as a separate image
      if (view in MULTI_CHART_VIEWS) {
        const chartKeys = MULTI_CHART_VIEWS[view];
        const captions: string[] = [];
        for (const key of chartKeys) {
          const chartDef = CHART_VIEWS[key];
          const buffer = await screenshotDashboard(chartDef.route, chartDef.selector, dateOpts);
          queueReplyImage(owner, `image:${toolCallId}:${key}`, buffer, chartDef.caption);
          captions.push(chartDef.caption);
        }
        return `${captions.length} images generated: ${captions.join(', ')}`;
      }

      // Single chart views — screenshot the live dashboard
      if (view in CHART_VIEWS) {
        const chartDef = CHART_VIEWS[view as ChartViewType];
        const buffer = await screenshotDashboard(chartDef.route, chartDef.selector, dateOpts);
        queueReplyImage(owner, `image:${toolCallId}:${view}`, buffer, chartDef.caption);
        return `Image generated and queued for delivery: ${chartDef.caption}`;
      }

      // Table views — server-rendered HTML
      const { html, caption } = await generateTableView(
        args as Parameters<typeof generateTableView>[0],
      );
      const buffer = await renderHtmlToImage(html);
      queueReplyImage(owner, `image:${toolCallId}:${view}`, buffer, caption);
      return `Image generated and queued for delivery: ${caption}`;
    },
  });
}
