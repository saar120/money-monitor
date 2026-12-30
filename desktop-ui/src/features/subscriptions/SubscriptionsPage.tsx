import type { RecurringPayment } from '@shared/api/recurring';
import { isLate } from '@shared/subscription-calendar';
import { useQuery, useSuspenseQuery } from '@tanstack/react-query';
import { getRouteApi, Link } from '@tanstack/react-router';
import { CalendarClock } from 'lucide-react';
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { categoryQueries } from '@/api/categories';
import { queryClient } from '@/api/query-client';
import { recurringQueries } from '@/api/recurring';
import { useFormat } from '@/i18n/format';
import { useText } from '@/i18n/text';
import { thisMonth, type Month } from '@/lib/month';
import { Button } from '@/ui/Button';
import { Drawer } from '@/ui/Drawer';
import { EmptyState } from '@/ui/EmptyState';
import { MonthCalendar, type CalendarDayMark } from '@/ui/MonthCalendar';
import { Page } from '@/ui/Page';
import { Section } from '@/ui/Section';
import { Strip } from '@/ui/Strip';
import { useEscape } from '@/ui/use-escape';
import { AllSubscriptionsSection } from './AllSubscriptionsSection';
import { ChargesList } from './ChargesList';
import { ExcludedSection } from './ExcludedSection';
import {
  buildMonthSummary,
  effectiveCalendarBounds,
  filterChargesByDay,
  paymentKey,
  subscriptionsPageLight,
} from './model';
import { PaymentMark } from './PaymentMark';
import { SubscriptionDetails } from './SubscriptionDetails';
import { SubscriptionsHero } from './SubscriptionsHero';
import { SubscriptionsSkeleton } from './SubscriptionsSkeleton';
import { SuggestionsSection } from './SuggestionsSection';
import { subscriptionsTexts } from './texts';
import { useSubscriptionDecision } from './useSubscriptionDecision';
import { useSubscriptionMenu } from './use-subscription-menu';

const route = getRouteApi('/recurring-payments');

interface OpenDetail {
  key: string;
  surface: 'rail' | 'drawer';
}

export function SubscriptionsPage() {
  const text = useText(subscriptionsTexts);
  const { data: recurring } = useQuery(recurringQueries.list());
  const { data: categories = [] } = useQuery(categoryQueries.all());

  return (
    <Page title={text.title} light={subscriptionsPageLight(recurring?.payments ?? [], categories)}>
      <Section loading={<SubscriptionsSkeleton />}>
        <SubscriptionsContent />
      </Section>
    </Page>
  );
}

function SubscriptionsContent() {
  const text = useText(subscriptionsTexts);
  const format = useFormat();
  const search = route.useSearch();
  const navigate = route.useNavigate();

  const { data } = useSuspenseQuery(recurringQueries.list());
  const decision = useSubscriptionDecision();
  const menu = useSubscriptionMenu(decision.isSaving, decision.decide);

  const currentMonth: Month = data.asOfDate ? data.asOfDate.slice(0, 7) : thisMonth();
  const [viewedMonth, setViewedMonth] = useState<Month>(() => search.month ?? currentMonth);
  const [turnInstant, setTurnInstant] = useState(false);
  const [selectedDay, setSelectedDay] = useState<number | null>(null);
  const [openDetail, setOpenDetail] = useState<OpenDetail | null>(null);
  const [pollError, setPollError] = useState(false);
  const [retryingClassification, setRetryingClassification] = useState(false);
  const pollFailuresRef = useRef(0);

  // Sync only when the route's month changes externally (e.g. Back/Forward navigation).
  const lastNavigatedMonthRef = useRef<Month>(viewedMonth);
  useEffect(() => {
    const fromUrl = search.month ?? currentMonth;
    if (fromUrl !== lastNavigatedMonthRef.current) {
      lastNavigatedMonthRef.current = fromUrl;
      setViewedMonth(fromUrl);
      setSelectedDay(null);
      setTurnInstant(true);
    }
  }, [search.month, currentMonth]);

  // Poll while server-side AI classification is still running, with exponential backoff up to 30s.
  useEffect(() => {
    if (!data.classificationPending || decision.isSaving || decision.hasPending) return;
    let active = true;
    let timer: ReturnType<typeof setTimeout> | undefined;

    function schedule(delay: number) {
      timer = setTimeout(() => {
        void (async () => {
          try {
            await queryClient.query({ ...recurringQueries.list(), staleTime: 0 });
            if (!active) return;
            pollFailuresRef.current = 0;
            setPollError(false);
          } catch {
            if (!active) return;
            pollFailuresRef.current += 1;
            setPollError(true);
            const backoff = Math.min(30_000, 5_000 * 2 ** Math.min(pollFailuresRef.current, 3));
            schedule(backoff);
          }
        })();
      }, delay);
    }

    schedule(5_000);
    return () => {
      active = false;
      if (timer !== undefined) clearTimeout(timer);
    };
  }, [data.classificationPending, decision.isSaving, decision.hasPending]);

  const allPayments = [...data.payments, ...data.suggestions, ...data.excluded];
  const activeDetailPayment = openDetail
    ? (allPayments.find((item) => paymentKey(item) === openDetail.key) ?? null)
    : null;

  useEscape(() => {
    if (openDetail?.surface === 'rail') {
      setOpenDetail(null);
    } else if (selectedDay !== null) {
      setSelectedDay(null);
    }
  });

  const hasPayments = data.payments.length > 0;
  const isEmpty = !hasPayments && data.suggestions.length === 0;
  const summary = buildMonthSummary(data.payments, viewedMonth, data.asOfDate);
  const bounds = effectiveCalendarBounds(data.payments, viewedMonth, data.asOfDate);
  const visibleCharges = filterChargesByDay(summary.charges, selectedDay);

  const calendarMarks: Record<number, CalendarDayMark> = {};
  for (const [day, group] of summary.byDay) {
    const isPair = group.charges.length > 1;
    const markSize = isPair ? 31 : 38;
    calendarMarks[day] = {
      done: group.allCharged,
      late: group.charges.some((entry) => isLate(entry, data.asOfDate)),
      extraCount: Math.max(0, group.charges.length - 2),
      label: group.charges
        .map(
          (entry) =>
            `${entry.payment.name} ${format.amount(entry.amount, entry.payment.currencyCode)}`,
        )
        .join(', '),
      nodes: group.charges
        .slice(0, 2)
        .map((entry, idx) => (
          <PaymentMark
            key={paymentKey(entry.payment)}
            payment={entry.payment}
            size={markSize}
            sticker
            surface="raised"
            index={isPair ? idx : 0}
          />
        )),
    };
  }

  function handleMonthChange(next: Month, meta: { instant: boolean }) {
    lastNavigatedMonthRef.current = next;
    setTurnInstant(meta.instant);
    setViewedMonth(next);
    setSelectedDay(null);
    if (openDetail?.surface === 'rail') setOpenDetail(null);
    void navigate({
      search: { month: next === currentMonth ? undefined : next },
      replace: true,
      resetScroll: false,
    });
  }

  function handleSelectDay(day: number | null) {
    if (day !== null && !summary.byDay.has(day)) {
      setSelectedDay(null);
      return;
    }
    setTurnInstant(false);
    setSelectedDay(day);
    if (openDetail?.surface === 'rail') setOpenDetail(null);
  }

  function handleOpenFromCalendar(payment: RecurringPayment) {
    const isWide = typeof window !== 'undefined' && window.matchMedia('(min-width: 960px)').matches;
    setOpenDetail({ key: paymentKey(payment), surface: isWide ? 'rail' : 'drawer' });
  }

  function handleOpenFromList(payment: RecurringPayment) {
    setOpenDetail({ key: paymentKey(payment), surface: 'drawer' });
  }

  async function handleRetryClassification() {
    if (retryingClassification || decision.isSaving || decision.hasPending) return;
    setRetryingClassification(true);
    try {
      await queryClient.query({ ...recurringQueries.list(), staleTime: 0 });
      setPollError(false);
    } catch {
      setPollError(true);
    } finally {
      setRetryingClassification(false);
    }
  }

  const calendarHeightStyle = {
    '--cal-h': 'clamp(440px, calc(100vh - 300px), 760px)',
  } as CSSProperties;

  return (
    <div aria-label={text.landmark} data-subscriptions-page="" style={calendarHeightStyle}>
      <div className="@container flex flex-col gap-9">
        {decision.errorMessage && (
          <div data-decision-alert="">
            <Strip
              tone="critical"
              role="alert"
              action={
                decision.hasPending ? (
                  <div className="flex items-center gap-1.5">
                    <Button
                      variant="secondary"
                      size="md"
                      busy={decision.isSaving}
                      onClick={decision.retry}
                    >
                      {text.retry}
                    </Button>
                    <Button
                      variant="quiet"
                      size="md"
                      disabled={decision.isSaving}
                      onClick={decision.dismiss}
                    >
                      {text.cancel}
                    </Button>
                  </div>
                ) : undefined
              }
            >
              <span>{decision.errorMessage}</span>
            </Strip>
          </div>
        )}

        {pollError && !decision.errorMessage && (
          <Strip tone="critical" role="alert">
            <span>{text.refreshFailed}</span>
          </Strip>
        )}

        {data.classificationStatus === 'unavailable' && (
          <div data-classification-notice="">
            <Strip
              tone="plain"
              role="status"
              action={
                <Button
                  variant="secondary"
                  size="md"
                  busy={retryingClassification}
                  disabled={decision.isSaving || decision.hasPending}
                  onClick={() => void handleRetryClassification()}
                >
                  {text.retry}
                </Button>
              }
            >
              <span className="text-muted">{text.classificationUnavailable}</span>
            </Strip>
          </div>
        )}

        {hasPayments && (
          <>
            <SubscriptionsHero
              headline={summary.headline}
              month={viewedMonth}
              totals={data.totals}
              instant={turnInstant}
            />

            <div className="grid items-start gap-7 @[700px]:grid-cols-[minmax(0,1fr)_264px] @[700px]:gap-6 @[860px]:grid-cols-[minmax(0,min(calc(var(--cal-h)*1.45),calc(100%-356px)))_minmax(320px,1fr)] @[860px]:gap-9">
              <MonthCalendar
                month={viewedMonth}
                today={data.asOfDate}
                marks={calendarMarks}
                selectedDay={selectedDay}
                onSelect={handleSelectDay}
                onMonthChange={handleMonthChange}
                minMonth={bounds.minMonth}
                maxMonth={bounds.maxMonth}
                className="h-[var(--cal-h)]"
              />

              <div className="min-w-0">
                {activeDetailPayment && openDetail?.surface === 'rail' ? (
                  <SubscriptionDetails
                    today={data.asOfDate}
                    payment={activeDetailPayment}
                    mode="rail"
                    onClose={() => setOpenDetail(null)}
                  />
                ) : (
                  <div className="-mx-3 max-h-[var(--cal-h)] overflow-y-auto overscroll-contain px-3 pt-1">
                    <ChargesList
                      charges={visibleCharges}
                      month={viewedMonth}
                      today={data.asOfDate}
                      selectedDay={selectedDay}
                      onClearDay={() => handleSelectDay(null)}
                      onOpen={handleOpenFromCalendar}
                      instant={turnInstant}
                      menu={menu}
                    />
                  </div>
                )}
              </div>
            </div>
          </>
        )}

        {isEmpty && (
          <EmptyState
            icon={<CalendarClock size={20} />}
            title={text.emptyTitle}
            action={
              <Link
                to="/transactions"
                className="inline-flex h-[34px] items-center justify-center rounded-control bg-fill px-3.5 text-body font-medium text-ink press-scale focus-ring hover:bg-press"
              >
                {text.viewActivity}
              </Link>
            }
          />
        )}

        <SuggestionsSection
          suggestions={data.suggestions}
          busy={decision.isSaving}
          onOpen={handleOpenFromList}
          onDecide={decision.decide}
        />

        <AllSubscriptionsSection
          payments={data.payments}
          today={data.asOfDate}
          busy={decision.isSaving}
          onOpen={handleOpenFromList}
          onDecide={decision.decide}
          menu={menu}
        />

        <ExcludedSection
          excluded={data.excluded}
          busy={decision.isSaving}
          onOpen={handleOpenFromList}
          onDecide={decision.decide}
          menu={menu}
        />
      </div>

      <Drawer
        open={Boolean(activeDetailPayment && openDetail?.surface === 'drawer')}
        onOpenChange={(open) => {
          if (!open) setOpenDetail(null);
        }}
        title={activeDetailPayment?.name ?? text.details}
        width="sm"
      >
        {activeDetailPayment && (
          <SubscriptionDetails
            today={data.asOfDate}
            payment={activeDetailPayment}
            mode="drawer"
            onClose={() => setOpenDetail(null)}
          />
        )}
      </Drawer>
    </div>
  );
}
