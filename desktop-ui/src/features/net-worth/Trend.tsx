import { useQuery } from '@tanstack/react-query';
import { useState, useEffect } from 'react';
import { netWorthQueries, type NetWorth } from '@/api/net-worth';
import { useFormat, formatAmountParts } from '@/i18n/format';
import { useText } from '@/i18n/text';
import { Amount } from '@/ui/Amount';
import { RollingAmount } from '@/ui/RollingAmount';
import { AreaChart } from '@/ui/charts/AreaChart';
import { SegmentedControl } from '@/ui/SegmentedControl';
import { Button } from '@/ui/Button';
import { LoadFailed } from '@/ui/Section';
import { useEscape } from '@/ui/use-escape';
import { texts } from './texts';
import { history } from './queries';
import { stretchChange } from './model';
import { Changes } from './Changes';

type Stretch = readonly [number, number];
export function Trend({ worth, months }: { worth: NetWorth; months: number }) {
  const t = useText(texts);
  const format = useFormat();
  const [mode, setMode] = useState('total');
  const [scrub, setScrub] = useState<number | null>(null);
  const [range, setRange] = useState<Stretch | null>(null);
  const [settled, setSettled] = useState<Stretch | null>(null);
  useEscape(() => {
    setRange(null);
    setScrub(null);
  });
  useEffect(() => {
    const timer = setTimeout(() => setSettled(range), 80);
    return () => clearTimeout(timer);
  }, [range]);
  const liquid = mode === 'liquid';
  const historyQuery = useQuery({ ...history, retryOnMount: false });
  const excluded = new Set(
    worth.assets.filter((a) => liquid && a.liquidity !== 'liquid').map((a) => a.id),
  );
  const points = (historyQuery.data?.series.slice(-months) ?? []).map(
    ({ date, total, liquidTotal, added, liquidAdded }) => ({
      date,
      added: liquid ? liquidAdded : added,
      value: liquid ? liquidTotal : total,
    }),
  );
  const data = points.map(({ date, value }) => ({
    label: format.month(date.slice(0, 7)),
    axisLabel: format.monthShort(date.slice(0, 7)),
    value,
  }));
  const start = points[settled?.[0] ?? 0];
  const end = points[settled?.[1] ?? points.length - 1];
  const changes = useQuery({
    ...netWorthQueries.changes({ from: start?.date ?? '', to: end?.date ?? '' }),
    enabled: !!start && !!end && start !== end,
    retryOnMount: false,
    placeholderData: (previous) => previous,
  });
  const from = range ? points[range[0]] : points[0];
  const to = range ? points[range[1]] : points.at(-1);
  const hovered = scrub === null ? undefined : points[scrub];
  const month = (date: string) => format.monthParts(date.slice(0, 7)).month;
  const current = liquid ? worth.liquidTotal : worth.total;
  const selected = range && from && to;
  const change =
    from && to && points.length > 1
      ? stretchChange(points, range?.[0] ?? 0, range?.[1] ?? points.length - 1)
      : null;
  const value = selected && change !== null ? change : (hovered?.value ?? current);
  const positive = change !== null && change >= 0;
  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div>
          <div className="text-muted">
            {selected
              ? `${month(from.date)} ${t.to} ${month(to.date)}`
              : hovered
                ? format.month(hovered.date.slice(0, 7))
                : liquid
                  ? t.liquid
                  : t.total}
          </div>
          <div data-worth-hero="" className="-ms-[3px]">
            <RollingAmount
              value={value}
              size="hero"
              sign={selected ? 'always' : 'auto'}
              instant={!!selected || !!hovered}
              tone={selected && positive ? 'positive' : 'default'}
            />
          </div>
          <div className="mt-1 min-h-5 text-muted">
            {from && change !== null && (selected || !hovered) && (
              <>
                {!selected && (
                  <>
                    <Amount value={change} sign="always" tone={positive ? 'positive' : 'default'} />
                    {from.value > 0 && ' · '}
                  </>
                )}
                {from.value > 0 && (
                  <strong
                    dir="ltr"
                    className={selected ? 'text-ink' : positive ? 'text-positive' : 'text-ink'}
                  >
                    {((change / from.value) * 100).toFixed(1)}%
                  </strong>
                )}{' '}
                {selected ? t.months(range[1] - range[0]) : `${t.since} ${month(from.date)}`}
              </>
            )}
          </div>
        </div>
        {selected ? (
          <div className="flex flex-wrap items-end gap-6 pb-1">
            <Button
              variant="quiet"
              onClick={() => {
                setRange(null);
                setScrub(null);
              }}
            >
              {t.clear}
            </Button>
            {[from, to].map((point) => (
              <div key={point.date}>
                <div className="text-muted">{month(point.date)}</div>
                <span data-stretch-value={point === from ? 'start' : 'end'}>
                  <Amount size="sm" value={point.value} />
                </span>
              </div>
            ))}
          </div>
        ) : (
          <SegmentedControl
            label={t.title}
            value={mode}
            options={[
              { value: 'total', label: t.total },
              { value: 'liquid', label: t.liquid },
            ]}
            onChange={setMode}
          />
        )}
      </div>
      {historyQuery.isError && <LoadFailed onRetry={() => void historyQuery.refetch()} />}
      {points.length > 1 &&
      worth.assets.length + worth.banks.length + worth.liabilities.length > 0 ? (
        <>
          <div className="mt-4" data-trend="">
            <AreaChart
              chartKey="net-worth"
              label={t.title}
              data={data}
              area={false}
              stretchable
              stretch={range}
              onStretch={setRange}
              onScrub={setScrub}
              formatValue={(n) => formatAmountParts(n, 'ILS').text}
            />
          </div>
          {changes.isError && <LoadFailed onRetry={() => void changes.refetch()} />}
          {changes.data && start !== end && (
            <Changes items={changes.data.items} excluded={excluded} />
          )}
        </>
      ) : (
        points.length !== 1 &&
        !historyQuery.isError && <p className="py-10 text-center text-muted">{t.empty}</p>
      )}
    </>
  );
}
