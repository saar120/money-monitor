import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { lazy, Suspense, useState, type ReactElement } from 'react';
import { accountQueries, type Account } from '@/api/accounts';
import { categoryQueries, type Category } from '@/api/categories';
import { formatAmountParts } from '@/i18n/format';
import { useText } from '@/i18n/text';
import { cn } from '@/lib/cn';
import { useContextMenu, type ContextMenuEntry } from '@/platform/context-menu';
import { Name } from '@/ui/Name';
import { pinKey, type Pin } from './pins';
import type { ShellMarkProps } from './ShellMarks';
import { ShellMark } from './sidebar-data';
import { shellTexts } from './texts';

const LazyRailTooltip = lazy(() => import('./RailTooltip'));

export interface PinnedSectionProps {
  readonly pins: readonly Pin[];
  readonly isRail: boolean;
  readonly pathname: string;
  readonly onPointerNav: () => void;
  readonly onMove: (from: number, to: number) => void;
  readonly onRemove: (kind: Pin['kind'], id: string | number) => void;
}

/**
 * Pinned categories, merchants and accounts in the sidebar. Loaded lazily only when the user has
 * at least one pin so formatters, context menus and marks stay out of the first-load bundle.
 */
export default function PinnedSection({
  pins,
  isRail,
  pathname,
  onPointerNav,
  onMove,
  onRemove,
}: PinnedSectionProps) {
  const text = useText(shellTexts);
  const categoriesQuery = useQuery({ ...categoryQueries.all(), retryOnMount: false });
  const accountsQuery = useQuery({ ...accountQueries.all(), retryOnMount: false });
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [overIndex, setOverIndex] = useState<number | null>(null);

  const categoryBySlug = new Map<string, Category>(
    (categoriesQuery.data ?? []).map((cat) => [cat.name, cat]),
  );
  const accountById = new Map<number, Account>(
    (accountsQuery.data ?? []).map((acc) => [acc.id, acc]),
  );

  // A pin whose category or account was deleted disappears once that list has loaded.
  const visible = pins
    .map((pin, index) => ({ pin, index }))
    .filter(({ pin }) => {
      if (pin.kind === 'category' && categoriesQuery.isSuccess) {
        return categoryBySlug.has(pin.id);
      }
      if (pin.kind === 'account' && accountsQuery.isSuccess) {
        return accountById.has(pin.id);
      }
      return true;
    });

  if (visible.length === 0) return null;

  return (
    <div role="group" aria-label={text.pinned} className="mt-4 flex flex-col">
      {isRail ? (
        <div aria-hidden className="mx-2 mb-2 border-t border-line" />
      ) : (
        <p
          aria-hidden
          data-shell-dim=""
          className="flex h-6 items-center px-[10px] text-micro font-[550] text-faint"
        >
          {text.pinned}
        </p>
      )}

      {/* Eight rows fit without scrolling; more than eight scroll inside the section. */}
      <div className="flex max-h-[calc(8*var(--shell-nav-h)+14px)] flex-col gap-0.5 overflow-y-auto overscroll-contain">
        {visible.map(({ pin, index }, position) => (
          <PinnedRow
            key={pinKey(pin)}
            pin={pin}
            index={position}
            totalCount={visible.length}
            isRail={isRail}
            pathname={pathname}
            category={pin.kind === 'category' ? categoryBySlug.get(pin.id) : undefined}
            account={pin.kind === 'account' ? accountById.get(pin.id) : undefined}
            categoryBySlug={categoryBySlug}
            isDragging={dragIndex === index}
            isDropTarget={overIndex === index && dragIndex !== null && dragIndex !== index}
            onPointerNav={onPointerNav}
            onDragStart={() => setDragIndex(index)}
            onDragOver={() => {
              if (dragIndex !== null && dragIndex !== index) setOverIndex(index);
            }}
            onDrop={() => {
              if (dragIndex !== null && dragIndex !== index) onMove(dragIndex, index);
              setDragIndex(null);
              setOverIndex(null);
            }}
            onDragEnd={() => {
              setDragIndex(null);
              setOverIndex(null);
            }}
            onMoveUp={() => onMove(index, visible[position - 1]?.index ?? index)}
            onMoveDown={() => onMove(index, visible[position + 1]?.index ?? index)}
            onUnpin={() => onRemove(pin.kind, pin.id)}
          />
        ))}
      </div>
    </div>
  );
}

function PinnedRow({
  pin,
  index,
  totalCount,
  isRail,
  pathname,
  category,
  account,
  categoryBySlug,
  isDragging,
  isDropTarget,
  onPointerNav,
  onDragStart,
  onDragOver,
  onDrop,
  onDragEnd,
  onMoveUp,
  onMoveDown,
  onUnpin,
}: {
  pin: Pin;
  index: number;
  totalCount: number;
  isRail: boolean;
  pathname: string;
  category?: Category;
  account?: Account;
  categoryBySlug: ReadonlyMap<string, Category>;
  isDragging: boolean;
  isDropTarget: boolean;
  onPointerNav: () => void;
  onDragStart: () => void;
  onDragOver: () => void;
  onDrop: () => void;
  onDragEnd: () => void;
  onMoveUp: () => void;
  onMoveDown: () => void;
  onUnpin: () => void;
}) {
  const text = useText(shellTexts);

  const label =
    pin.kind === 'category'
      ? (category?.label ?? pin.label)
      : pin.kind === 'account'
        ? (account?.displayName ?? pin.label)
        : pin.label;

  const balanceText =
    pin.kind === 'account' && account?.balance != null
      ? formatAmountParts(account.balance, 'ILS', { decimals: 0 }).text
      : null;

  const ariaLabel = balanceText ? `${label}, ${balanceText}` : label;

  const menu = useContextMenu((): readonly ContextMenuEntry[] => [
    { label: text.moveUp, run: onMoveUp, disabled: index === 0 },
    { label: text.moveDown, run: onMoveDown, disabled: index >= totalCount - 1 },
    'separator',
    { label: text.unpin, run: onUnpin },
  ]);

  const markProps: ShellMarkProps =
    pin.kind === 'category'
      ? { kind: 'category', category: pin.id, label, color: category?.color ?? null }
      : pin.kind === 'account'
        ? {
            kind: 'institution',
            companyId: account?.companyId ?? '',
            type:
              account?.accountType === 'credit_card' || account?.accountType === 'bank'
                ? account.accountType
                : undefined,
          }
        : {
            kind: 'merchant',
            description: pin.id,
            category: pin.category ?? null,
            categoryColor: pin.category ? (categoryBySlug.get(pin.category)?.color ?? null) : null,
          };

  const active = pin.kind !== 'account' && matchesPin(pathname, pin.kind, pin.id);

  const rowClass = cn(
    'relative z-10 flex h-(--shell-nav-h) shrink-0 items-center rounded-item text-body focus-ring-inset',
    isRail ? 'justify-center px-0' : 'gap-[10px] px-[10px]',
    active
      ? 'font-[550] text-ink'
      : 'text-muted transition-colors duration-120 ease-out hover:bg-hover hover:text-ink hover:duration-0 motion-reduce:transition-none',
    isDragging && 'opacity-50',
    isDropTarget && 'shadow-[inset_0_2px_0_var(--control)]',
  );

  const dragProps = {
    draggable: true,
    onDragStart: (event: React.DragEvent) => {
      event.dataTransfer.effectAllowed = 'move';
      event.dataTransfer.setData('text/plain', pinKey(pin));
      onDragStart();
    },
    onDragOver: (event: React.DragEvent) => {
      event.preventDefault();
      event.dataTransfer.dropEffect = 'move';
      onDragOver();
    },
    onDrop: (event: React.DragEvent) => {
      event.preventDefault();
      onDrop();
    },
    onDragEnd,
    onContextMenu: menu.onContextMenu,
    onClick: (event: React.MouseEvent) => {
      if (event.detail !== 0) onPointerNav();
    },
    'aria-label': ariaLabel,
    className: rowClass,
  };

  const markPlace = <span aria-hidden className="size-5 shrink-0 rounded-[8px] bg-fill" />;
  const content = (
    <>
      <Suspense fallback={markPlace}>
        {pin.kind === 'account' && !account ? markPlace : <ShellMark {...markProps} />}
      </Suspense>
      {!isRail && (
        <>
          <Name data-shell-dim="" className="grow">
            {label}
          </Name>
          {balanceText && (
            <span
              dir="ltr"
              aria-hidden
              className="ms-auto shrink-0 text-small font-[450] text-faint tabular-nums"
            >
              {balanceText}
            </span>
          )}
        </>
      )}
    </>
  );

  const linkEl: ReactElement =
    pin.kind === 'category' ? (
      <Link to="/explore/category/$name" params={{ name: pin.id }} {...dragProps}>
        {content}
      </Link>
    ) : pin.kind === 'merchant' ? (
      <Link to="/explore/merchant/$name" params={{ name: pin.id }} {...dragProps}>
        {content}
      </Link>
    ) : (
      <Link to="/accounts" {...dragProps}>
        {content}
      </Link>
    );

  if (isRail) {
    return (
      <Suspense fallback={linkEl}>
        <LazyRailTooltip label={ariaLabel}>{linkEl}</LazyRailTooltip>
      </Suspense>
    );
  }
  return linkEl;
}

function matchesPin(pathname: string, kind: string, name: string) {
  const prefix = `/explore/${kind}/`;
  if (!pathname.startsWith(prefix)) return false;
  const value = pathname.slice(prefix.length);
  try {
    return decodeURIComponent(value) === name;
  } catch {
    return value === name;
  }
}
