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

export function Changes({
  items,
  excluded,
}: {
  items: NetWorthChangeItem[];
  excluded: Set<number>;
}) {
  const t = useText(texts);
  const [expanded, setExpanded] = useState(false);
  const { visible, count, other, total } = changeRows(items, excluded, expanded);
  const accounts = useSuspenseQuery(accountQueries.all()).data;
  const rows = visible.map((row) => ({
    ...row,
    bank: row.kind === 'account' ? accounts.find((a) => a.id === row.id)?.companyId : undefined,
    key: `${row.kind}-${row.id}`,
    detail: row.kind === 'liability' ? t.loanStarted : row.added ? t.added : '',
  }));
  if (count)
    rows.push({
      kind: 'asset',
      id: -1,
      key: 'other',
      bank: undefined,
      name: `${t.other} (${count})`,
      type: 'other',
      change: other,
      detail: '',
      added: false,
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
      {rows.map(({ key, name, type, bank, change, detail }) => {
        const style = mark(type);
        const color = bank ? institutionColor(bank) : style.color;
        return (
          <div
            key={key}
            className="grid h-11 grid-cols-[30px_minmax(100px,16%)_1fr_minmax(120px,auto)] items-center gap-3"
            data-change=""
          >
            {bank ? <InstitutionMark companyId={bank} size={30} /> : <Mark {...style} size={30} />}
            <div className="min-w-0">
              {key === 'other' ? (
                <Button variant="quiet" onClick={() => setExpanded(true)}>
                  {name}
                </Button>
              ) : (
                <Name title={name}>{name}</Name>
              )}
              {detail && <div className="text-small text-muted">{detail}</div>}
            </div>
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
    </section>
  );
}
