import { useSuspenseQuery } from '@tanstack/react-query';
import { useState, type CSSProperties } from 'react';
import { accountQueries } from '@/api/accounts';
import type { NetWorthChangeItem } from '@/api/net-worth';
import { InstitutionMark } from '@/domain/InstitutionMark';
import { institutionColor } from '@/domain/institution-color';
import { useText } from '@/i18n/text';
import { Amount } from '@/ui/Amount';
import { Mark } from '@/ui/Mark';
import { Name } from '@/ui/Name';
import { Button } from '@/ui/Button';
import { texts } from './texts';
import { mark } from './marks';
import { changeRows } from './model';

const rowClass =
  'grid h-11 grid-cols-[30px_minmax(100px,16%)_1fr_minmax(120px,auto)] items-center gap-3';

function RowName({
  name,
  type,
  bank,
  detail,
  expand,
}: {
  name: string;
  type: string;
  bank?: string;
  detail?: string;
  expand?: () => void;
}) {
  return (
    <>
      {bank ? <InstitutionMark companyId={bank} size={30} /> : <Mark {...mark(type)} size={30} />}
      <div className="min-w-0">
        {expand ? (
          <Button variant="quiet" onClick={expand}>
            {name}
          </Button>
        ) : (
          <Name title={name}>{name}</Name>
        )}
        {detail && <div className="text-small text-muted">{detail}</div>}
      </div>
    </>
  );
}

export function Changes({
  items,
  excluded,
}: {
  items: NetWorthChangeItem[];
  excluded: Set<number>;
}) {
  const t = useText(texts);
  const [expanded, setExpanded] = useState(false);
  const { visible, count, other, total, added, addedTotal } = changeRows(items, excluded, expanded);
  const accounts = useSuspenseQuery(accountQueries.all()).data;
  const withBank = (row: NetWorthChangeItem) => ({
    ...row,
    bank: row.kind === 'account' ? accounts.find((a) => a.id === row.id)?.companyId : undefined,
    key: `${row.kind}-${row.id}`,
  });
  const rows = visible.map(withBank);
  if (count)
    rows.push({
      kind: 'asset',
      id: -1,
      key: 'other',
      bank: undefined,
      name: `${t.other} (${count})`,
      type: 'other',
      change: other,
      added: 0,
    });
  const amounts = rows.map((row) => row.change);
  const plus = Math.max(0, ...amounts);
  const minus = -Math.min(0, ...amounts);
  const scale = 100 / (plus + minus || 1);
  const base = minus * scale;
  return (
    <section className="mt-5">
      <h2 className="flex h-7 items-center justify-between font-semibold">
        {t.moved}
        <Amount tone="muted" sign="always" value={total} />
      </h2>
      {!rows.length && <div className="text-muted">{t.noChange}</div>}
      {rows.map(({ key, name, type, bank, change }) => {
        const style = mark(type);
        const color = bank ? institutionColor(bank) : style.color;
        return (
          <div key={key} className={rowClass} data-change="">
            <RowName
              name={name}
              type={type}
              bank={bank}
              expand={key === 'other' ? () => setExpanded(true) : undefined}
            />
            <div className="relative h-2.5">
              <span
                className="absolute inset-y-0 rounded-full bg-[linear-gradient(180deg,color-mix(in_oklab,var(--k)_88%,white),var(--k)_70%)] transition-transform duration-220 ease-in-out motion-reduce:transition-none"
                style={
                  {
                    '--k': color,
                    insetInlineStart: `${base + Math.min(change, 0) * scale}%`,
                    width: `${Math.abs(change) * scale}%`,
                  } as CSSProperties
                }
              />
              <span
                className="absolute -inset-y-2.5 w-px bg-line"
                style={{ insetInlineStart: `${base}%` }}
              />
            </div>
            <Amount
              className="justify-self-end"
              sign="always"
              value={change}
              tone={change > 0 ? 'positive' : 'default'}
            />
          </div>
        );
      })}
      {expanded && (
        <Button variant="quiet" onClick={() => setExpanded(false)}>
          {t.less}
        </Button>
      )}
      {added.length > 0 && (
        <>
          <h2 className="mt-5 flex h-7 items-center justify-between font-semibold">
            {t.added}
            <Amount tone="muted" value={addedTotal} />
          </h2>
          {added.map(withBank).map((row) => (
            <div key={row.key} className={rowClass} data-added="">
              <RowName
                name={row.name}
                type={row.type}
                bank={row.bank}
                detail={row.kind === 'liability' ? t.loanStarted : undefined}
              />
              <Amount className="col-start-4 justify-self-end" value={row.added} />
            </div>
          ))}
        </>
      )}
    </section>
  );
}
