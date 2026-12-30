import { todayInIsrael } from '@shared/dates';
import { useQuery, useSuspenseQuery } from '@tanstack/react-query';
import { getRouteApi } from '@tanstack/react-router';
import { Plus, Wallet } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { budgetQueries, type BudgetPeriod } from '@/api/budgets';
import { categoryQueries } from '@/api/categories';
import { useMonthCommands, usePageCommands } from '@/domain/commands';
import { categoryPictogram } from '@/domain/category-icons';
import { categoryColor } from '@/domain/colors';
import { useText } from '@/i18n/text';
import { monthPeriods, shiftMonth } from '@/lib/month';
import { contextMenu, type ContextMenuEntry } from '@/platform/context-menu';
import { Button } from '@/ui/Button';
import { EmptyState } from '@/ui/EmptyState';
import { MonthTitle } from '@/ui/MonthTitle';
import { Page } from '@/ui/Page';
import { Section } from '@/ui/Section';
import { Select } from '@/ui/Select';
import { Skeleton } from '@/ui/Skeleton';
import { useMonthSwipe } from '@/ui/use-month-swipe';
import { useEscape } from '@/ui/use-escape';
import { Details } from './Details';
import { Editor } from './Editor';
import { useMove } from './useMove';
import { MoveDialog } from './Move';
import { Hero } from './Hero';
import { summary } from './model';
import { Tanks, type Item } from './Tanks';
import { texts } from './texts';

const route = getRouteApi('/budgets');
export function BudgetsPending() {
  return (
    <Page title={useText(texts).title}>
      <div aria-busy="true">
        <div className="flex h-32 items-end justify-between">
          <Skeleton className="h-24 w-64" />
          <Skeleton className="h-12 w-24" />
          <Skeleton className="h-12 w-24" />
        </div>
        <div className="mt-16 flex gap-1.5">
          {[3, 2, 1, 1].map((size, i) => (
            <Skeleton
              key={i}
              rounded="tile"
              className={
                size === 3 ? 'h-[calc(100dvh-376px)] grow-3' : size === 2 ? 'grow-2' : 'grow'
              }
            />
          ))}
        </div>
      </div>
    </Page>
  );
}
export function BudgetsPage() {
  const [today, setToday] = useState(todayInIsrael);
  useEffect(() => {
    const timer = setInterval(() => setToday(todayInIsrael()), 30000);
    return () => clearInterval(timer);
  }, []);
  const search = route.useSearch();
  const current = today.slice(0, 7);
  const month = search.month && search.month < current ? search.month : current;
  return <Board month={month} today={today} />;
}

function Board({ month, today }: { month: string; today: string }) {
  const text = useText(texts);
  const navigate = route.useNavigate();
  const search = route.useSearch();
  const [selectedItem, setEditing] = useState<Item | null>(null);
  const editing = search.add === 1 ? 'new' : selectedItem;
  const [instant, setInstant] = useState(false);
  const action = useMove();
  const [moving, setMoving] = useState(false);
  const [confirm, setConfirm] = useState<Item['budget'] | null>(null);
  const referenceDate = monthPeriods(month, today).current.endDate;
  const progressQuery = useQuery({
    ...budgetQueries.progress({ referenceDate }),
    retryOnMount: false,
  });
  const categoryQuery = useQuery({ ...categoryQueries.all(), retryOnMount: false });
  const progress = progressQuery.data ?? [];
  const categories = categoryQuery.data ?? [];
  const data = summary(progress, month, today, search.period);
  const items = data.items.map((entry) => {
    const { name, color, categoryNames } = entry.budget;
    const category = categoryNames[0] ?? name;
    return {
      ...entry,
      look: {
        category: [name, ...categoryNames].find((value) => categoryPictogram(value)) ?? category,
        label: name,
        color: categoryColor(category, color ?? categories.find((c) => c.name === category)?.color),
      },
    };
  });
  const largest = [...items].sort((a, b) => b.budget.amount - a.budget.amount);
  const current = today.slice(0, 7);
  const period = data.yearly ? 'yearly' : 'monthly';
  function show(changes: Partial<typeof search>, cut = false) {
    setInstant(cut);
    void navigate({
      search: { ...search, add: undefined, budgetId: undefined, ...changes },
      replace: true,
      resetScroll: false,
    });
  }
  function changeMonth(next: string, cut = false) {
    if (next <= current) show({ month: next }, cut);
  }
  const swipe = useMonthSwipe((delta) => changeMonth(shiftMonth(month, delta)));
  const active = items.find((p) => p.budget.id === search.budgetId);
  function close(cut = true) {
    show({}, cut);
    document.querySelector<HTMLElement>('[data-budget][aria-expanded=true]')?.focus();
  }
  useEscape(() => {
    if (active && !editing && !moving && !document.querySelector('[role=alertdialog],[role=menu]'))
      close();
  });
  useMonthCommands(month, (next) => changeMonth(next, true), { max: current });
  usePageCommands([{ id: 'new-budget', label: text.add, icon: Plus, run: () => show({ add: 1 }) }]);
  const onContextMenu = contextMenu((target) => {
    const id = Number(target.closest<HTMLElement>('[data-budget]')?.dataset.budget);
    const item = items.find((entry) => entry.budget.id === id);
    if (!item) return [];
    const open = () => show({ budgetId: id }, true);
    const entries: ContextMenuEntry[] = [{ label: text.open, run: open }];
    if (items.length > 1)
      entries.push({
        label: text.move,
        run: () => {
          open();
          setMoving(true);
        },
      });
    entries.push({ label: text.edit, run: () => setEditing(item) }, 'separator', {
      label: text.remove,
      run: () => {
        setConfirm(item.budget);
        open();
      },
    });
    return entries;
  });
  return (
    <Page
      rail={{
        open: !!active,
        label: active?.budget.name ?? text.title,
        onOpenChange: (open) => {
          if (!open) close();
        },
        content: (mode) =>
          active && (
            <Details
              drawer={mode === 'drawer'}
              confirm={confirm}
              setConfirm={setConfirm}
              onMove={items.length > 1 ? () => setMoving(true) : undefined}
              item={active}
              instant={instant}
              categories={categories}
              onEdit={() => setEditing(active)}
              onClose={close}
            />
          ),
      }}
      title={text.title}
      heading={<MonthTitle month={month} min="1000-01" max={current} onChange={changeMonth} />}
      light={{ first: largest[0]?.look.color, second: largest[1]?.look.color }}
      toolbar={
        items.length > 0 && (
          <>
            {data.both && (
              <Select<BudgetPeriod>
                label={text.period}
                value={period}
                options={[
                  { value: 'monthly', label: text.monthly },
                  { value: 'yearly', label: text.yearly },
                ]}
                onChange={(period) => show({ period })}
              />
            )}
            <Button variant="primary" onClick={() => show({ add: 1 })}>
              <Plus size={15} />
              {text.add}
            </Button>
          </>
        )
      }
    >
      <Section shows={month} loading={<Skeleton className="h-64" />}>
        <BudgetData referenceDate={referenceDate}>
          {items.length ? (
            <div {...swipe} className="pb-14" onContextMenu={onContextMenu}>
              <Hero data={data} instant={instant} />
              <Tanks
                action={action}
                items={items}
                today={today}
                pace={data.pace}
                instant={instant}
                selected={search.budgetId}
                open={(budgetId, cut) => show({ budgetId }, cut)}
              />
            </div>
          ) : (
            <EmptyState
              title={text.empty}
              icon={<Wallet />}
              action={
                <Button variant="primary" onClick={() => show({ add: 1 })}>
                  {text.create}
                </Button>
              }
            />
          )}
        </BudgetData>
      </Section>
      {moving && active && (
        <MoveDialog action={action} items={items} active={active} close={() => setMoving(false)} />
      )}
      {editing && (
        <Editor
          progress={progress}
          item={editing === 'new' ? undefined : editing}
          categories={categories}
          endDate={referenceDate}
          onClose={() => (editing === 'new' ? show({}) : setEditing(null))}
          onSaved={(next) => {
            setEditing(null);
            show({ period: next, budgetId: editing === 'new' ? undefined : editing.budget.id });
          }}
        />
      )}
    </Page>
  );
}

// The header and the sidebar observe these same queries. Keep a failed read inside the page until Retry.
function BudgetData({ referenceDate, children }: { referenceDate: string; children: ReactNode }) {
  useSuspenseQuery(budgetQueries.progress({ referenceDate }));
  useSuspenseQuery(categoryQueries.all());
  return children;
}
