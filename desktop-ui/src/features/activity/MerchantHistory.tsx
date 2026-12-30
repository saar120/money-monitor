import type { TransactionsResponse } from '@shared/api/transactions';
import { queryOptions, useSuspenseQuery } from '@tanstack/react-query';
import { Component, Suspense, type CSSProperties, type ReactNode } from 'react';
import { http } from '@/api/http';
import type { Transaction } from '@/api/transactions';
import { useFormat } from '@/i18n/format';
import { useText } from '@/i18n/text';
import { cn } from '@/lib/cn';
import { merchantName } from '@/lib/merchant';
import { Name } from '@/ui/Name';
import { Skeleton } from '@/ui/Skeleton';
import {
  activityMerchantKey,
  merchantSearch,
  merchantHistoryRange,
  summarizeMerchantHistory,
} from './model';
import { activityTexts } from './texts';

function merchantHistoryQuery(searchTerm: string, startDate: string, endDate: string) {
  return queryOptions({
    queryKey: ['transactions', 'merchant-history', searchTerm, startDate, endDate] as const,
    queryFn: ({ signal }) =>
      http.get<TransactionsResponse>('/transactions', {
        query: {
          search: searchTerm,
          startDate,
          endDate,
          limit: 500,
          offset: 0,
          sortBy: 'date',
          sortOrder: 'desc',
        },
        signal,
      }),
    select: ({ transactions }) => transactions,
  });
}

interface MerchantHistoryProps {
  transaction: Transaction;
  accent: string;
}

/**
 * Six-month bar chart for the open transaction's merchant.
 * Wrapped in a silent boundary: shows nothing if the query fails.
 */
export function MerchantHistory({ transaction, accent }: MerchantHistoryProps) {
  const name = merchantName(transaction.description);
  const key = activityMerchantKey(transaction.description);
  const hasSearchableTerm = /[\p{L}\p{N}]/u.test(name);
  if (!hasSearchableTerm) return null;

  return (
    <SilentBoundary resetKey={`${key}:${transaction.reportingDate.slice(0, 7)}`}>
      <Suspense fallback={<MerchantHistorySkeleton />}>
        <MerchantHistoryBars transaction={transaction} name={name} accent={accent} />
      </Suspense>
    </SilentBoundary>
  );
}

function MerchantHistoryBars({
  transaction,
  name,
  accent,
}: {
  transaction: Transaction;
  name: string;
  accent: string;
}) {
  const text = useText(activityTexts);
  const format = useFormat();
  const { startDate, endDate } = merchantHistoryRange(transaction.reportingDate);
  const { data: rows } = useSuspenseQuery(
    merchantHistoryQuery(merchantSearch(transaction.description), startDate, endDate),
  );
  const summary = summarizeMerchantHistory(rows, transaction);

  if (summary.totalCount === 0) return null;

  const currentBarStyle = {
    '--k': accent,
    backgroundColor: 'oklch(from var(--k) clamp(0.58, l, 0.78) c h)',
  } as CSSProperties;

  return (
    <section
      aria-label={`${name}, ${text.merchantSixMonths}`}
      data-merchant-history=""
      className="border-t border-line pt-3"
    >
      <div className="mb-2 flex items-baseline justify-between gap-3">
        <h3 className="min-w-0 text-body font-semibold text-ink">
          <Name>{name}</Name>
        </h3>
        <span className="shrink-0 text-micro text-faint">{text.merchantSixMonths}</span>
      </div>
      {/* Charts run left-to-right in both languages per 1-foundation.md. */}
      <div dir="ltr" className="grid grid-cols-6 items-end gap-2">
        {summary.months.map((point) => {
          const ratio = summary.maxAmount > 0 ? point.amount / summary.maxAmount : 0;
          const barHeight = point.amount > 0 ? Math.max(10, Math.round(ratio * 46)) : 4;
          const label = format.monthShort(point.month);
          const amountText = format.amount(point.amount, summary.currency);
          return (
            <div
              key={point.month}
              title={`${format.month(point.month)}: ${amountText}`}
              className="flex flex-col items-center gap-1"
            >
              <div className="flex h-[46px] w-full items-end">
                <div
                  data-current-month={point.current || undefined}
                  style={
                    point.current && point.amount > 0
                      ? { ...currentBarStyle, height: `${barHeight}px` }
                      : { height: `${barHeight}px` }
                  }
                  className={cn(
                    'w-full rounded-[7px]',
                    point.current && point.amount > 0
                      ? ''
                      : point.amount > 0
                        ? 'bg-fill'
                        : 'bg-fill/60',
                  )}
                />
              </div>
              <span
                className={cn(
                  'text-micro',
                  point.current ? 'font-semibold text-ink' : 'text-faint',
                )}
              >
                {label}
              </span>
            </div>
          );
        })}
      </div>
    </section>
  );
}

function MerchantHistorySkeleton() {
  return (
    <div aria-hidden className="border-t border-line pt-4">
      <Skeleton rounded="small" className="mb-3 h-3.5 w-24" />
      <div className="grid grid-cols-6 items-end gap-2">
        {[24, 16, 44, 22, 34, 28].map((h, i) => (
          <div key={i} className="flex flex-col items-center gap-1.5">
            <div className="flex h-[56px] w-full items-end">
              <div className="w-full" style={{ height: `${h}px` }}>
                <Skeleton rounded="small" className="h-full w-full" />
              </div>
            </div>
            <Skeleton rounded="small" className="h-2.5 w-6" />
          </div>
        ))}
      </div>
    </div>
  );
}

class SilentBoundary extends Component<
  { resetKey: string; children: ReactNode },
  { failed: boolean }
> {
  override state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  override componentDidUpdate(previous: { resetKey: string }) {
    if (this.state.failed && previous.resetKey !== this.props.resetKey) {
      this.setState({ failed: false });
    }
  }

  override render() {
    return this.state.failed ? null : this.props.children;
  }
}
