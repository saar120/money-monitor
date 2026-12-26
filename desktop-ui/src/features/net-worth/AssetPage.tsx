import { getAssetCategory } from '@shared/types';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { ChevronLeft, Ellipsis, Pencil, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { assetQueries, deleteAsset } from '@/api/assets';
import { netWorthQueries } from '@/api/net-worth';
import { storedChoice } from '@/lib/stored-choice';
import { useText } from '@/i18n/text';
import { Page } from '@/ui/Page';
import { Button } from '@/ui/Button';
import { IconButton } from '@/ui/IconButton';
import { Menu, MenuItem } from '@/ui/Menu';
import { Name } from '@/ui/Name';
import { Section, LoadFailed } from '@/ui/Section';
import { Skeleton, SkeletonRow } from '@/ui/Skeleton';
import { Strip } from '@/ui/Strip';
import { texts } from './texts';
import { mark } from './marks';
import { Confirm } from './Form';
import { useWrite } from './use-write';
import { AssetForm } from './AssetForm';
import { ValueForm } from './ValueForm';
import { Holdings } from './Holdings';
import { Movements } from './Movements';
import { AssetHero } from './AssetHero';

const preference = storedChoice('asset_display_currency', ['ILS', 'native'], 'native');
export function AssetPage({ id }: { id: number }) {
  const t = useText(texts);
  const navigate = useNavigate();
  const back = () => navigate({ to: '/net-worth' });
  const [dialog, setDialog] = useState<'edit' | 'delete' | 'rent' | 'value' | 'prices' | null>(
    null,
  );
  const close = () => setDialog(null);
  const remove = useWrite(deleteAsset);
  const query = useQuery({ ...assetQueries.detail(id), retryOnMount: false });
  const worth = useQuery({ ...netWorthQueries.current(), retryOnMount: false });
  const asset = query.data;
  const category = getAssetCategory(asset?.type ?? '');
  const property = category === 'real_estate';
  const portfolio = category === 'brokerage' || category === 'crypto';
  const choice = preference.useValue();
  const [propertyIls, setPropertyIls] = useState(true);
  const ils =
    asset?.currency === 'ILS' ||
    (property ? propertyIls : choice === 'ILS') ||
    asset?.holdings.some((h) => h.currency !== asset.currency || h.type === 'crypto') === true;
  const editing = dialog === 'prices';
  const title = asset?.name ?? t.title;
  return (
    <Page
      title={title}
      light={asset ? { first: mark(asset.type).color } : undefined}
      heading={
        <>
          <IconButton label={t.title} onClick={() => void back()}>
            <ChevronLeft size={18} className="rtl:rotate-180" />
          </IconButton>
          <Name className="ms-2 text-title">{title}</Name>
        </>
      }
      toolbar={
        asset &&
        !editing && (
          <>
            {property && (
              <Button variant="quiet" onClick={() => setDialog('value')}>
                {t.update}
              </Button>
            )}
            {(!portfolio || asset.holdings.length > 0) && (
              <Button onClick={() => setDialog(portfolio ? 'prices' : property ? 'rent' : 'value')}>
                {portfolio ? t.prices : property ? t.recordRent : t.update}
              </Button>
            )}
            <Menu
              align="end"
              trigger={
                <IconButton label={t.more}>
                  <Ellipsis size={16} />
                </IconButton>
              }
            >
              <MenuItem icon={<Pencil size={15} />} onClick={() => setDialog('edit')}>
                {t.edit}
              </MenuItem>
              <MenuItem
                icon={<Trash2 size={15} />}
                tone="critical"
                onClick={() => setDialog('delete')}
              >
                {t.remove}
              </MenuItem>
            </Menu>
          </>
        )
      }
    >
      {query.error && (
        <Strip
          role="alert"
          tone="critical"
          action={<Button onClick={() => void query.refetch()}>{t.retry}</Button>}
        >
          {query.error.message}
        </Strip>
      )}
      {worth.isError && <LoadFailed onRetry={() => void worth.refetch()} />}
      {asset && worth.data && (
        <>
          {worth.data.ratesStale && <Strip tone="warning">{t.stale}</Strip>}
          <Section loading={<Skeleton className="h-80" />}>
            <AssetHero
              asset={asset}
              rates={worth.data.exchangeRates}
              ils={ils}
              setIls={(value) =>
                property ? setPropertyIls(value) : preference.set(value ? 'ILS' : 'native')
              }
            />
          </Section>
          {portfolio && (
            <Holdings
              key={String(editing)}
              asset={asset}
              rates={worth.data.exchangeRates}
              ils={ils}
              editing={editing}
              done={close}
            />
          )}
          <Section loading={<SkeletonRow />}>
            <Movements asset={asset} editing={editing} />
          </Section>
          {dialog === 'edit' && <AssetForm asset={asset} banks={worth.data.banks} close={close} />}
          {dialog === 'delete' && (
            <Confirm
              name={asset.name}
              description={t.removeAsset}
              close={close}
              submit={async () => {
                await remove(id);
                await back();
              }}
            />
          )}
          {(dialog === 'rent' || dialog === 'value') && (
            <ValueForm asset={asset} rent={dialog === 'rent'} close={close} />
          )}
        </>
      )}
    </Page>
  );
}
