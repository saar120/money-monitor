import { todayInIsrael } from '@shared/dates';
import { useQuery } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { lazy, Suspense, useState } from 'react';
import { categoryQueries } from '@/api/categories';
import { summaryQueries, type CategoryAmount } from '@/api/summary';
import { categoryColor, neutralColor } from '@/domain/colors';
import { useFormat } from '@/i18n/format';
import { useText } from '@/i18n/text';
import { uncategorized } from '@/lib/category';
import { monthPeriods, shiftMonth, thisMonth } from '@/lib/month';
import { ownerFilters } from '@/lib/owner';
import { round2 } from '@/lib/round';
import { Dialog } from '@/ui/Dialog';
import { IconButton } from '@/ui/IconButton';
import { LoadFailed } from '@/ui/Section';
import { Select } from '@/ui/Select';
import { Skeleton } from '@/ui/Skeleton';
import { exploreTexts } from './overview/texts';
import { texts } from './texts';
const FlowDiagram = lazy(async () => ({
  default: (await import('@/ui/charts/FlowDiagram')).FlowDiagram,
}));
export function Diagram({
  month,
  owner,
  period,
  change,
}: {
  month: string;
  owner?: string;
  period?: string;
  change: (value: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const text = useText(texts);
  const explore = useText(exploreTexts);
  const format = useFormat();
  const today = todayInIsrael();
  const selected = period ?? month;
  const days = Number(selected);
  const dates = days
    ? {
        startDate: new Date(Date.parse(today) - (days - 1) * 86400000).toISOString().slice(0, 10),
        endDate: today,
      }
    : monthPeriods(selected, today).current;
  const query = useQuery({
    ...summaryQueries.cashflowDetail({ ...dates, ...ownerFilters(owner) }),
    retryOnMount: false,
  });
  const categories = useQuery({ ...categoryQueries.all(), retryOnMount: false });
  const flow = query.data;
  function branch(item: CategoryAmount) {
    const meta = categories.data?.find((category) => category.name === item.category);
    return {
      id: item.category,
      label:
        item.category === uncategorized ? explore.uncategorized : (meta?.label ?? item.category),
      color: categoryColor(item.category, meta?.color),
      value: item.amount,
    };
  }
  const sources = flow?.income.map(branch) ?? [];
  const uses = flow?.expenses.map(branch) ?? [];
  const left = flow ? round2(flow.totalIncome - flow.totalExpenses) : 0;
  if (left > 0)
    uses.unshift({
      id: '__left',
      label: text.surplus,
      color: categoryColor(
        'income',
        categories.data?.find((category) => category.name === 'income')?.color,
      ),
      value: left,
    });
  if (left < 0)
    sources.push({ id: '__deficit', label: text.deficit, color: neutralColor, value: -left });
  const ready =
    flow && categories.data && sources.length > 0 && !query.isError && !categories.isError;
  const controls = (
    <div className="flex items-center gap-1 text-body text-muted">
      {!days && (
        <IconButton label={text.previous} onClick={() => change(shiftMonth(selected, -1))}>
          <ChevronLeft size={16} className="rtl:rotate-180" />
        </IconButton>
      )}
      <Select
        look="bare"
        label={text.range}
        value={selected}
        onChange={change}
        options={[
          ...[
            ...new Set([
              month,
              thisMonth(),
              shiftMonth(thisMonth(), -1),
              ...(days ? [] : [selected]),
            ]),
          ].map((key) => ({ value: key, label: format.month(key) })),
          ...[30, 90, 180, 365].map((value) => ({ value: String(value), label: text.days(value) })),
        ]}
      />
      {!days && (
        <IconButton label={text.next} onClick={() => change(shiftMonth(selected, 1))}>
          <ChevronRight size={16} className="rtl:rotate-180" />
        </IconButton>
      )}
    </div>
  );
  function chart(large: boolean) {
    const skeleton = <Skeleton className="h-80 w-full" />;
    if (query.isError || categories.isError)
      return (
        <LoadFailed
          onRetry={() => {
            void query.refetch();
            void categories.refetch();
          }}
        />
      );
    if (query.isPending || categories.isPending) return skeleton;
    if (!ready) return <p className="py-12 text-muted">{text.noFlow}</p>;
    return (
      <Suspense fallback={skeleton}>
        <div data-flow="">
          <FlowDiagram
            sources={sources}
            uses={uses}
            label={text.follow}
            hubLabel={explore.cashFlowView}
            formatValue={(value) => format.amount(value, 'ILS')}
            interactive={large}
            height={large ? Math.floor(window.innerHeight * 0.7) : 310}
          />
          <table className="sr-only">
            <tbody>
              {[sources, uses].map((items, index) =>
                items.map((item) => (
                  <tr key={item.id}>
                    <th>{index === 0 ? text.income : text.spent}</th>
                    <td>{item.label}</td>
                    <td>{format.amount(item.value, 'ILS')}</td>
                  </tr>
                )),
              )}
            </tbody>
          </table>
        </div>
      </Suspense>
    );
  }
  return (
    <section id="chart-cashflow" className="min-h-[380px] rounded-card bg-surface p-5 shadow-card">
      <div className="flex flex-wrap items-center gap-4">
        <h2 className="me-auto font-semibold">{text.follow}</h2>
        {controls}
        <Dialog
          open={open}
          onOpenChange={setOpen}
          size="large"
          title={text.follow}
          trigger={
            ready ? (
              <button className="text-muted hover:text-ink">{text.enlarge}</button>
            ) : undefined
          }
        >
          {controls}
          {open && chart(true)}
        </Dialog>
      </div>
      {chart(false)}
    </section>
  );
}
