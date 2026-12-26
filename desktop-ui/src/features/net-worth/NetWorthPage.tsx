import { AssetForm } from './AssetForm';
import { LiabilityForm } from './LiabilityForm';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Plus, Landmark, Receipt } from 'lucide-react';
import type { Liability } from '@/api/liabilities';
import { netWorthQueries } from '@/api/net-worth';
import { useText } from '@/i18n/text';
import { Page } from '@/ui/Page';
import { Button } from '@/ui/Button';
import { Menu, MenuItem } from '@/ui/Menu';
import { Strip } from '@/ui/Strip';
import { Skeleton, SkeletonRow } from '@/ui/Skeleton';
import { Section, LoadFailed } from '@/ui/Section';
import { texts } from './texts';
import { allocation } from './model';
import { mark } from './marks';
import { Trend } from './Trend';
import { Allocation } from './Allocation';

export function Pending() {
  const t = useText(texts);
  return (
    <Page title={t.title}>
      <Skeleton className="h-24 w-80" />
      <Skeleton className="my-8 h-[290px]" />
      <SkeletonRow />
      <SkeletonRow />
    </Page>
  );
}
export function NetWorthPage() {
  const t = useText(texts);
  const [months, setMonths] = useState(12);
  const [dialog, setDialog] = useState<'asset' | 'loan' | Liability | null>(null);
  const query = useQuery({ ...netWorthQueries.current(), retryOnMount: false });
  const worth = query.data;
  const colors = worth ? allocation(worth).map((g) => mark(g.type).color) : [];
  return (
    <Page
      title={t.title}
      light={{ first: colors[0], second: colors[1] }}
      toolbar={
        <>
          {[3, 6, 12].map((n) => (
            <Button
              key={n}
              aria-pressed={months === n}
              variant={months === n ? 'primary' : 'secondary'}
              onClick={() => setMonths(n)}
            >
              {t.span(n)}
            </Button>
          ))}
          <Menu
            align="end"
            trigger={
              <Button disabled={!worth} variant="secondary" className="ms-2">
                <Plus size={15} />
                {t.add}
              </Button>
            }
          >
            <MenuItem icon={<Landmark size={16} />} onClick={() => setDialog('asset')}>
              {t.addAsset}
            </MenuItem>
            <MenuItem icon={<Receipt size={16} />} onClick={() => setDialog('loan')}>
              {t.addLoan}
            </MenuItem>
          </Menu>
        </>
      }
    >
      {query.isError && <LoadFailed onRetry={() => void query.refetch()} />}
      {worth && (
        <>
          {worth.ratesStale && (
            <Strip tone="warning" className="mb-3">
              {t.stale}
            </Strip>
          )}
          <Section loading={<Skeleton className="h-[420px]" />}>
            <div id="chart-networth-trend">
              <Trend key={months} worth={worth} months={months} />
            </div>
          </Section>
          {!worth.assets.length && worth.total === 0 && (
            <div className="text-center">
              <Button onClick={() => setDialog('asset')}>{t.first}</Button>
            </div>
          )}
          <Section loading={<SkeletonRow />}>
            <Allocation worth={worth} onEdit={setDialog} />
          </Section>
          {dialog === 'asset' ? (
            <AssetForm banks={worth.banks} close={() => setDialog(null)} />
          ) : (
            dialog && (
              <LiabilityForm
                loan={dialog === 'loan' ? undefined : dialog}
                close={() => setDialog(null)}
              />
            )
          )}
        </>
      )}
    </Page>
  );
}
