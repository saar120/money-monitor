import { useNavigate } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { useMonthCommands } from '@/domain/commands';
import { ScopeSelect } from '@/domain/ScopeSelect';
import { MonthTitle } from '@/ui/MonthTitle';
import { Page } from '@/ui/Page';
import { SegmentedControl } from '@/ui/SegmentedControl';
import { useText } from '@/i18n/text';
import { exploreTexts } from './overview/texts';
import type { Month } from '@/lib/month';
type ExploreTab = 'categories' | 'monthly' | 'cash-flow';
export function ExplorePage({
  tab,
  month,
  owner,
  changeMonth,
  changeOwner,
  children,
  light,
}: {
  tab: ExploreTab;
  month: Month;
  owner?: string;
  changeMonth: (month: Month, instant: boolean) => void;
  changeOwner: (owner?: string) => void;
  children: ReactNode;
  light?: { first: string; second?: string };
}) {
  const navigate = useNavigate();
  const text = useText(exploreTexts);
  function handleViewChange(next: ExploreTab) {
    void navigate({
      to:
        next === 'monthly'
          ? '/explore/monthly-comparison'
          : next === 'cash-flow'
            ? '/cash-flow'
            : '/explore',
      search: { month, owner },
    });
  }
  useMonthCommands(month, (next) => changeMonth(next, true));
  return (
    <Page
      title={
        tab === 'categories' ? text.title : tab === 'monthly' ? text.monthlyView : text.cashFlowView
      }
      heading={<MonthTitle month={month} onChange={changeMonth} />}
      tabs={
        <div data-views="">
          <SegmentedControl<ExploreTab>
            label={text.viewsLabel}
            size="md"
            value={tab}
            onChange={handleViewChange}
            options={[
              { value: 'categories', label: text.categoriesView },
              { value: 'monthly', label: text.monthlyView },
              { value: 'cash-flow', label: text.cashFlowView },
            ]}
          />
        </div>
      }
      toolbar={
        <ScopeSelect
          value={owner}
          onChange={(next) => {
            changeOwner(next);
          }}
        />
      }
      light={light}
    >
      {children}
    </Page>
  );
}
