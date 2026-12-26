import { Check, CircleAlert } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { Account } from '@/api/accounts';
import type { ActiveSync, SyncOutcome } from '@/api/sync';
import { InstitutionMark } from '@/domain/InstitutionMark';
import { useText } from '@/i18n/text';
import { Button } from '@/ui/Button';
import { Name } from '@/ui/Name';
import { pageTexts, syncTexts } from './texts';

export function Progress({
  active,
  accounts,
  cancel,
  busy,
}: {
  active: ActiveSync;
  accounts: Account[];
  cancel: () => void;
  busy: boolean;
}) {
  const t = useText(pageTexts);
  const labels = useText(syncTexts);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  const states = active.accountIds.flatMap((id) => active.accounts[id] ?? []);
  const done = states.filter((s) => s.status === 'done' || s.status === 'error').length;
  const stage = active.stage;
  const step = stage === 'categorizing' ? 1 : stage === 'alerts' ? 2 : 0;
  const fetchFailed = states.length > 0 && states.every((s) => s.status === 'error');
  const fraction =
    step === 2 ? 0.96 : step === 1 ? 0.88 : 0.08 + (0.75 * done) / Math.max(1, states.length);
  const heading =
    stage === 'starting'
      ? labels.starting
      : stage === 'cancelling'
        ? labels.cancelling
        : step === 1
          ? labels.categorizing
          : step === 2
            ? labels.finishing
            : labels.syncing;
  return (
    <div data-progress="" role="status">
      <div className="flex items-center gap-4">
        <h2 className="grow text-figure-lg">{heading}</h2>
        <span className="text-muted tabular-nums">
          {Math.max(0, Math.floor((now - Date.parse(active.startedAt)) / 1000))}
          {t.seconds}
        </span>
        <Button busy={busy} disabled={!active.sessionId || stage === 'cancelling'} onClick={cancel}>
          {labels.cancelSync}
        </Button>
      </div>
      <div className="my-4 h-[3px] overflow-hidden rounded-full bg-fill">
        <div
          className="h-full origin-left bg-ink transition-transform duration-300 ease-out motion-reduce:transition-none rtl:origin-right"
          style={{ transform: `scaleX(${fraction})` }}
        />
      </div>
      <ol className="flex gap-5">
        {t.steps.map((name, i) => (
          <li
            key={name}
            aria-current={step === i ? 'step' : undefined}
            className={step === i ? 'font-semibold' : 'text-muted'}
          >
            {i === 0 && fetchFailed ? (
              <CircleAlert size={14} aria-label={t.failed} />
            ) : (
              step > i && '✓ '
            )}
            {name}
          </li>
        ))}
      </ol>
      <div className="mt-8 flex flex-wrap gap-5">
        {states.map((s) => {
          const a = accounts.find((a) => a.id === s.accountId);
          const waiting = s.status === 'queued';
          const status =
            s.status === 'waiting-otp'
              ? t.code
              : s.status === 'waiting-login'
                ? t.login
                : waiting
                  ? t.queued
                  : s.status === 'done'
                    ? `${s.transactionsFound} ${t.found} · ${s.transactionsNew} ${t.added}`
                    : s.status === 'error'
                      ? (s.error ?? t.failed)
                      : labels.syncing;
          return (
            <div
              key={s.accountId}
              data-stage={s.status}
              className="grid w-36 justify-items-center gap-1 text-center"
            >
              <span
                className={
                  'relative mb-2 transition-transform motion-reduce:transition-none ' +
                  (waiting
                    ? 'opacity-40'
                    : s.status === 'done' || s.status === 'error'
                      ? ''
                      : '-translate-y-1 sync-breathe')
                }
              >
                <InstitutionMark companyId={a?.companyId ?? ''} size={52} sticker />
                {s.status === 'done' ? (
                  <Check
                    size={18}
                    className="absolute -end-1 bottom-0 rounded-full bg-canvas text-positive"
                  />
                ) : s.status === 'error' ? (
                  <CircleAlert
                    size={18}
                    className="absolute -end-1 bottom-0 rounded-full bg-canvas text-critical"
                  />
                ) : null}
              </span>
              <Name className="max-w-full font-medium">
                {a?.displayName ?? labels.accountFallback(s.accountId)}
              </Name>
              <span className="text-small text-muted">{status}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function Result({ value, dismiss }: { value: SyncOutcome; dismiss: () => void }) {
  const t = useText(pageTexts);
  const labels = useText(syncTexts);
  return (
    <div
      role="status"
      data-outcome={value.status}
      className="flex items-center justify-between gap-4"
    >
      <div>
        <h2 className="text-figure-md">
          {value.status === 'error'
            ? t.error
            : value.status === 'cancelled'
              ? labels.cancelled
              : t.completed}
        </h2>
        <div className="mt-1 flex gap-4 text-muted">
          <span data-found="">
            {value.transactionsFound} {t.found}
          </span>
          {value.transactionsNew > 0 && (
            <span data-added="">
              {value.transactionsNew} {t.added}
            </span>
          )}
          {value.categorizedCount > 0 && (
            <span data-categorized="">
              {value.categorizedCount} {t.categorized}
            </span>
          )}
        </div>
        {value.categorizationError ? (
          <p data-categorization-error="" className="mt-2 text-critical">
            {t.categoryError} · {value.categorizationError}
          </p>
        ) : (
          value.error && <p className="text-critical">{value.error}</p>
        )}
      </div>
      <Button variant="quiet" onClick={dismiss}>
        {t.close}
      </Button>
    </div>
  );
}
