import { useSuspenseQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import type { CSSProperties } from 'react';
import { assetQueries } from '@/api/assets';
import { accountQueries } from '@/api/accounts';
import { liabilityQueries, type Liability } from '@/api/liabilities';
import type { NetWorth } from '@/api/net-worth';
import { InstitutionMark } from '@/domain/InstitutionMark';
import { formatAmountParts, useFormat } from '@/i18n/format';
import { useText } from '@/i18n/text';
import { Amount } from '@/ui/Amount';
import { Mark } from '@/ui/Mark';
import { Name } from '@/ui/Name';
import { Section } from '@/ui/Section';
import { SkeletonRow } from '@/ui/Skeleton';
import { texts, label } from './texts';
import { mark } from './marks';
import { allocation, nativeValue } from './model';

const row =
  '-mx-3 flex min-h-[52px] items-center gap-3 rounded-control px-3 text-start hover:bg-hover focus-ring';
function Title({ name, value }: { name: string; value: number }) {
  return (
    <h2 className="flex h-7 items-center justify-between gap-3 font-semibold">
      {name}
      <Amount tone="muted" value={value} />
    </h2>
  );
}
export function Allocation({
  worth,
  onEdit,
}: {
  worth: NetWorth;
  onEdit: (loan: Liability) => void;
}) {
  const t = useText(texts);
  const groups = allocation(worth);
  const total = groups.reduce((sum, g) => sum + g.value, 0);
  const accounts = useSuspenseQuery(accountQueries.all()).data;
  const share = (value: number) =>
    worth.assetsTotal + worth.banksTotal > 0 ? (
      <span className="text-muted tabular-nums" dir="ltr">
        {((value / (worth.assetsTotal + worth.banksTotal)) * 100).toFixed(1)}%
      </span>
    ) : null;
  return (
    <div id="chart-networth-allocation" className="mt-9">
      {groups.length > 0 && (
        <ul aria-label={t.split} className="flex h-24 gap-1.5">
          {groups.map(({ type, value }) => {
            const name = label(t.types, type);
            const percent = ((value / total) * 100).toFixed(1) + '%';
            const title = `${name} · ${percent} · ${formatAmountParts(value, 'ILS').text}`;
            return (
              <li
                key={type}
                data-allocation={name}
                title={title}
                aria-label={title}
                style={{ '--k': mark(type).color, flexGrow: value } as CSSProperties}
                className="@container relative tile min-w-12 basis-0 overflow-hidden rounded-small text-[oklch(from_var(--k)_var(--tile-ink-l)_min(c,var(--tile-ink-c))_h)]"
              >
                <div className="grid h-full grid-cols-1 content-center justify-items-center gap-0.5 @[88px]:content-start @[88px]:justify-items-start @[88px]:p-3">
                  <Name className="hidden max-w-full font-semibold @[88px]:flex">{name}</Name>
                  <span className="hidden @[88px]:block" dir="ltr">
                    {percent}
                  </span>
                  <Mark
                    {...mark(type)}
                    className="@[88px]:absolute @[88px]:end-2 @[88px]:bottom-2"
                    size={28}
                  />
                </div>
              </li>
            );
          })}
        </ul>
      )}
      <div className="mt-6 grid grid-cols-1 gap-x-9 gap-y-6 min-[1050px]:grid-cols-2">
        {worth.banks.length > 0 && (
          <section>
            <Title name={t.types.bank} value={worth.banksTotal} />
            {worth.banks.map((bank) => (
              <div key={bank.id} className={row} data-bank="">
                <InstitutionMark
                  companyId={accounts.find((a) => a.id === bank.id)?.companyId ?? bank.name}
                  size={32}
                />
                <Name className="grow">{bank.name}</Name>
                {share(bank.balanceIls)}
                <Amount className="min-w-28 justify-end" value={bank.balanceIls} />
              </div>
            ))}
          </section>
        )}
        <Section loading={<SkeletonRow />}>
          <Assets worth={worth} share={share} />
        </Section>
        {worth.liabilities.length > 0 && (
          <Section loading={<SkeletonRow />}>
            <Loans total={worth.liabilitiesTotal} onEdit={onEdit} />
          </Section>
        )}
      </div>
    </div>
  );
}

function Assets({ worth, share }: { worth: NetWorth; share: (value: number) => React.ReactNode }) {
  const t = useText(texts);
  const assets = useSuspenseQuery(assetQueries.list()).data;
  return Array.from(new Set(assets.map((a) => a.type)), (type) => {
    const group = assets.filter((a) => a.type === type);
    return (
      <section key={type}>
        <Title
          name={label(t.types, type)}
          value={group.reduce((sum, a) => sum + a.totalValueIls, 0)}
        />
        {group.map((asset) => {
          const native = asset.currency === 'ILS' ? null : nativeValue(asset, worth.exchangeRates);
          return (
            <Link
              key={asset.id}
              className={row}
              data-asset=""
              to="/net-worth/assets/$id"
              params={{ id: String(asset.id) }}
            >
              <Mark {...mark(type)} size={32} />
              <div className="min-w-0 grow">
                <Name title={asset.name} className="font-[550]">
                  {asset.name}
                </Name>
                <Name className="text-small text-muted">{asset.institution}</Name>
              </div>
              {asset.liquidity !== 'liquid' && (
                <span className="rounded-full bg-fill px-2 py-0.5 text-micro">
                  {label(t.types, asset.liquidity)}
                </span>
              )}
              {share(asset.totalValueIls)}
              <div className="min-w-28 text-end">
                {native !== null && (
                  <div>
                    <Amount value={native} currency={asset.currency} />
                  </div>
                )}
                <Amount value={asset.totalValueIls} tone={native === null ? 'default' : 'muted'} />
              </div>
            </Link>
          );
        })}
      </section>
    );
  });
}

function Loans({ total, onEdit }: { total: number; onEdit: (loan: Liability) => void }) {
  const t = useText(texts);
  const format = useFormat();
  const loans = useSuspenseQuery(liabilityQueries.list()).data;
  return (
    <section>
      <Title name={t.liabilities} value={-total} />
      {loans.map((loan) => {
        const percent = Math.max(
          0,
          Math.min(100, Math.round((1 - loan.currentBalance / loan.originalAmount) * 100)),
        );
        return (
          <button
            key={loan.id}
            data-loan=""
            className={row + ' w-[calc(100%+24px)] py-2'}
            onClick={() => onEdit(loan)}
          >
            <Mark {...mark(loan.type)} size={32} />
            <div className="min-w-0 grow">
              <Name>{loan.name}</Name>
              <div className="text-small text-muted">
                {label(t.types, loan.type)}{' '}
                {loan.interestRate != null && ` · ${loan.interestRate}%`}{' '}
                {loan.startDate && ` · ${t.started} ${format.month(loan.startDate.slice(0, 7))}`}
              </div>
            </div>
            <div className="text-small text-muted">
              {percent}% {t.paid}
              <div className="mt-1 h-1 rounded-full bg-fill">
                <div className="h-full rounded-full bg-muted" style={{ width: `${percent}%` }} />
              </div>
            </div>
            <div className="min-w-28 text-end">
              <Amount tone="muted" value={-loan.currentBalanceIls} />
              <div>
                <Amount
                  tone="muted"
                  size="small"
                  value={loan.originalAmount}
                  currency={loan.currency}
                />
              </div>
            </div>
          </button>
        );
      })}
    </section>
  );
}
