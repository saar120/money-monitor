import { useMutation } from '@tanstack/react-query';
import { Ellipsis, Trash2, X } from 'lucide-react';
import { useLayoutEffect, useRef } from 'react';
import { deleteBudget } from '@/api/budgets';
import type { Category } from '@/api/categories';
import { CategoryMark } from '@/domain/CategoryMark';
import { useText } from '@/i18n/text';
import { Amount } from '@/ui/Amount';
import { Button } from '@/ui/Button';
import { BudgetBar } from '@/ui/charts/BudgetBar';
import { ConfirmDialog } from '@/ui/ConfirmDialog';
import { changeDetails, enterDetails, leaveDetails } from '@/ui/details-motion';
import { IconButton } from '@/ui/IconButton';
import { Menu, MenuItem } from '@/ui/Menu';
import { Name } from '@/ui/Name';
import { Section } from '@/ui/Section';
import { SkeletonRow } from '@/ui/Skeleton';
import { Purchases } from './Purchases';
import type { Item } from './Tanks';
import { checkCurrent, conflict } from './writes';
import { texts } from './texts';

interface Props {
  drawer: boolean;
  /** The budget whose deletion is being confirmed; the page's right-click menu asks too. */
  confirm: Item['budget'] | null;
  setConfirm: (budget: Item['budget'] | null) => void;
  onMove?: () => void;
  item: Item;
  categories: Category[];
  instant: boolean;
  onEdit: () => void;
  onClose: (instant?: boolean) => void;
}
export function Details({
  drawer,
  confirm,
  setConfirm,
  onMove,
  item,
  categories,
  instant,
  onEdit,
  onClose,
}: Props) {
  const text = useText(texts);
  const { budget, look, remaining, spent, percentage, isAlertTriggered } = item;
  const remove = useMutation({
    ...deleteBudget,
    onMutate: () => (confirm ? checkCurrent(confirm) : undefined),
    meta: { ...deleteBudget.meta, showsOwnError: true },
  });
  const card = useRef<HTMLDivElement>(null);
  const mark = useRef<HTMLDivElement>(null);
  const previous = useRef<number | null>(null);
  useLayoutEffect(() => {
    if (instant) card.current?.querySelector('button')?.focus();
    else if (previous.current === null) enterDetails(card.current, mark.current);
    else changeDetails(card.current, mark.current);
    previous.current = budget.id;
  }, [budget.id, instant]);
  return (
    <div
      ref={card}
      className="grid min-h-0 grid-cols-1 gap-5 overflow-y-auto overscroll-contain px-5 py-5"
    >
      <div className="flex items-center gap-1">
        <div ref={mark} className="me-auto flex">
          <CategoryMark {...look} size={52} sticker surface="raised" />
        </div>
        <Button onClick={onEdit}>{text.edit}</Button>
        <Menu
          align="end"
          trigger={
            <IconButton label={text.more} tooltip={false}>
              <Ellipsis size={16} />
            </IconButton>
          }
        >
          {onMove && <MenuItem onClick={onMove}>{text.move}…</MenuItem>}
          <MenuItem
            icon={<Trash2 size={16} />}
            tone="critical"
            onClick={() => {
              remove.reset();
              setConfirm(budget);
            }}
          >
            {text.remove}
          </MenuItem>
        </Menu>
        {!drawer && (
          <IconButton
            label={text.close}
            onClick={(event) => {
              if (!event.detail) onClose();
              else
                void leaveDetails(card.current).then((left) => {
                  if (left) onClose(false);
                });
            }}
          >
            <X size={16} />
          </IconButton>
        )}
      </div>
      <div className="grid grid-cols-1 gap-1">
        {!drawer && (
          <Name title={budget.name} className="text-title">
            {budget.name}
          </Name>
        )}
        <div className="flex flex-wrap items-baseline gap-x-2">
          <Amount value={Math.abs(remaining)} size={Math.abs(remaining) >= 100000 ? 'md' : 'lg'} />
          <span
            className={
              remaining < 0 ? 'text-critical' : isAlertTriggered ? 'text-warning' : 'text-muted'
            }
          >
            {remaining < 0 ? text.over : remaining === 0 ? text.used : text.remaining}
          </span>
        </div>
        {budget.period === 'yearly' && (
          <span className="text-muted">
            <Amount value={remaining / 12} tone="muted" /> {text.perMonth}
          </span>
        )}
        <div className="mt-2 flex flex-wrap items-baseline justify-between gap-x-3">
          <span>
            <Amount value={spent} /> {text.of} <Amount value={budget.amount} />
          </span>
          <bdi dir="ltr">{Math.round(percentage)}%</bdi>
        </div>
        <BudgetBar
          spent={spent}
          limit={budget.amount}
          color={look.color}
          alertAt={budget.alertEnabled ? budget.alertThreshold / 100 : Infinity}
          label={budget.name}
        />
        {remaining < 0 ? (
          <span className="text-critical">{text.exceeded}</span>
        ) : (
          isAlertTriggered && <span className="text-warning">{text.alert}</span>
        )}
      </div>
      <div className="flex flex-wrap gap-2">
        {budget.categoryNames.map((name) => {
          const c = categories.find((c) => c.name === name);
          return (
            <span key={name} className="inline-flex max-w-full items-center gap-1.5 text-small">
              <CategoryMark category={name} color={c?.color} size={20} />
              <Name>{c?.label ?? name}</Name>
            </span>
          );
        })}
      </div>
      <Section shows={budget.id} loading={<SkeletonRow />}>
        <Purchases key={budget.id} item={item} categories={categories} />
      </Section>
      <ConfirmDialog
        open={confirm?.id === budget.id}
        onOpenChange={(open) => {
          if (remove.isPending || open) return;
          remove.reset();
          setConfirm(null);
        }}
        title={text.confirm(budget.name)}
        consequence={
          conflict(remove.error) ? text.changed : remove.isError ? text.deleteError : text.kept
        }
        confirmLabel={conflict(remove.error) ? text.close : text.remove}
        busy={remove.isPending}
        onConfirm={() => {
          if (conflict(remove.error)) setConfirm(null);
          else remove.mutate(budget.id, { onSuccess: () => onClose() });
        }}
      />
    </div>
  );
}
