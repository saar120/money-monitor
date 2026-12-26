import {
  useSuspenseQuery,
  useSuspenseInfiniteQuery,
  useQuery,
  type UseMutationResult,
} from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { RefreshCw } from 'lucide-react';
import { useState } from 'react';
import type { Account } from '@/api/accounts';
import { categoryQueries } from '@/api/categories';
import { ApiError } from '@/api/errors';
import { syncQueries } from '@/api/sync';
import type { Transaction } from '@/api/transactions';
import { usePageCommands } from '@/domain/commands';
import { MerchantMark } from '@/domain/MerchantMark';
import { PinButton } from '@/domain/pins-button';
import { useFormat } from '@/i18n/format';
import { useText } from '@/i18n/text';
import { merchantName } from '@/lib/merchant';
import { Amount } from '@/ui/Amount';
import { Button } from '@/ui/Button';
import { StepLine } from '@/ui/charts/StepLine';
import { Name } from '@/ui/Name';
import { Section } from '@/ui/Section';
import { Skeleton } from '@/ui/Skeleton';
import { masked, movements } from './model';
import { history, recent } from './queries';
import { texts } from './texts';

export function AccountDetails({
  account: a,
  edit,
  sync,
}: {
  account: Account;
  edit: () => void;
  /** Owned by the page, whose right-click menu starts the same sync. */
  sync: UseMutationResult<unknown, Error, number>;
}) {
  const t = useText(texts);
  const format = useFormat();
  const { data: live } = useQuery(syncQueries.live());
  const [scrub, setScrub] = useState<{ date: string; balance: number } | null>(null);
  const bank = a.accountType === 'bank';
  const value = bank ? (scrub?.balance ?? a.balance) : a.nextCharge ? -a.nextCharge.amount : null;
  const refund = !bank && value != null && value > 0;
  const canSync = a.isActive && !live.active && !sync.isPending;
  const failed = sync.variables === a.id ? sync.error : null;
  usePageCommands(
    canSync
      ? [{ id: 'sync', label: t.one(a.displayName), icon: RefreshCw, run: () => sync.mutate(a.id) }]
      : [],
  );
  return (
    <section data-details="" aria-label={a.displayName}>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <Name className="text-heading">{a.displayName}</Name>
          {scrub && <p className="text-muted">{format.longDate(scrub.date)}</p>}
          {!bank && a.nextCharge && (
            <p className="mt-1 text-muted">
              {refund ? t.refund : t.next} · {format.longDate(a.nextCharge.date)}
            </p>
          )}
          {value != null ? (
            <Amount
              size={Math.abs(value) >= 1e8 ? 'md' : 'lg'}
              value={value}
              sign={bank ? 'auto' : 'always'}
              tone={refund ? 'positive' : 'default'}
            />
          ) : (
            <bdi className="text-figure-md text-muted" dir="ltr">
              {masked(a.accountNumber)}
            </bdi>
          )}
        </div>
        <div className="flex gap-1.5">
          <Button
            aria-label={t.one(a.displayName)}
            onClick={() => sync.mutate(a.id)}
            disabled={!canSync}
          >
            <RefreshCw size={15} />
            {t.sync}
          </Button>
          <Button disabled={!!live.active || sync.isPending} onClick={edit}>
            {t.edit}
          </Button>
          <PinButton pin={{ kind: 'account', id: a.id, label: a.displayName }} />
        </div>
      </div>
      {failed && (
        <p role="alert" className="mt-3 text-critical">
          {failed instanceof ApiError && failed.status === 429 ? failed.message : t.syncFailure}
        </p>
      )}
      <Section loading={<Skeleton className="mt-5 h-44" />}>
        <Activity account={a} onScrub={setScrub} />
      </Section>
    </section>
  );
}

function Activity({
  account: a,
  onScrub,
}: {
  account: Account;
  onScrub: (p: { date: string; balance: number } | null) => void;
}) {
  const t = useText(texts);
  const format = useFormat();
  const { data } = useSuspenseInfiniteQuery(recent(a.id));
  const rows = data.pages.flatMap((p) => p.transactions);
  const { data: categories } = useSuspenseQuery(categoryQueries.all());
  const colors = new Map(categories.map((c) => [c.name, c.color]));
  function mark(row: Transaction, sticker = false) {
    return (
      <MerchantMark
        description={row.description}
        category={row.category}
        categoryColor={colors.get(row.category ?? '')}
        size={30}
        sticker={sticker}
        tilt={0}
      />
    );
  }
  return (
    <>
      {a.accountType === 'bank' && (
        <Section>
          <Balance id={a.id} rows={rows} mark={mark} onScrub={onScrub} />
        </Section>
      )}
      <div className="mt-7 flex h-7 items-center justify-between">
        <h2 className="font-semibold">{t.latest}</h2>
        <Link
          to="/transactions"
          search={{ account: a.id, month: rows[0]?.reportingDate.slice(0, 7) }}
          className="rounded-small font-medium text-faint focus-ring hover:text-ink"
        >
          {t.activity}
        </Link>
      </div>
      {!rows.length && <p className="py-3 text-muted">{a.lastScrapedAt ? t.noRows : t.first}</p>}
      <div className="grid grid-cols-[minmax(0,1fr)_auto_auto] gap-x-4">
        {rows.slice(0, 5).map((row) => (
          <Link
            key={row.id}
            to="/transactions"
            search={{ transactionId: row.id, account: a.id }}
            className="-mx-3 grid h-[46px] grid-cols-subgrid col-span-full items-center rounded-control px-3 row-hover focus-ring"
          >
            <span className="flex min-w-0 items-center gap-3">
              {mark(row)}
              <Name className="font-medium">{merchantName(row.description)}</Name>
            </span>
            <span className="text-end text-muted">{format.longDate(row.reportingDate)}</span>
            <Amount
              className="justify-self-end"
              value={row.chargedAmount}
              currency={row.chargedCurrency}
              sign="always"
              tone={row.chargedAmount > 0 ? 'positive' : 'default'}
            />
          </Link>
        ))}
      </div>
    </>
  );
}
function Balance({
  id,
  rows,
  mark,
  onScrub,
}: {
  id: number;
  rows: Transaction[];
  mark: (row: Transaction, sticker: boolean) => React.ReactNode;
  onScrub: (p: { date: string; balance: number } | null) => void;
}) {
  const t = useText(texts);
  const format = useFormat();
  const {
    data: { points },
  } = useSuspenseQuery(history(id));
  if (points.length < 2) return null;
  const picks = movements(points, rows);
  return (
    <StepLine
      className="mt-4"
      height={118}
      chartKey={`balance-${id}`}
      label={t.history}
      records={points.map((p) => {
        const row = picks.get(p.date);
        return {
          at: Date.parse(p.date),
          value: p.balance,
          label: format.longDate(p.date),
          sticker: row && mark(row, true),
        };
      })}
      formatValue={(v) => format.signedAmount(v, 'ILS')}
      onScrub={(i) => onScrub(i == null ? null : (points[i] ?? null))}
    />
  );
}
