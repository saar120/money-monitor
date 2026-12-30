import { useMutation, useQuery, useSuspenseQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { accountQueries } from '@/api/accounts';
import { ApiError } from '@/api/errors';
import {
  cancelSync,
  dismissSyncOutcome,
  startAccountSync,
  startSyncAll,
  syncQueries,
} from '@/api/sync';
import { InstitutionMark } from '@/domain/InstitutionMark';
import { institutionColor } from '@/domain/institution-color';

import { syncedAgo, syncedTexts } from '@/domain/synced';
import { useText } from '@/i18n/text';
import { Button } from '@/ui/Button';
import { Name } from '@/ui/Name';
import { Page } from '@/ui/Page';
import { Section } from '@/ui/Section';
import { SkeletonRow } from '@/ui/Skeleton';
import { History } from './History';
import { Progress, Result } from './Progress';
import { pageTexts, syncTexts } from './texts';

export function SyncPending() {
  const labels = useText(syncTexts);
  return (
    <Page title={labels.accountSync}>
      <SkeletonRow />
      <SkeletonRow />
      <SkeletonRow />
    </Page>
  );
}
export function SyncPage() {
  const labels = useText(syncTexts);
  const { data } = useQuery(accountQueries.all());
  const accounts = data?.filter((a) => a.isActive);
  return (
    <Page
      title={labels.accountSync}
      light={{
        first: accounts?.[0] && institutionColor(accounts[0].companyId),
        second: accounts?.[1] && institutionColor(accounts[1].companyId),
      }}
    >
      <Section>
        <Content />
      </Section>
    </Page>
  );
}
function Content() {
  const labels = useText(syncTexts);
  const t = useText(pageTexts);

  const { data } = useSuspenseQuery(accountQueries.all());
  const accounts = data.filter((a) => a.isActive);
  const {
    data: { sessions },
  } = useSuspenseQuery(syncQueries.sessions({ limit: 50 }));
  const {
    data: { active, lastOutcome },
  } = useQuery(syncQueries.live());
  // Keep the result here after the sidebar returns to its resting state.
  const [result, setResult] = useState(lastOutcome);
  if (!active && lastOutcome && lastOutcome !== result) setResult(lastOutcome);
  if (active && result) setResult(null);
  const meta = { changes: ['sync'] as const, showsOwnError: true };
  const all = useMutation({ ...startSyncAll, meta });
  const one = useMutation({ ...startAccountSync, meta });
  const cancel = useMutation({ ...cancelSync, meta });
  const error = all.error ?? one.error ?? cancel.error;
  function clear() {
    all.reset();
    one.reset();
    cancel.reset();
  }
  const busy = cancel.isPending || !!active || one.isPending || all.isPending;
  const relative = useText(syncedTexts);
  const [now, setNow] = useState(() => Date.now());
  const last = sessions[0];
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60000);
    return () => clearInterval(timer);
  }, []);
  const latest =
    last?.completedAt ??
    last?.startedAt ??
    data.reduce<string | null>(
      (latest, a) =>
        a.lastScrapedAt && Date.parse(a.lastScrapedAt) > (latest ? Date.parse(latest) : -Infinity)
          ? a.lastScrapedAt
          : latest,
      null,
    );
  const when =
    last?.status === 'running'
      ? labels.syncing
      : last?.status === 'error'
        ? t.error
        : last?.status === 'cancelled'
          ? labels.cancelled
          : last?.status === 'interrupted'
            ? t.interrupted
            : (syncedAgo(latest, now, relative) ?? t.empty);
  return (
    <div className="grid grid-cols-1 gap-9" data-sync-page="">
      {active ? (
        <Progress
          active={active}
          accounts={accounts}
          busy={cancel.isPending}
          cancel={() => {
            if (!cancel.isPending && active.sessionId) cancel.mutate(active.sessionId);
          }}
        />
      ) : (
        <div className="flex items-center justify-between gap-4">
          <h2 className="text-figure-lg">{when}</h2>
          <Button
            variant="primary"
            size="lg"
            disabled={busy || !accounts.some((a) => !a.manualScrapeOnly)}
            onClick={() => {
              clear();
              all.mutate();
            }}
          >
            {t.all}
          </Button>
        </div>
      )}
      {error && (
        <div className="flex items-center justify-between text-critical" role="alert">
          <span>
            {error instanceof ApiError && [400, 429].includes(error.status)
              ? error.message
              : t.problem}
          </span>
          <Button variant="quiet" onClick={clear}>
            {t.close}
          </Button>
        </div>
      )}
      {result && !active && (
        <Result
          value={result}
          dismiss={() => {
            dismissSyncOutcome();
            setResult(null);
          }}
        />
      )}
      <section>
        <h2 className="mb-2 font-semibold">
          {t.accounts} · {accounts.length}
        </h2>
        {!accounts.length && <p className="text-muted">{t.none}</p>}
        {accounts.map((a) => (
          <div key={a.id} data-sync-account="" className="flex h-13 items-center gap-3">
            <InstitutionMark companyId={a.companyId} />
            <div className="min-w-0 grow">
              <Name className="font-medium">{a.displayName}</Name>
              <div className="text-small text-muted">
                {a.accountType === 'bank' ? t.bank : t.card} ·{' '}
                <time dateTime={a.lastScrapedAt ?? undefined}>
                  {syncedAgo(a.lastScrapedAt, now, relative) ?? t.never}
                </time>
              </div>
            </div>
            <Button
              aria-label={t.one(a.displayName)}
              disabled={busy}
              onClick={() => {
                clear();
                one.mutate(a.id);
              }}
            >
              {t.sync}
            </Button>
          </div>
        ))}
      </section>
      <History sessions={sessions} />
    </div>
  );
}
