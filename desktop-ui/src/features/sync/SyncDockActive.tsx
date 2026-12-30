import type { AccountType } from '@shared/types';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { AlertCircle, Check, KeyRound, RefreshCw, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { accountQueries, type Account } from '@/api/accounts';
import { cancelSync, type ActiveSync, type SyncChallenge, type SyncOutcome } from '@/api/sync';
import { InstitutionMark } from '@/domain/InstitutionMark';
import { useText } from '@/i18n/text';
import { cn } from '@/lib/cn';
import { pageTexts, syncTexts } from './texts';

function toAccountType(value: string | undefined): AccountType | undefined {
  return value === 'bank' || value === 'credit_card' ? value : undefined;
}

export interface SyncDockActiveProps {
  active: ActiveSync | null;
  otpChallenge: SyncChallenge | null;
  manualChallenge: SyncChallenge | null;
  outcome: SyncOutcome | null;
  isRail: boolean;
  activeRoute: boolean;
  onOpenChallenge?: () => void;
}

/**
 * Active, challenge, finished and failed states of the Sync dock. Loaded lazily only once a sync
 * is running or has an outcome, keeping icons and marks out of the first-load bundle.
 */
export default function SyncDockActive({
  active,
  otpChallenge,
  manualChallenge,
  outcome,
  isRail,
  activeRoute,
  onOpenChallenge,
}: SyncDockActiveProps) {
  const text = useText(syncTexts);
  const accountsQuery = useQuery(accountQueries.all());
  const cancel = useMutation({ ...cancelSync, meta: { ...cancelSync.meta, showsOwnError: true } });

  const t = useText(pageTexts);
  const [now, setNow] = useState(() => Date.now());
  const started = active?.startedAt;
  useEffect(() => {
    if (!started) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [started]);
  const isFailed = outcome !== null && (outcome.status === 'error' || outcome.accountsFailed > 0);
  const accountById = new Map<number, Account>(
    (accountsQuery.data ?? []).map((acc) => [acc.id, acc]),
  );

  const challenge = otpChallenge ?? manualChallenge;
  const challengeMode: 'otp' | 'manual' = otpChallenge ? 'otp' : 'manual';

  if (challenge) {
    const accountName =
      accountById.get(challenge.accountId)?.displayName ??
      text.accountFallback(challenge.accountId);
    const message =
      challengeMode === 'otp' ? text.needsCode(accountName) : text.needsLogin(accountName);
    const buttonLabel = challengeMode === 'otp' ? text.enterCode : text.continueLogin;

    if (isRail) {
      return (
        <button
          type="button"
          onClick={onOpenChallenge}
          aria-label={message}
          title={message}
          className="relative flex h-(--shell-nav-h) w-full items-center justify-center rounded-item text-warning hover:bg-hover focus-ring-inset"
        >
          <KeyRound size={16} strokeWidth={1.85} aria-hidden />
          <span aria-hidden className="absolute top-1.5 end-1.5 size-1.5 rounded-full bg-warning" />
        </button>
      );
    }

    return (
      <div
        role="status"
        data-dock-running=""
        aria-live="assertive"
        className="flex flex-col gap-2 rounded-[12px] bg-warning/14 px-[10px] py-[9px] text-ink"
      >
        <div className="flex min-w-0 items-center gap-2">
          <KeyRound size={15} strokeWidth={1.9} aria-hidden className="shrink-0 text-warning" />
          <Link
            to="/scraping"
            aria-current={activeRoute ? 'page' : undefined}
            className="min-w-0 grow truncate text-small font-[550] focus-ring"
          >
            {message}
          </Link>
        </div>
        <button
          type="button"
          onClick={onOpenChallenge}
          className="h-7 w-full rounded-small bg-ink px-2.5 text-small font-[550] text-on-ink press-scale focus-ring"
        >
          {buttonLabel}
        </button>
      </div>
    );
  }

  if (active) {
    const entries = Object.values(active.accounts);
    const total = Math.max(active.accountIds.length, entries.length);
    const completed = entries.filter((e) => e.status === 'done' || e.status === 'error').length;
    const currentEntry = entries.find(
      (e) => e.status === 'scraping' || e.status === 'waiting-otp' || e.status === 'waiting-login',
    );
    const currentAccount = currentEntry ? accountById.get(currentEntry.accountId) : undefined;
    const stepIndex = Math.min(total, completed + (currentEntry ? 1 : 0));

    let label: string;
    if (active.status === 'cancelling' || active.stage === 'cancelling') {
      label = text.cancelling;
    } else if (active.stage === 'starting') {
      label = text.starting;
    } else if (active.stage === 'categorizing') {
      label = text.categorizing;
    } else if (active.stage === 'alerts') {
      label = text.finishing;
    } else if (currentAccount) {
      label = text.syncingAccount(currentAccount.displayName);
    } else {
      label = text.syncing;
    }

    const progress = Math.min(
      1,
      active.stage === 'categorizing'
        ? 0.88
        : active.stage === 'alerts'
          ? 0.96
          : total > 0
            ? Math.max(0.08, (completed + (currentEntry ? 0.35 : 0)) / total)
            : 0.15,
    );
    const countText = total > 0 ? text.progressCount(Math.max(1, stepIndex), total) : null;
    const canCancel = active.sessionId !== null && active.stage !== 'cancelling';
    const breathing = active.stage === 'starting' || !currentEntry;

    if (isRail) {
      const aria = countText ? `${label}, ${countText}` : label;
      return (
        <Link
          to="/scraping"
          aria-current={activeRoute ? 'page' : undefined}
          aria-label={aria}
          title={aria}
          draggable={false}
          className={cn(
            'relative flex h-(--shell-nav-h) w-full items-center justify-center rounded-item text-ink focus-ring-inset',
            activeRoute ? 'bg-(--shell-current-bg)' : 'hover:bg-hover',
          )}
        >
          <RefreshCw size={16} strokeWidth={1.75} aria-hidden className="sync-breathe" />
          <span
            aria-hidden
            className="sync-breathe absolute top-1.5 end-1.5 size-1.5 rounded-full bg-ink"
          />
        </Link>
      );
    }

    return (
      <div
        role="status"
        data-dock-running=""
        aria-live="polite"
        className={cn(
          'group/sync relative flex min-h-[64px] flex-col justify-between rounded-[12px] bg-fill px-[10px] py-[9px]',
          activeRoute && 'bg-(--shell-current-bg)',
        )}
      >
        <div className="flex items-center gap-1">
          <Link
            to="/scraping"
            aria-current={activeRoute ? 'page' : undefined}
            aria-label={countText ? `${label}, ${countText}` : label}
            draggable={false}
            className="min-w-0 grow rounded-small focus-ring"
          >
            <div className="flex min-w-0 items-center gap-2.5">
              <span className={cn('shrink-0', breathing && 'sync-breathe')}>
                {currentAccount?.companyId ? (
                  <InstitutionMark
                    size={20}
                    companyId={currentAccount.companyId}
                    type={toAccountType(currentAccount.accountType)}
                  />
                ) : (
                  <span className="grid size-5 place-items-center rounded-[8px] bg-ink text-on-ink">
                    <RefreshCw size={12} strokeWidth={2.2} aria-hidden />
                  </span>
                )}
              </span>
              <span className="min-w-0 grow truncate text-small font-[550] text-ink">{label}</span>
              {countText && (
                <span
                  className={cn(
                    'shrink-0 text-small font-[450] text-muted tabular-nums',
                    canCancel && 'group-hover/sync:hidden group-focus-within/sync:hidden',
                  )}
                >
                  {countText} ·{' '}
                  {Math.max(0, Math.floor((now - Date.parse(active.startedAt)) / 1000))}
                  {t.seconds}
                </span>
              )}
            </div>
          </Link>
          {canCancel && (
            <button
              type="button"
              onClick={() => {
                if (active.sessionId !== null && !cancel.isPending) cancel.mutate(active.sessionId);
              }}
              disabled={cancel.isPending}
              aria-label={text.cancelSync}
              title={text.cancelSync}
              className="hidden size-5 shrink-0 items-center justify-center rounded-small text-muted hover:bg-hover hover:text-ink focus-ring group-hover/sync:inline-flex group-focus-within/sync:inline-flex"
            >
              <X size={13} strokeWidth={2} aria-hidden />
            </button>
          )}
        </div>

        {cancel.error && cancel.variables === active.sessionId && (
          <p role="alert" className="text-small text-critical">
            {t.problem}
          </p>
        )}
        <div aria-hidden className="h-[3px] w-full overflow-hidden rounded-[2px] bg-line">
          <div
            className="h-full w-full origin-left rounded-[2px] bg-ink transition-transform duration-300 ease-out rtl:origin-right motion-reduce:transition-none"
            style={{ transform: `scaleX(${progress.toFixed(3)})` }}
          />
        </div>
      </div>
    );
  }

  if (outcome) {
    if (isFailed) {
      const label =
        outcome.accountsFailed > 0 ? text.accountsFailed(outcome.accountsFailed) : text.syncFailed;
      return (
        <Link
          to="/scraping"
          role="alert"
          aria-current={activeRoute ? 'page' : undefined}
          data-dock-outcome={outcome.status}
          aria-label={label}
          title={isRail ? label : undefined}
          draggable={false}
          className={cn(
            'relative flex h-(--shell-nav-h) items-center rounded-item bg-critical/10 text-small font-[550] text-ink focus-ring-inset',
            isRail ? 'justify-center px-0' : 'gap-[10px] px-[10px]',
            activeRoute ? 'bg-(--shell-current-bg)' : 'hover:bg-critical/15',
          )}
        >
          <AlertCircle size={15} strokeWidth={1.9} aria-hidden className="shrink-0 text-critical" />
          {!isRail && <span className="truncate">{label}</span>}
        </Link>
      );
    }

    const cancelled = outcome.status === 'cancelled';
    const label = cancelled
      ? text.cancelled
      : outcome.transactionsNew > 0
        ? text.finishedNew(outcome.transactionsNew)
        : text.upToDate;

    return (
      <Link
        to="/scraping"
        role="status"
        aria-current={activeRoute ? 'page' : undefined}
        data-dock-outcome={outcome.status}
        aria-label={label}
        title={isRail ? label : undefined}
        draggable={false}
        className={cn(
          'flex h-(--shell-nav-h) items-center rounded-item text-small font-[550] text-ink focus-ring-inset',
          isRail ? 'justify-center px-0' : 'gap-[10px] px-[10px]',
          activeRoute ? 'bg-(--shell-current-bg)' : 'row-hover',
        )}
      >
        <Check
          size={15}
          strokeWidth={2}
          aria-hidden
          className={cn('shrink-0', cancelled ? 'text-muted' : 'text-positive')}
        />
        {!isRail && <span className="truncate">{label}</span>}
      </Link>
    );
  }

  return null;
}
