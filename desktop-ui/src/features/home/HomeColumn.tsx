import { Link, linkOptions } from '@tanstack/react-router';
import { AlertTriangle, Check, RotateCw } from 'lucide-react';
import { useState } from 'react';
import type { Category } from '@/api/categories';
import {
  editTransaction,
  useTransactionEdits,
  withEdit,
  type Transaction,
} from '@/api/transactions';
import { categoryColor } from '@/domain/colors';
import { LateLabel } from '@/domain/LateLabel';
import { MerchantMark } from '@/domain/MerchantMark';
import { formatAmountParts, useFormat } from '@/i18n/format';
import { useLanguage } from '@/i18n/language';
import { useText } from '@/i18n/text';
import { uncategorized } from '@/lib/category';
import { cn } from '@/lib/cn';
import { merchantName } from '@/lib/merchant';
import type { OwnerKey } from '@/lib/owner';
import { monthPeriods } from '@/lib/month';
import { Amount } from '@/ui/Amount';
import { Button } from '@/ui/Button';
import { Name } from '@/ui/Name';
import { buildDayFeed, fitFeed, type AttentionItem, type HomeModelState } from './model';
import { homeTexts } from './texts';

export interface HomeColumnProps {
  rewinding: boolean;
  state: HomeModelState;
  today: string;
  scope: OwnerKey | null;
  selectedDay: number;
  cardHeight: number;
  categories: readonly Category[];
  attentionItems: readonly AttentionItem[];
  accountsFailed: boolean;
  reviewFailed: boolean;
  activityFailed: boolean;
  onRetryAccounts: () => void;
  onRetryReview: () => void;
  reviewCount: number;
  reviewItems: readonly Transaction[];
  newSinceVisit: number | null;
  transactions: readonly Transaction[];
}

export function HomeColumn({
  rewinding,
  state,
  today,
  scope,
  selectedDay,
  cardHeight,
  categories,
  attentionItems,
  accountsFailed,
  reviewFailed,
  activityFailed,
  onRetryAccounts,
  onRetryReview,
  reviewCount,
  reviewItems,
  newSinceVisit,
  transactions,
}: HomeColumnProps) {
  const text = useText(homeTexts);
  const format = useFormat();
  const language = useLanguage();
  const edits = useTransactionEdits();
  const [showAllAttention, setShowAllAttention] = useState(false);

  const categoryByName = new Map(categories.map((cat) => [cat.name, cat]));
  const range = monthPeriods(state.month, today).current;

  // Apply live optimistic edits so confirming a review slides the next one in immediately.
  const pendingReviewRows = reviewItems
    .map((tx) => withEdit(tx, edits))
    .filter((tx) => tx.needsReview);
  const confirmedOptimistically = reviewItems.length - pendingReviewRows.length;
  const visibleReviewCount = Math.max(0, reviewCount - confirmedOptimistically);
  const visibleReviewRows = pendingReviewRows.slice(0, 2);

  // Build attention rows (budgets, stale accounts, plus failed checks).
  interface FailedCheck {
    id: string;
    label: string;
    onRetry: () => void;
  }
  const failedChecks: FailedCheck[] = [];
  if (accountsFailed) {
    failedChecks.push({
      id: 'failed-accounts',
      label: text.couldNotCheckAccounts,
      onRetry: onRetryAccounts,
    });
  }
  if (reviewFailed) {
    failedChecks.push({
      id: 'failed-review',
      label: text.couldNotCheckReview,
      onRetry: onRetryReview,
    });
  }

  const pair = state.finance?.pair;
  const totalAttention = attentionItems.length + failedChecks.length;
  const visibleAttentionLimit = showAllAttention ? totalAttention : 3;
  const visibleFailed = failedChecks.slice(0, visibleAttentionLimit);
  const remainingSlots = Math.max(0, visibleAttentionLimit - visibleFailed.length);
  const visibleAttention = attentionItems.slice(0, remainingSlots);
  const overflowAttention = Math.max(0, totalAttention - visibleAttentionLimit);

  // The latest days, or the picked one.
  const feedGroups = buildDayFeed(
    state.month,
    transactions,
    rewinding ? [] : state.upcomingCharges,
    selectedDay,
    rewinding ? 0 : state.liveDay,
  );
  const showFeed = !activityFailed && feedGroups.length > 0;
  const upcomingPreview = state.upcomingCharges.slice(0, showFeed ? 3 : 6);
  const showReview = visibleReviewCount > 0 || Boolean(newSinceVisit);
  // The feed takes what the other parts leave beside the card. Its height stays when another day
  // is picked, so "Coming up" stays where it is.
  const otherRows =
    Math.min(totalAttention, 4) +
    (showReview ? 1 + visibleReviewRows.length : 0) +
    (upcomingPreview.length > 0 ? 1 + upcomingPreview.length : 0);
  const feedRows = Math.max(3, Math.floor((cardHeight - 40) / 44) - otherRows - 1);

  function formatDayHeading(dateIso: string): string {
    if (dateIso === today) return text.today;
    const yesterdayDate = new Date(`${today}T00:00:00Z`);
    yesterdayDate.setUTCDate(yesterdayDate.getUTCDate() - 1);
    if (dateIso === yesterdayDate.toISOString().slice(0, 10)) return text.yesterday;
    return format.weekdayDay(dateIso);
  }

  function formatShortDate(dateIso: string): string {
    if (dateIso === today) return text.today;
    return language === 'he' ? format.date(dateIso) : format.weekdayDay(dateIso, { short: true });
  }

  function formatAttentionText(item: AttentionItem): string {
    switch (item.kind) {
      case 'budget-over': {
        const formatted = formatAmountParts(item.amount ?? 0, 'ILS', {
          sign: 'never',
          decimals: 0,
        }).text;
        return text.budgetOver(item.name, formatted);
      }
      case 'budget-alert':
        return text.budgetAlert(item.name, item.percent ?? 80);
      case 'stale-account':
        return text.accountStale(item.name, item.days ?? 1);
      case 'never-synced':
        return text.accountNeverSynced(item.name);
    }
  }

  function confirmReview(tx: Transaction) {
    editTransaction(tx, { reviewed: true });
  }

  const trimmedFeedGroups = fitFeed(feedGroups, feedRows);
  const cutDay = trimmedFeedGroups.find((group) => group.hidden > 0);
  const moreComing = state.upcomingCharges.length - upcomingPreview.length;

  return (
    <div className="min-w-0 flex flex-col">
      {/* 1. Attention (only when there is something) */}
      {(pair || totalAttention > 0) && (
        <section data-home-live="" inert={rewinding} aria-label={text.attention} className="mb-3">
          {pair && (
            <div
              className="flex items-center gap-2 text-warning text-small"
              data-home-attention="savings"
            >
              <AlertTriangle size={15} />
              <span className="grow">{text.pair}</span>
              {pair.ids.map((transactionId, index) => (
                <Link
                  className="focus-ring underline"
                  key={transactionId}
                  to="/transactions"
                  search={{
                    category: 'savings',
                    startDate: pair.from,
                    endDate: pair.to,
                    inclusion: 'included',
                    transactionId,
                  }}
                >
                  {index + 1}
                </Link>
              ))}
            </div>
          )}
          {visibleFailed.map((failure) => (
            <div
              key={failure.id}
              data-home-failed-check=""
              role="alert"
              className="-mx-3 flex h-11 items-center gap-2.5 rounded-control px-3"
            >
              <AlertTriangle size={15} className="shrink-0 text-critical" aria-hidden />
              <span className="min-w-0 grow truncate text-body font-medium text-critical">
                {failure.label}
              </span>
              <Button variant="secondary" size="md" onClick={failure.onRetry}>
                <RotateCw size={12} aria-hidden />
                {text.retry}
              </Button>
            </div>
          ))}

          {visibleAttention.map((item) => (
            <Link
              key={item.id}
              data-home-attention={item.kind}
              data-name={item.name}
              {...(item.target === 'budgets'
                ? linkOptions({ to: '/budgets', search: { month: state.month } })
                : linkOptions({ to: '/accounts' }))}
              className="row-hover focus-ring -mx-3 flex h-11 items-center gap-2.5 rounded-control px-3"
            >
              <AlertTriangle
                size={15}
                className={cn(
                  'shrink-0',
                  item.tone === 'critical' ? 'text-critical' : 'text-warning',
                )}
                aria-hidden
              />
              <Name className="grow text-body font-medium text-ink">
                {formatAttentionText(item)}
              </Name>
            </Link>
          ))}

          {overflowAttention > 0 && (
            <button
              type="button"
              onClick={() => setShowAllAttention(true)}
              className="focus-ring mt-0.5 rounded-small text-small font-medium text-muted hover:text-ink"
            >
              {text.moreCount(overflowAttention)}
            </button>
          )}
          {showAllAttention && totalAttention > 3 && (
            <button
              type="button"
              onClick={() => setShowAllAttention(false)}
              className="focus-ring mt-0.5 rounded-small text-small font-medium text-muted hover:text-ink"
            >
              {text.showLess}
            </button>
          )}
        </section>
      )}

      {/* 2. "N to review" + "N new" */}
      {showReview && (
        <section
          data-home-live=""
          inert={rewinding}
          aria-label={text.toReview(visibleReviewCount)}
          className="mb-3"
        >
          <div className="flex h-8 items-center justify-between gap-2">
            {visibleReviewCount > 0 ? (
              <Link
                to="/insights"
                data-home-review-heading=""
                className="focus-ring rounded-small text-body font-semibold text-ink hover:opacity-80"
              >
                {text.toReview(visibleReviewCount)}
              </Link>
            ) : (
              <span />
            )}
            {newSinceVisit !== null && newSinceVisit > 0 && (
              <Link
                // What was added can carry any date.
                to="/transactions"
                data-home-new-since=""
                className="focus-ring rounded-small text-small font-medium text-muted hover:text-ink"
              >
                {text.newSinceVisit(newSinceVisit)}
              </Link>
            )}
          </div>

          {visibleReviewRows.map((tx) => {
            const cat = tx.category ? categoryByName.get(tx.category) : undefined;
            const catLabel = cat?.label ?? (tx.category ? tx.category : text.uncategorized);
            const cleanName = merchantName(tx.description);

            return (
              <div
                key={tx.id}
                data-home-review-row={tx.id}
                className="row-hover -mx-3 flex h-11 items-center gap-2 rounded-control px-3"
              >
                <Link
                  to="/insights"
                  search={{ transactionId: tx.id }}
                  className="focus-ring flex min-w-0 grow items-center gap-2.5 rounded-small"
                >
                  <MerchantMark
                    description={tx.description}
                    category={tx.category}
                    categoryColor={cat?.color}
                    size={30}
                  />
                  <span className="min-w-0 grow">
                    <Name className="text-body font-medium text-ink">{cleanName}</Name>
                    <span className="flex items-center gap-1.5 text-small text-muted">
                      <span
                        aria-hidden
                        className="size-2 shrink-0 rounded-[3px]"
                        style={{
                          backgroundColor: categoryColor(tx.category ?? uncategorized, cat?.color),
                        }}
                      />
                      <Name>{catLabel}</Name>
                    </span>
                  </span>
                </Link>

                {/* Ink check button that confirms immediately */}
                <button
                  type="button"
                  aria-label={`${text.confirmReview}: ${cleanName}`}
                  onClick={() => confirmReview(tx)}
                  className="press-scale focus-ring -ms-0.5 grid size-[26px] shrink-0 place-items-center rounded-item bg-ink text-on-ink hover:bg-ink/88"
                >
                  <Check size={14} strokeWidth={2.4} aria-hidden />
                </button>

                <span className="min-w-[74px] shrink-0 text-end">
                  <Amount
                    value={tx.chargedAmount}
                    currency={tx.chargedCurrency}
                    size="body"
                    sign={tx.chargedAmount > 0 ? 'always' : 'auto'}
                    tone={tx.chargedAmount > 0 ? 'positive' : 'default'}
                  />
                </span>
              </div>
            );
          })}
        </section>
      )}

      {/* 3. Today / Selected day feed (fixed min-height so picking a day never moves Coming up) */}
      {showFeed && (
        <section
          aria-label={
            selectedDay > 0
              ? format.date(`${state.month}-${String(selectedDay).padStart(2, '0')}`)
              : text.today
          }
          className="flex flex-col"
          style={{ minHeight: `${feedRows * 44 + 64}px` }}
        >
          {trimmedFeedGroups.map((group) => (
            <div key={group.date} className="mb-1">
              <div className="flex h-8 items-center justify-between gap-2">
                <h2 className="text-body font-semibold text-ink">{formatDayHeading(group.date)}</h2>
                {group.totalIls !== null && (
                  <Amount
                    value={group.totalIls}
                    currency="ILS"
                    size="small"
                    sign={group.totalIls > 0 ? 'always' : 'auto'}
                    tone="muted"
                  />
                )}
              </div>

              {group.transactions.length === 0 && group.upcoming.length === 0 && (
                <div className="py-2 text-body text-muted">{text.nothingOnDay}</div>
              )}

              {group.transactions.map((tx) => {
                const cat = tx.category ? categoryByName.get(tx.category) : undefined;
                return (
                  <Link
                    key={tx.id}
                    data-home-recent={tx.description}
                    data-amount={tx.chargedAmount}
                    to="/transactions"
                    search={{
                      month: tx.reportingDate.slice(0, 7),
                      transactionId: tx.id,
                    }}
                    className={cn(
                      'row-hover focus-ring -mx-3 flex h-11 items-center gap-3 rounded-control px-3',
                      (tx.ignored || tx.status !== 'completed') && 'opacity-55',
                    )}
                  >
                    <MerchantMark
                      description={tx.description}
                      category={tx.category}
                      categoryColor={cat?.color}
                      size={30}
                    />
                    <Name className="grow text-body font-medium text-ink">
                      {merchantName(tx.description)}
                    </Name>
                    {tx.status !== 'completed' && (
                      <span className="shrink-0 text-small">{text.pending}</span>
                    )}
                    <span className="ms-3 shrink-0">
                      <Amount
                        value={tx.chargedAmount}
                        currency={tx.chargedCurrency}
                        size="body"
                        sign={tx.chargedAmount > 0 ? 'always' : 'auto'}
                        tone={tx.chargedAmount > 0 ? 'positive' : 'default'}
                      />
                    </span>
                  </Link>
                );
              })}

              {group.upcoming.map((item) => (
                <Link
                  key={item.id}
                  to="/recurring-payments"
                  search={{ month: state.month }}
                  className="row-hover focus-ring -mx-3 flex h-11 items-center gap-3 rounded-control px-3"
                >
                  <MerchantMark
                    description={item.name}
                    category={item.category}
                    categoryColor={item.categoryColor}
                    size={30}
                    ghost
                  />
                  <Name className="grow text-body font-medium text-ink">
                    {item.kind === 'salary'
                      ? text.salary
                      : item.kind === 'pending'
                        ? text.pending + ' · ' + item.name
                        : item.name}
                  </Name>
                  {item.late && (
                    <span className="text-small">
                      <LateLabel />
                    </span>
                  )}
                  <span className="ms-3 shrink-0">
                    <Amount value={-item.amount} currency={item.currency} size="body" />
                  </span>
                </Link>
              ))}
            </div>
          ))}

          <div className="mt-1 flex justify-between gap-3">
            {cutDay && (
              <Link
                to="/transactions"
                search={{
                  startDate: cutDay.date,
                  endDate: cutDay.date,
                  owner: scope ?? undefined,
                }}
                data-home-day-more=""
                aria-label={`${text.moreCount(cutDay.hidden)}, ${formatDayHeading(cutDay.date)}`}
                className="focus-ring inline-flex h-7 items-center rounded-small text-small font-medium text-muted hover:text-ink"
              >
                {text.moreCount(cutDay.hidden)}
              </Link>
            )}
            <Link
              to="/transactions"
              search={{
                startDate: range.startDate,
                endDate: range.endDate,
                owner: scope ?? undefined,
              }}
              className="focus-ring inline-flex h-7 items-center rounded-small text-small font-medium text-muted hover:text-ink"
            >
              {text.allActivity}
            </Link>
          </div>
        </section>
      )}

      {/* 4. Coming up (next 3 expected charges in this month) */}
      {upcomingPreview.length > 0 && (
        <section data-home-live="" inert={rewinding} aria-label={text.comingUp} className="mt-2">
          <div className="flex h-8 items-center justify-between gap-2">
            <Link
              to="/recurring-payments"
              search={{ month: state.month }}
              className="focus-ring rounded-small text-body font-semibold text-ink hover:opacity-80"
            >
              {text.comingUp}
            </Link>
            {state.stillComing !== null && state.stillComing > 0 && (
              <Amount value={-state.stillComing} currency="ILS" size="small" tone="muted" />
            )}
          </div>

          {upcomingPreview.map((item) => (
            <Link
              key={item.id}
              style={{ opacity: item.kind === 'salary' ? 0.65 : 1 }}
              to="/recurring-payments"
              search={{ month: state.month }}
              className="row-hover focus-ring -mx-3 flex h-11 items-center gap-3 rounded-control px-3"
            >
              <MerchantMark
                description={item.name}
                category={item.category}
                categoryColor={item.categoryColor}
                size={30}
              />
              <Name className="grow text-body font-medium text-ink">
                {item.kind === 'salary'
                  ? text.salary
                  : item.kind === 'pending'
                    ? text.pending + ' · ' + item.name
                    : item.name}
              </Name>
              <span className="shrink-0 text-small text-muted tabular-nums">
                {item.late ? <LateLabel /> : formatShortDate(item.date)}
              </span>
              <span className="min-w-[74px] shrink-0 text-end">
                <Amount value={-item.amount} currency={item.currency} size="body" />
              </span>
            </Link>
          ))}

          {moreComing > 0 && (
            <Link
              to="/recurring-payments"
              search={{ month: state.month }}
              className="focus-ring mt-1 inline-flex h-7 items-center rounded-small text-small font-medium text-muted hover:text-ink"
            >
              {text.moreCount(moreComing)}
            </Link>
          )}
        </section>
      )}
    </div>
  );
}
