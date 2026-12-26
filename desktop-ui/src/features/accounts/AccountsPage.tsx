import { useQuery, useSuspenseQuery } from '@tanstack/react-query';
import { getRouteApi } from '@tanstack/react-router';
import { Plus, WalletCards } from 'lucide-react';
import { useState, useSyncExternalStore } from 'react';
import { accountQueries } from '@/api/accounts';
import { memberQueries } from '@/api/members';
import { syncQueries } from '@/api/sync';
import { institutionColor } from '@/domain/institution-color';
import { useFormat } from '@/i18n/format';
import { useText } from '@/i18n/text';
import { Amount } from '@/ui/Amount';
import { Button } from '@/ui/Button';
import { Drawer } from '@/ui/Drawer';
import { EmptyState } from '@/ui/EmptyState';
import { Page } from '@/ui/Page';
import { Section } from '@/ui/Section';
import { Skeleton } from '@/ui/Skeleton';
import { useEscape } from '@/ui/use-escape';
import { AccountDetails } from './AccountDetails';
import { Connect } from './Connect';
import { EditAccount } from './EditAccount';
import { initialDraft, type Draft } from './edit-account';
import { wallet } from './model';
import { texts } from './texts';
import { Wallet } from './Wallet';

const route = getRouteApi('/accounts/');
const wide = window.matchMedia('(min-width: 1120px)');
function subscribe(listener: () => void) {
  wide.addEventListener('change', listener);
  return () => wide.removeEventListener('change', listener);
}
export function AccountsPending() {
  const t = useText(texts);
  return (
    <Page title={t.title}>
      <Skeleton className="h-24 w-72" />
      <div className="mt-9 flex gap-14">
        <Skeleton className="h-[360px] w-[372px]" />
        <Skeleton className="h-52 grow" />
      </div>
    </Page>
  );
}
export function AccountsPage() {
  const t = useText(texts);
  const { data: accounts } = useQuery(accountQueries.all());
  const active = accounts?.filter((a) => a.isActive);
  const navigate = route.useNavigate();
  const add = () => void navigate({ search: (prev) => ({ ...prev, add: 1 }), replace: true });
  const action = (
    <Button variant="primary" onClick={add}>
      <Plus size={16} />
      {t.add}
    </Button>
  );
  return (
    <Page
      title={accounts?.length ? `${t.title} · ${accounts.length}` : t.title}
      toolbar={accounts?.length ? action : null}
      light={{
        first: active?.[0] && institutionColor(active[0].companyId),
        second: active?.[1] && institutionColor(active[1].companyId),
      }}
    >
      <Section>
        <Content action={action} />
      </Section>
    </Page>
  );
}
function Content({ action }: { action: React.ReactNode }) {
  const t = useText(texts);
  const format = useFormat();
  const { data: accounts } = useSuspenseQuery(accountQueries.all());
  const { data: members } = useSuspenseQuery(memberQueries.all());
  const { data: live } = useQuery(syncQueries.live());
  const { bank, payment, banks, cards, off } = wallet(accounts);
  const search = route.useSearch();
  const navigate = route.useNavigate();
  const desktop = useSyncExternalStore(subscribe, () => wide.matches);
  const [drafts, setDrafts] = useState<Record<number, Draft | undefined>>({});
  const [locked, lock] = useState(false);
  const [closed, setClosed] = useState(false);
  const [instant, setInstant] = useState(true);
  const selected =
    accounts.find((a) => a.id === search.account) ??
    (desktop && !closed && search.account === undefined
      ? (banks[0] ?? cards[0] ?? off[0])
      : undefined);
  function choose(id: number | undefined, keyboard = true) {
    if (live.active || locked) return;
    setInstant(keyboard);
    setClosed(!id);
    void navigate({ search: { account: id }, replace: true });
  }
  useEscape(() => {
    if (desktop && !search.add && !document.querySelector('[role=dialog],[role=alertdialog]'))
      choose(undefined);
  });
  const draft = selected && drafts[selected.id];
  function setDraft(value?: Draft) {
    if (selected) setDrafts((current) => ({ ...current, [selected.id]: value }));
  }
  const details =
    selected &&
    (draft ? (
      <EditAccount
        key={selected.id}
        draft={{
          ...draft,
          account: {
            ...draft.account,
            accountNumber: selected.accountNumber,
            lastScrapedAt: selected.lastScrapedAt,
          },
        }}
        set={setDraft}
        members={members}
        lock={lock}
        locked={locked || !!live.active}
        finish={(deleted) => {
          setDraft();
          if (deleted) {
            setClosed(true);
            void navigate({ search: {}, replace: true });
          }
        }}
      />
    ) : (
      <AccountDetails
        key={selected.id}
        account={selected}
        edit={() => setDraft(initialDraft(selected))}
      />
    ));
  return (
    <>
      {search.add === 1 && (
        <Connect
          open
          members={members}
          close={() => void navigate({ search: { account: search.account }, replace: true })}
          saved={(id) => {
            setClosed(false);
            void navigate({ search: { account: id }, replace: true });
          }}
        />
      )}
      {Object.values(drafts).map(
        (d) =>
          d &&
          accounts.some((a) => a.id === d.account.id) &&
          d.account.id !== selected?.id && (
            <div
              className="mb-3 flex items-center gap-3"
              key={d.account.id}
              role={d.error ? 'alert' : 'status'}
            >
              <bdi>{d.fields.displayName}</bdi>
              {d.error || t.dirty}
              <Button onClick={() => choose(d.account.id)}>{t.resume}</Button>
            </div>
          ),
      )}
      {!accounts.length ? (
        <EmptyState title={t.empty} icon={<WalletCards />} action={action} />
      ) : (
        <>
          <div className="mb-9 flex flex-wrap items-end justify-between gap-4 text-muted">
            {bank !== null && (
              <div>
                <div className="font-medium">{t.bank}</div>
                <Amount className="-ms-[3px]" size="hero" value={bank} />
                {payment && (
                  <div className="mt-1">
                    <Amount value={bank + payment.amount} decimals={0} /> {t.after}
                  </div>
                )}
              </div>
            )}
            {payment && (
              <div className="flex gap-9 pb-1">
                <div>
                  <div>{t.cards}</div>
                  <Amount
                    size="sm"
                    value={payment.amount}
                    sign="always"
                    tone={payment.amount > 0 ? 'positive' : 'default'}
                  />
                </div>
                <div>
                  <div>{payment.amount > 0 ? t.refund : t.next}</div>
                  <div className="text-figure-sm text-ink">{format.longDate(payment.date)}</div>
                </div>
              </div>
            )}
          </div>
          <div className="grid grid-cols-1 items-start gap-7 min-[1120px]:grid-cols-[min(40%,372px)_minmax(0,1fr)] min-[1180px]:gap-14">
            <Wallet
              accounts={accounts}
              members={members}
              selected={desktop ? selected?.id : undefined}
              choose={choose}
              locked={locked || !!live.active}
              instant={instant}
            />
            {desktop ? (
              details
            ) : (
              <Drawer
                title={t.title}
                open={!!selected}
                onOpenChange={(v) => {
                  if (!v) choose(undefined);
                }}
                width="lg"
              >
                {details}
              </Drawer>
            )}
          </div>
        </>
      )}
    </>
  );
}
