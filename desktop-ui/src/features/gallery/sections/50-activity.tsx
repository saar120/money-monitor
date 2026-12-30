import { Check, EyeOff, MoreHorizontal, Sparkles, StickyNote } from 'lucide-react';
import { useState } from 'react';
import { MerchantMark } from '@/domain/MerchantMark';
import { cn } from '@/lib/cn';
import { Amount } from '@/ui/Amount';
import { Button } from '@/ui/Button';
import { Chip } from '@/ui/Chip';
import { InkBar, InkBarButton } from '@/ui/InkBar';
import { Name } from '@/ui/Name';
import { PageLight } from '@/ui/PageLight';
import { SavedMark } from '@/ui/SavedMark';
import { Skeleton } from '@/ui/Skeleton';
import { Strip } from '@/ui/Strip';

export const title = 'Activity rows, day groups, selection bar, and details object';

interface DemoRow {
  id: number;
  name: string;
  category: string;
  categorySlug: string;
  color: string;
  owner: string;
  amount: number;
  currency: string;
  pending?: boolean;
  needsReview?: boolean;
  hasNote?: boolean;
  ignored?: boolean;
  installment?: string;
}

const demoGroups: {
  label: string;
  sums: { currency: string; amount: number }[];
  rows: DemoRow[];
}[] = [
  {
    label: 'Today',
    sums: [{ currency: 'ILS', amount: -436.5 }],
    rows: [
      {
        id: 1,
        name: 'שופרסל דיל רמת אביב',
        category: 'Groceries',
        categorySlug: 'groceries',
        color: '#22b573',
        owner: 'Together',
        amount: -412.6,
        currency: 'ILS',
      },
      {
        id: 2,
        name: 'Spotify',
        category: 'Subscriptions',
        categorySlug: 'subscriptions',
        color: '#6d5ef5',
        owner: 'Noa',
        amount: -23.9,
        currency: 'ILS',
      },
      {
        id: 3,
        name: 'קפה לנדוור',
        category: 'Cafe & Bar',
        categorySlug: 'cafe',
        color: '#b47448',
        owner: 'Noa',
        amount: -86,
        currency: 'ILS',
        pending: true,
      },
    ],
  },
  {
    label: 'Yesterday',
    sums: [
      { currency: 'ILS', amount: 41.4 },
      { currency: 'USD', amount: -61.4 },
    ],
    rows: [
      {
        id: 4,
        name: 'Wolt',
        category: 'Dining',
        categorySlug: 'dining',
        color: '#ff7a45',
        owner: 'Together',
        amount: -148.5,
        currency: 'ILS',
        needsReview: true,
        hasNote: true,
      },
      {
        id: 5,
        name: 'Amazon',
        category: 'Shopping',
        categorySlug: 'shopping',
        color: '#f2528d',
        owner: 'Daniel',
        amount: -61.4,
        currency: 'USD',
        installment: '2 of 6',
      },
      {
        id: 6,
        name: 'Internal transfer',
        category: 'Transfer',
        categorySlug: 'transfer',
        color: '#8a9099',
        owner: 'Together',
        amount: -500,
        currency: 'ILS',
        ignored: true,
      },
      {
        id: 7,
        name: 'Zara refund',
        category: 'Shopping',
        categorySlug: 'shopping',
        color: '#f2528d',
        owner: 'Noa',
        amount: 189.9,
        currency: 'ILS',
      },
    ],
  },
];

const sixMonths = [
  { label: 'Jul', height: 24, current: false },
  { label: 'Aug', height: 14, current: false },
  { label: 'Sep', height: 48, current: false },
  { label: 'Oct', height: 22, current: false },
  { label: 'Nov', height: 34, current: false },
  { label: 'Dec', height: 20, current: true },
];

export default function ActivityGallerySection() {
  const [openId, setOpenId] = useState<number>(4);
  const [selected, setSelected] = useState<ReadonlySet<number>>(() => new Set([1, 2]));
  const [savedVersion, setSavedVersion] = useState(0);

  function toggle(id: number) {
    const next = new Set(selected);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setSelected(next);
  }

  return (
    <div className="grid gap-8">
      <div className="flex flex-wrap items-center gap-2">
        <Chip label="Category" value="Dining" onRemove={() => {}} />
        <Chip label="Dates" value="Dec 1 – Dec 16, 2026" onRemove={() => {}} />
        <Chip
          label="2 to review"
          icon={<span aria-hidden className="size-1.5 rounded-full bg-warning" />}
          pressed
        />
        <Button variant="secondary" onClick={() => setSavedVersion((v) => v + 1)}>
          Flash saved check
        </Button>
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_344px]">
        <div className="@container rounded-object bg-canvas p-6 shadow-panel">
          <div className="mb-3 grid gap-2">
            <Strip
              tone="critical"
              role="alert"
              action={
                <div className="flex gap-1.5">
                  <Button variant="secondary">Retry</Button>
                  <Button variant="quiet">Discard</Button>
                </div>
              }
            >
              <bdi className="font-semibold">Wolt</bdi>{' '}
              <span>Changed on another device. Try again to add your change.</span>
            </Strip>
          </div>

          {demoGroups.map((group, index) => (
            <section key={group.label} className={index > 0 ? 'mt-5' : ''}>
              <div className="flex h-8 items-baseline justify-between gap-4">
                <h3 className="text-body font-semibold text-ink">{group.label}</h3>
                <div
                  dir="ltr"
                  className="me-10 flex items-baseline gap-3 text-small text-ghost tabular-nums"
                >
                  {group.sums.map(({ currency, amount }) => (
                    <Amount
                      key={currency}
                      value={amount}
                      currency={currency}
                      size="small"
                      sign="always"
                      tone="muted"
                    />
                  ))}
                </div>
              </div>
              <ul>
                {group.rows.map((row) => {
                  const isSelected = selected.has(row.id);
                  const isOpen = row.id === openId;
                  return (
                    <li
                      key={row.id}
                      className={cn(
                        'group/row -mx-3 flex min-h-11 items-center gap-3 rounded-control px-3',
                        isOpen ? 'bg-selected' : isSelected ? 'bg-selected/60' : 'row-hover',
                        row.ignored && 'opacity-55',
                      )}
                    >
                      <div className="relative grid size-7 shrink-0 place-items-center">
                        <div
                          className={
                            selected.size > 0 || isSelected
                              ? 'opacity-0'
                              : 'group-hover/row:opacity-0'
                          }
                        >
                          <MerchantMark
                            description={row.name}
                            category={row.categorySlug}
                            categoryColor={row.color}
                            size={28}
                          />
                        </div>
                        <button
                          type="button"
                          aria-label={`Select ${row.name}`}
                          onClick={() => toggle(row.id)}
                          className={cn(
                            'absolute inset-0 grid place-items-center',
                            selected.size > 0 || isSelected
                              ? 'opacity-100'
                              : 'opacity-0 group-hover/row:opacity-100',
                          )}
                        >
                          <span
                            className={cn(
                              'grid size-4 place-items-center rounded-small',
                              isSelected
                                ? 'bg-accent text-on-accent'
                                : 'bg-fill shadow-[inset_0_0_0_1px_var(--line)]',
                            )}
                          >
                            {isSelected && <Check size={11} strokeWidth={2.75} />}
                          </span>
                        </button>
                      </div>

                      <button
                        type="button"
                        onClick={() => setOpenId(row.id)}
                        className="flex min-h-11 min-w-0 grow items-center gap-2 text-start"
                      >
                        <Name className="font-medium text-ink">{row.name}</Name>
                        {row.needsReview && (
                          <span className="size-1.5 shrink-0 rounded-full bg-warning" />
                        )}
                        {row.pending && (
                          <span className="shrink-0 text-small text-faint">Pending</span>
                        )}
                        {row.installment && (
                          <span className="shrink-0 text-small text-faint">{row.installment}</span>
                        )}
                        {row.hasNote && <StickyNote size={13} className="shrink-0 text-muted" />}
                        {row.ignored && <EyeOff size={13} className="shrink-0 text-muted" />}
                      </button>

                      <span className="w-[136px] shrink-0 truncate text-body text-muted @max-[460px]:hidden">
                        {row.category}
                      </span>
                      <span className="w-[104px] shrink-0 truncate text-body text-muted @max-[600px]:hidden">
                        {row.owner}
                      </span>
                      <span className="flex w-[116px] shrink-0 justify-end">
                        <Amount
                          value={row.amount}
                          currency={row.currency}
                          size="body"
                          sign="always"
                          tone={row.amount > 0 ? 'positive' : 'default'}
                        />
                      </span>
                      <span className="flex w-7 shrink-0 justify-end text-muted opacity-0 group-hover/row:opacity-100">
                        <MoreHorizontal size={15} />
                      </span>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}

          <InkBar
            open={selected.size > 0}
            placement="inline"
            className="mx-auto mt-5"
            label={`${selected.size} selected`}
            onClose={() => setSelected(new Set())}
          >
            <InkBarButton>Set category</InkBarButton>
            <InkBarButton variant="primary">
              <Sparkles size={13} aria-hidden />
              <span>Categorize with AI</span>
            </InkBarButton>
          </InkBar>
        </div>

        {/* Details object preview */}
        <div className="relative flex flex-col overflow-hidden rounded-object bg-raised p-5 shadow-object">
          <PageLight first="#ff7a45" className="h-[180px]" />
          <div className="relative z-1 grid gap-4">
            <MerchantMark
              description="Wolt"
              category="dining"
              categoryColor="#ff7a45"
              size={52}
              sticker
              surface="raised"
            />
            <Amount value={-148.5} currency="ILS" size="lg" sign="always" />
            <div>
              <div className="text-title font-semibold text-ink">Wolt</div>
              <div className="text-small text-muted">Wednesday 16 December</div>
            </div>
            <Strip
              tone="warning"
              icon={<Sparkles size={14} aria-hidden />}
              className="min-h-10 rounded-control px-3 py-2 text-small font-[550]"
            >
              Check the category
            </Strip>
            <div className="flex items-center justify-between text-body">
              <span className="text-muted">Category</span>
              <span className="inline-flex items-center gap-2 font-[550] text-ink">
                <span className="size-2 rounded-full bg-[#ff7a45]" />
                Dining
                <SavedMark shown={savedVersion > 0} version={savedVersion} />
              </span>
            </div>
            <div className="border-t border-line pt-3">
              <div className="mb-2 text-body font-semibold text-ink">Wolt</div>
              <div dir="ltr" className="grid grid-cols-6 items-end gap-2">
                {sixMonths.map((bar) => (
                  <div key={bar.label} className="flex flex-col items-center gap-1.5">
                    <div className="flex h-[52px] w-full items-end">
                      <div
                        style={{
                          height: `${bar.height}px`,
                          backgroundColor: bar.current ? '#ff7a45' : undefined,
                        }}
                        className={cn('w-full rounded-[7px]', !bar.current && 'bg-fill')}
                      />
                    </div>
                    <span className={cn('text-micro', bar.current ? 'text-ink' : 'text-faint')}>
                      {bar.label}
                    </span>
                  </div>
                ))}
              </div>
            </div>
            <Button variant="primary" size="lg" className="w-full">
              Looks right
            </Button>
          </div>
        </div>
      </div>

      <div className="rounded-object bg-canvas p-6 shadow-panel">
        <div className="mb-3 text-small font-semibold text-muted">Loading skeleton</div>
        <div className="grid gap-2">
          {Array.from({ length: 4 }, (_, index) => (
            <div key={index} className="flex h-11 items-center gap-3">
              <Skeleton rounded="control" className="size-7 shrink-0" />
              <Skeleton rounded="small" className="h-3.5 w-36" />
              <Skeleton rounded="small" className="ms-auto h-3.5 w-20" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
