import { getAssetCategory } from '@shared/types';
import { useSuspenseQuery } from '@tanstack/react-query';
import { useState } from 'react';
import type { Asset } from '@/api/assets';
import { useFormat, formatAmountParts } from '@/i18n/format';
import { useText } from '@/i18n/text';
import { Amount } from '@/ui/Amount';
import { RollingAmount } from '@/ui/RollingAmount';
import { AreaChart } from '@/ui/charts/AreaChart';
import { LoadFailed } from '@/ui/Section';
import { SegmentedControl } from '@/ui/SegmentedControl';
import { Name } from '@/ui/Name';
import { texts, label } from './texts';
import { snapshots } from './queries';
import { nativeValue } from './model';

export function AssetHero({
  asset,
  rates,
  ils,
  setIls,
}: {
  asset: Asset;
  rates: Record<string, number>;
  ils: boolean;
  setIls: (value: boolean) => void;
}) {
  const t = useText(texts);
  const format = useFormat();
  const query = useSuspenseQuery(snapshots(asset.id));
  const [index, setIndex] = useState<number | null>(null);
  const category = getAssetCategory(asset.type);
  const property = category === 'real_estate';
  const currency = ils ? 'ILS' : asset.currency;
  const native = nativeValue(asset, rates);
  const points = query.data.map((s) => ({
    label: format.date(s.date),
    axisLabel: format.monthShort(s.date.slice(0, 7)),
    value: ils ? s.totalValueIls : s.totalValue,
  }));
  const active = index === null ? undefined : points[index];
  const value = active ? active.value : ils ? asset.totalValueIls : native;
  const invested = asset.totalInvestedIls;
  const gain = invested ? asset.totalReturnIls : null;
  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-5">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-muted">
            {active ? (
              active.label
            ) : (
              <>
                <span>{label(t.types, asset.type)}</span>
                <Name>{asset.institution}</Name>
                {category === 'brokerage' && label(t.types, asset.liquidity)}
              </>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-4">
            <div data-asset-value="">
              {value === null ? (
                t.empty
              ) : (
                <RollingAmount value={value} currency={currency} size="hero" instant={!!active} />
              )}
            </div>
            {asset.currency !== 'ILS' && native !== null && (
              <SegmentedControl
                label={t.currency}
                value={currency}
                options={[
                  { value: asset.currency, label: asset.currency },
                  { value: 'ILS', label: 'ILS' },
                ]}
                onChange={(v) => setIls(v === 'ILS')}
              />
            )}
          </div>
          <div className="mt-1 min-h-5 text-muted">
            {property && asset.currency !== 'ILS' && native !== null && !active && (
              <Amount
                value={ils ? native : asset.totalValueIls}
                currency={ils ? asset.currency : 'ILS'}
              />
            )}{' '}
            {asset.linkedAccountName && <bdi>{asset.linkedAccountName}</bdi>}
          </div>
        </div>
        <dl className="flex flex-wrap gap-7 pb-2">
          <div>
            <dt className="text-muted">
              {property ? t.purchase : category === 'simple_value' ? t.contributed : t.invested}
            </dt>
            <dd data-invested="">{invested ? <Amount size="sm" value={invested} /> : t.empty}</dd>
          </div>
          {asset.totalRentEarned !== null && (
            <div>
              <dt className="text-muted">{t.rent}</dt>
              <dd data-rent="">
                <Amount size="sm" value={asset.totalRentEarned} />
              </dd>
            </div>
          )}
          <div>
            <dt className="text-muted">{t.gain}</dt>
            <dd data-return="">
              {gain !== null && invested ? (
                <>
                  <Amount
                    size="sm"
                    value={gain}
                    sign="always"
                    tone={gain > 0 ? 'positive' : 'default'}
                  />{' '}
                  <bdi dir="ltr">{((gain / invested) * 100).toFixed(1)}%</bdi>
                </>
              ) : (
                t.empty
              )}
            </dd>
          </div>
        </dl>
      </div>
      {query.isError && <LoadFailed onRetry={() => void query.refetch()} />}
      <div data-history="" className="my-5">
        {points.length >= 2 ? (
          <AreaChart
            key={currency}
            data={points}
            label={t.history}
            chartKey={`asset-${asset.id}`}
            height={200}
            area={false}
            onScrub={setIndex}
            formatValue={(v) => formatAmountParts(v, currency).text}
          />
        ) : (
          <div className="flex h-24 items-center justify-center gap-4 text-muted">
            {points[0]?.label ?? t.empty}
            {points[0]?.value != null && <Amount value={points[0].value} currency={currency} />}
          </div>
        )}
      </div>
    </>
  );
}
