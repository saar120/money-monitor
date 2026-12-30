import { duration } from './duration';
import { CheckCircle2, CircleAlert, CircleSlash, Clock } from 'lucide-react';
import { useState } from 'react';
import type { ScrapeSessionWithLogs } from '@/api/sync';
import { useFormat } from '@/i18n/format';
import { useText } from '@/i18n/text';
import { Button } from '@/ui/Button';
import { Name } from '@/ui/Name';
import { pageTexts, syncTexts } from './texts';

export function History({ sessions }: { sessions: ScrapeSessionWithLogs[] }) {
  const t = useText(pageTexts);
  const [all, setAll] = useState(false);
  if (!sessions.length) return <p className="text-muted">{t.privacy}</p>;
  return (
    <section>
      <div className="flex h-8 items-center justify-between">
        <h2 className="font-semibold">{t.recent}</h2>
        {sessions.length > 8 && (
          <Button variant="quiet" onClick={() => setAll(!all)}>
            {all ? t.less : t.more}
          </Button>
        )}
      </div>
      {sessions.slice(0, all ? 50 : 8).map((s) => (
        <Session key={s.id} session={s} />
      ))}
    </section>
  );
}
function Session({ session: s }: { session: ScrapeSessionWithLogs }) {
  const t = useText(pageTexts);
  const labels = useText(syncTexts);
  const format = useFormat();
  const [open, setOpen] = useState(false);
  const logs = s.logs;
  const succeeded = logs.filter((l) => l.status === 'success').length;
  const failed = logs.filter((l) => l.status === 'error').length;
  const found = logs.reduce((sum, l) => sum + (l.transactionsFound ?? 0), 0);
  const added = logs.reduce((sum, l) => sum + (l.transactionsNew ?? 0), 0);
  const trigger =
    s.trigger === 'scheduled' ? t.scheduled : s.trigger === 'single' ? t.single : t.manual;
  const Icon =
    s.status === 'completed'
      ? CheckCircle2
      : s.status === 'cancelled'
        ? CircleSlash
        : s.status === 'running'
          ? Clock
          : CircleAlert;
  const state =
    s.status === 'completed'
      ? t.completed
      : s.status === 'cancelled'
        ? labels.cancelled
        : s.status === 'running'
          ? labels.syncing
          : s.status === 'interrupted'
            ? t.interrupted
            : t.error;
  return (
    <div data-session={s.status}>
      <button
        className="-mx-3 flex min-h-14 w-[calc(100%+24px)] items-center gap-4 rounded-control px-3 py-2 text-start row-hover focus-ring"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <Icon
          size={18}
          aria-label={state}
          className={
            s.status === 'completed'
              ? 'text-positive'
              : s.status === 'error'
                ? 'text-critical'
                : 'text-muted'
          }
        />
        <span className="grid min-w-0 grow grid-cols-1">
          <span>
            <span data-trigger="">{trigger}</span> · {format.date(s.startedAt)}{' '}
            {new Date(s.startedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
          </span>
          <span className="truncate text-small text-muted">
            {logs.map((l, i) => (
              <span key={l.id}>
                {i > 0 ? ', ' : ''}
                <bdi>{l.accountName}</bdi>
              </span>
            ))}
          </span>
        </span>
        <span className="flex flex-wrap justify-end gap-x-4 text-small text-muted tabular-nums">
          {succeeded > 0 && (
            <span data-ok="">
              {succeeded} {t.ok}
            </span>
          )}
          {failed > 0 && (
            <span data-failed="" className="text-critical">
              {failed} {t.failed}
            </span>
          )}
          {found > 0 && (
            <span data-found="">
              {found} {t.found}
            </span>
          )}
          {added > 0 && (
            <span data-added="">
              {added} {t.added}
            </span>
          )}
          {s.completedAt && (
            <bdi dir="ltr">{duration(Date.parse(s.completedAt) - Date.parse(s.startedAt))}</bdi>
          )}
        </span>
      </button>
      {open &&
        logs.map((l) => (
          <div
            key={l.id}
            data-log=""
            className="flex items-center gap-4 py-2 ps-9 text-small text-muted"
          >
            <Name className="grow">{l.accountName}</Name>
            {l.errorMessage ? (
              <span data-reason="" className="text-critical">
                {l.errorMessage}
              </span>
            ) : (
              <span>
                {l.transactionsFound} {t.found} · {l.transactionsNew} {t.added}
              </span>
            )}
            {l.durationMs != null && <bdi dir="ltr">{duration(l.durationMs)}</bdi>}
          </div>
        ))}
    </div>
  );
}
