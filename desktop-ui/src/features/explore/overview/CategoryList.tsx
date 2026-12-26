import { Link } from '@tanstack/react-router';
import type { ExploreOverviewModel } from './model';
import { Undo2 } from 'lucide-react';
import { CategoryMark } from '@/domain/CategoryMark';
import { neutralColor } from '@/domain/colors';
import { formatAmountParts } from '@/i18n/format';
import { useText } from '@/i18n/text';
import { cn } from '@/lib/cn';
import { contextMenu } from '@/platform/context-menu';
import type { MonthAndOwner } from '@/lib/search-params';
import { Amount } from '@/ui/Amount';
import { ShareBar } from '@/ui/charts/ShareBar';
import { Mark } from '@/ui/Mark';
import { Name } from '@/ui/Name';
import { type ExploreCategoryRow } from './model';
import { exploreTexts } from './texts';
import { useCategoryMenu } from './use-category-menu';
const rowClass =
  '-mx-3 grid h-11 grid-cols-[30px_minmax(96px,1.2fr)_minmax(64px,1fr)_44px_84px_104px] items-center gap-3 rounded-control px-3 max-[640px]:grid-cols-[30px_1fr_auto]';

interface CategoryRowProps {
  row: ExploreCategoryRow;
  max: number;
  search: MonthAndOwner;
}

function CategoryRow({ row, max, search }: CategoryRowProps) {
  const { amount, change } = row;
  const changed = change !== null && Math.abs(change) >= 1;
  return (
    <Link
      role="listitem"
      data-category={row.label}
      data-amount={-amount}
      data-series={row.id}
      to="/explore/category/$name"
      params={{ name: row.id }}
      search={search}
      className={cn(rowClass, 'row-hover focus-ring')}
    >
      <CategoryMark category={row.id} label={row.label} color={row.color} size={30} />
      <Name className="text-body font-medium text-ink">{row.label}</Name>
      <span className="max-[640px]:hidden">
        {amount > 0 && <ShareBar value={amount} max={max} color={row.color} height={6} />}
      </span>
      <span className="text-end text-small tabular-nums text-muted max-[640px]:hidden">
        {amount > 0 && <Share value={row.share} />}
      </span>
      <span
        dir="ltr"
        className={cn(
          'text-end text-small font-medium whitespace-nowrap tabular-nums max-[640px]:hidden',
          changed && change < 0 ? 'text-positive' : 'text-muted',
        )}
      >
        {changed && formatAmountParts(change, 'ILS', { sign: 'always', decimals: 0 }).text}
      </span>
      <span className="text-end">
        <Amount
          value={Math.abs(amount)}
          currency="ILS"
          size="body"
          sign={amount < 0 ? 'always' : 'never'}
          tone={amount < 0 ? 'positive' : 'default'}
        />
      </span>
    </Link>
  );
}

function Share({ value }: { value: number }) {
  return <bdi dir="ltr">{value > 0 ? `${value}%` : '<1%'}</bdi>;
}

export function CategoryList({
  model,
  owner,
  highlight,
}: {
  model: ExploreOverviewModel;
  owner?: string;
  highlight?: (id: string | null) => void;
}) {
  const text = useText(exploreTexts);
  const month = model.month;
  const categoryMenu = useCategoryMenu(month, owner);
  const onContextMenu = contextMenu((target) => {
    const id = target.closest<HTMLElement>('a[data-series]')?.dataset.series;
    const row = model.categories.find((item) => item.id === id);
    return row ? categoryMenu(row.id, row.label) : [];
  });
  const spending = model.categories.filter(({ amount }) => amount > 0);
  // More came back than was spent: not part of the headline, so not among the rows that make it.
  const received = model.categories.filter(({ amount }) => amount < 0);
  const maxCategorySpent = spending[0]?.amount ?? 1;

  return (
    <section
      onContextMenu={onContextMenu}
      onPointerOver={(event) =>
        highlight?.(
          event.target instanceof Element
            ? (event.target.closest<HTMLElement>('[data-series]')?.dataset.series ?? null)
            : null,
        )
      }
      onPointerLeave={() => highlight?.(null)}
      id="explore-categories-list"
      aria-label={text.categoriesHeading}
    >
      <div className="mb-1 flex h-7 items-center justify-between gap-2">
        <h2 className="text-body font-semibold text-ink">{text.categoriesHeading}</h2>
        <Link
          to="/categories"
          className="focus-ring rounded-small text-small font-medium text-muted hover:text-ink"
        >
          {text.editCategories}
        </Link>
      </div>

      {spending.length === 0 && model.refunded === 0 ? (
        <p className="py-6 text-body text-muted">{text.noSpendingMonth}</p>
      ) : (
        <div role="list" className="grid grid-cols-1">
          {spending.map((row) => (
            <CategoryRow key={row.id} row={row} max={maxCategorySpent} search={{ month, owner }} />
          ))}
          {model.refunded > 0 && (
            <div
              role="listitem"
              data-explore-refunded=""
              data-series="__refunded__"
              className={rowClass}
            >
              <Mark color={neutralColor} icon={Undo2} size={30} />
              <Name className="text-body font-medium text-ink">{text.refunded}</Name>
              <span className="max-[640px]:hidden">
                <ShareBar
                  value={model.refunded}
                  max={maxCategorySpent}
                  color={neutralColor}
                  height={6}
                />
              </span>
              <span className="text-end text-small tabular-nums text-muted max-[640px]:hidden">
                <Share value={model.refundedShare} />
              </span>
              <span className="max-[640px]:hidden" />
              <span className="text-end">
                <Amount value={model.refunded} currency="ILS" size="body" sign="never" />
              </span>
            </div>
          )}
        </div>
      )}

      {received.length > 0 && (
        <>
          <h3 className="mt-5 mb-1 text-small font-medium text-muted">{text.netReceived}</h3>
          <div role="list" className="grid grid-cols-1">
            {received.map((row) => (
              <CategoryRow
                key={row.id}
                row={row}
                max={maxCategorySpent}
                search={{ month, owner }}
              />
            ))}
          </div>
        </>
      )}
    </section>
  );
}
