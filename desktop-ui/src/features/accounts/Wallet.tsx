import { CreditCard, Landmark, Clock } from 'lucide-react';
import { useState, useEffect, type CSSProperties, type MouseEvent } from 'react';
import type { Account } from '@/api/accounts';
import type { Member } from '@/api/members';
import { institutionColor } from '@/domain/institution-color';
import { syncedAgo, syncedTexts } from '@/domain/synced';
import { useText } from '@/i18n/text';
import { Amount } from '@/ui/Amount';
import { Name } from '@/ui/Name';
import { settleEasing } from '@/ui/RollingAmount';
import { masked, wallet } from './model';
import { texts } from './texts';
import './wallet.css';

export function Wallet({
  accounts,
  members,
  selected,
  choose,
  menu,
  locked,
  instant,
}: {
  accounts: Account[];
  members: Member[];
  selected?: number;
  choose: (id: number, instant: boolean) => void;
  menu: (account: Account) => (event: MouseEvent) => void;
  locked: boolean;
  instant: boolean;
}) {
  const t = useText(texts);
  const { banks, cards, off } = wallet(accounts);
  const relative = useText(syncedTexts);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60000);
    return () => clearInterval(timer);
  }, []);
  const groups = [
    { rows: banks, label: t.banks },
    { rows: cards, label: t.credit },
    { rows: off, label: t.off },
  ].filter((g) => g.rows.length);
  const all = groups.flatMap((g) => g.rows);
  const open = all.findIndex((a) => a.id === selected);
  return (
    <div
      className="max-h-[max(300px,calc(100dvh-260px))] overflow-y-auto overscroll-contain"
      data-wallet=""
      data-instant={instant || undefined}
      style={{ '--settle': settleEasing } as CSSProperties}
    >
      <div
        className="relative overflow-clip"
        style={{ height: 58 * all.length + 14 * (groups.length - 1) + (open >= 0 ? 146 : 0) }}
      >
        {groups.map(({ rows, label }, group) => (
          <div
            key={label}
            role="group"
            aria-label={label}
            className={rows === off ? 'opacity-50' : ''}
          >
            {rows.map((a) => {
              const index = all.indexOf(a);
              const active = open === index;
              const bank = a.accountType === 'bank';
              const Icon = bank ? Landmark : CreditCard;
              const value = bank ? a.balance : a.nextCharge ? -a.nextCharge.amount : null;
              const number = masked(a.accountNumber);
              const minutes = a.lastScrapedAt
                ? Math.max(0, Math.floor((now - Date.parse(a.lastScrapedAt)) / 60000))
                : null;
              const synced = syncedAgo(a.lastScrapedAt, now, relative) ?? t.never;
              const stale =
                a.stalenessDays && (minutes === null || minutes >= 1440 * a.stalenessDays);
              return (
                <button
                  key={a.id}
                  type="button"
                  aria-current={active || undefined}
                  data-account={a.id}
                  data-type={a.accountType}
                  data-balance={bank ? a.balance : undefined}
                  className="wallet-card focus-ring-inset"
                  disabled={locked}
                  style={
                    {
                      '--k': a.isActive ? institutionColor(a.companyId) : 'var(--faint)',
                      transform: `translateY(${58 * index + 14 * group + (open >= 0 && index > open ? 146 : 0)}px)`,
                    } as CSSProperties
                  }
                  onClick={(e) => choose(a.id, e.detail === 0)}
                  onContextMenu={menu(a)}
                  onKeyDown={(e) => {
                    const next =
                      e.key === 'ArrowDown'
                        ? index + 1
                        : e.key === 'ArrowUp'
                          ? index - 1
                          : e.key === 'Home'
                            ? 0
                            : e.key === 'End'
                              ? all.length - 1
                              : null;
                    if (next === null) return;
                    e.preventDefault();
                    const target = all[next];
                    if (target) {
                      choose(target.id, true);
                      document
                        .querySelector<HTMLButtonElement>(`[data-account="${target.id}"]`)
                        ?.focus();
                    }
                  }}
                >
                  <span className="wallet-surface" />
                  <span className="absolute inset-x-0 top-0 flex h-[58px] items-center gap-3 px-4">
                    <span className="grid size-7 shrink-0 place-items-center rounded-[8px] bg-[color-mix(in_srgb,white_20%,transparent)]">
                      <Icon size={16} />
                    </span>
                    <Name className="grow text-[14px] font-semibold">{a.displayName}</Name>
                    {value != null ? (
                      <Amount
                        className={
                          'shrink-0 text-[15px] font-semibold ' +
                          (!bank && value > 0 ? 'rounded-small bg-canvas px-1.5' : '')
                        }
                        tone={!bank && value > 0 ? 'positive' : 'inherit'}
                        value={value}
                        sign={bank ? 'auto' : 'always'}
                      />
                    ) : (
                      <bdi dir="ltr">{bank ? '—' : number}</bdi>
                    )}
                  </span>
                  <span className="wallet-foot absolute inset-x-4 top-[158px] flex items-end justify-between gap-3 text-small">
                    <span className="grid min-w-0 grid-cols-1 gap-0.5">
                      <Name data-owner="">
                        {members.find((m) => m.id === a.memberId)?.name ?? t.unassigned}
                      </Name>
                      <bdi dir="ltr" className="font-semibold tracking-widest">
                        {number}
                      </bdi>
                    </span>
                    <time
                      className="flex shrink-0 items-center gap-1"
                      dateTime={a.lastScrapedAt ?? undefined}
                    >
                      {stale ? <Clock size={14} aria-label={t.stale} /> : null}
                      {synced}
                    </time>
                  </span>
                </button>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}
