import { getRouteApi } from '@tanstack/react-router';
import { useState } from 'react';
import { useText } from '@/i18n/text';
import { thisMonth } from '@/lib/month';
import { MonthStepper } from '@/ui/MonthStepper';
import { Page } from '@/ui/Page';
import { SearchField } from '@/ui/SearchField';
import { Section } from '@/ui/Section';
import { useEscape } from '@/ui/use-escape';
import { DateRange } from './DateRange';
import { Filters } from './Filters';
import { Ledger } from './Ledger';
import { hasDateRange, toFilters, type ActivitySearch } from './search';
import { activityTexts } from './texts';
import { TransactionDetails } from './TransactionDetails';

const route = getRouteApi('/transactions/');
const nothing: ReadonlySet<number> = new Set();

export function ActivityPage() {
  const text = useText(activityTexts);
  const search = route.useSearch();
  const navigate = route.useNavigate();
  const [selection, setSelection] = useState(nothing);
  const { month = thisMonth(), transactionId } = search;

  /** Changes on this page replace the address, so Back always leaves the page. */
  function show(changes: Partial<ActivitySearch>) {
    void navigate({
      search: (current) => ({ ...current, ...changes }),
      replace: true,
      resetScroll: false,
    });
  }
  function find(changes: Partial<ActivitySearch>) {
    setSelection(nothing);
    show(changes);
  }

  useEscape(() => {
    if (transactionId) show({ transactionId: undefined });
    else setSelection(nothing);
  });

  return (
    <Page
      title={text.title}
      wide
      toolbar={
        <>
          <SearchField
            label={text.search}
            value={search.search}
            onSearch={(value) => find({ search: value })}
            className="w-64"
          />
          {hasDateRange(search) ? (
            <DateRange search={search} onChange={find} />
          ) : search.search ? (
            <span className="text-muted">{text.allDates}</span>
          ) : (
            <MonthStepper month={month} onChange={(next) => find({ month: next })} />
          )}
          <Section>
            <Filters search={search} onChange={find} />
          </Section>
        </>
      }
    >
      <div className="flex min-h-full">
        <div className="min-w-0 grow">
          <Section shows={search}>
            <Ledger
              filters={toFilters(search)}
              search={search}
              selection={selection}
              onSelect={setSelection}
              onFind={find}
              onOpen={(id) =>
                // Names the month too, so a reload shows the same list around it.
                show({ transactionId: id, month })
              }
            />
          </Section>
        </div>
        {transactionId && (
          <aside
            aria-label={text.details}
            className="sticky top-0 h-[calc(100vh-3rem)] w-80 shrink-0 overflow-y-auto border-s border-line"
          >
            <Section shows={transactionId}>
              <TransactionDetails
                key={transactionId}
                id={transactionId}
                onClose={() => show({ transactionId: undefined })}
              />
            </Section>
          </aside>
        )}
      </div>
    </Page>
  );
}
