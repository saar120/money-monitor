import { useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Stack } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { SymbolView } from 'expo-symbols';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { SwipeableMethods } from 'react-native-gesture-handler/ReanimatedSwipeable';
import { calendarRange, shiftMonth } from '../../../src/shared/subscription-calendar.ts';
import { CLEAR_HEADER } from '@/design/clear-header';
import { PageLight } from '@/design/PageLight';
import { BottomFade } from '@/design/BottomFade';
import { RollingFigure } from '@/design/RollingFigure';
import { useCategoryColor } from '@/activity/category-colors';
import { ConnectionState } from '@/ConnectionState';
import { useAppColors } from '@/theme';
import { Text } from '@/LocalizedText';
import { currentLocale, t } from '@/localization';
import { formatUnsignedMoney } from '@/money';
import type { RecurringPayments } from '@/mobile-api';
import { useSubscriptions } from './SubscriptionsProvider';
import { byYearlyCost, monthView, paymentKey } from './model.ts';
import { MonthCard } from './MonthCard';
import { dateLabel, PaymentRow } from './PaymentRow';
import { SuggestionCards } from './SuggestionCards';

export function SubscriptionsPage() {
  const c = useAppColors(),
    insets = useSafeAreaInsets();
  const { result, canDecide, loading, error, saveError, reload, dismissSaveError } =
    useSubscriptions();
  return (
    <View style={[s.page, { backgroundColor: c.canvas }]}>
      <Stack.Screen
        options={{
          title: t('subscriptions'),
          ...CLEAR_HEADER,
          headerTintColor: c.ink,
        }}
      />
      {!canDecide ? (
        <ConnectionState />
      ) : (
        <ScrollView
          testID="recurring-payments-screen"
          contentInsetAdjustmentBehavior="never"
          contentContainerStyle={{
            flexGrow: 1,
            paddingTop: insets.top + 52,
            paddingBottom: insets.bottom + 36,
          }}
        >
          {loading && <ActivityIndicator color={c.ink} style={s.page} />}
          {(error || result?.classificationStatus === 'unavailable') && (
            <Pressable
              accessibilityRole="button"
              style={[s.notice, { backgroundColor: c.fill }]}
              onPress={reload}
            >
              <Text style={[s.center, { color: c.muted }]}>
                {t(error ? 'recurringLoadError' : 'recurringClassificationUnavailable')} ·{' '}
                <Text style={{ color: c.ink }}>{t('tryAgain')}</Text>
              </Text>
            </Pressable>
          )}
          {saveError && (
            <Pressable onPress={dismissSaveError} style={[s.notice, { backgroundColor: c.fill }]}>
              <Text accessibilityRole="alert" style={[s.center, { color: c.warning }]}>
                {t('recurringSaveError')}
              </Text>
            </Pressable>
          )}
          {result && <Content result={result} />}
        </ScrollView>
      )}
      <BottomFade />
    </View>
  );
}
function Content({ result }: { result: RecurringPayments }) {
  const { payments, asOfDate: today, suggestions, excluded, totals } = result;
  const c = useAppColors(),
    color = useCategoryColor();
  const [expanded, setExpanded] = useState(false);
  const open = useRef<SwipeableMethods>(null);
  const [{ month, direction }, setMonth] = useState<{ month: string; direction: 0 | 1 | -1 }>({
    month: today.slice(0, 7),
    direction: 0,
  });
  const [selected, choose] = useState<number | null>(null);
  const range = calendarRange(payments, today);
  const { byDay, headline, coming, charged } = monthView(payments, month, today);
  if (month < range.first || month > range.last)
    setMonth({ month: today.slice(0, 7), direction: 0 });
  const chosen = selected ? byDay.get(selected) : null;
  if (selected && !chosen) choose(null);
  function turn(step: 1 | -1) {
    choose(null);
    setMonth((prev) => {
      const next = shiftMonth(prev.month, step);
      return next < range.first || next > range.last ? prev : { month: next, direction: step };
    });
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
  }
  function select(day: number) {
    choose(selected === day ? null : day);
    void Haptics.selectionAsync();
  }
  const calendar = payments.some((p) => p.charges.length);
  const lights = [...coming, ...charged]
    .sort((a, b) => b.amount - a.amount)
    .slice(0, 2)
    .map((e) => color(e.payment.category ?? ''));
  const monthName = new Intl.DateTimeFormat(currentLocale(), {
    month: 'long',
    timeZone: 'UTC',
  }).format(new Date(month + '-01T12:00:00Z'));
  const label =
    headline.kind === 'remaining'
      ? t('recurringRemaining')
      : t(headline.kind === 'due' ? 'recurringDueIn' : 'recurringChargedIn', { month: monthName });
  const amount = (code: string) =>
    headline.totals.find((x) => x.currencyCode === code)?.amount ?? 0;
  const ils = totals.find((x) => x.currencyCode === 'ILS');
  const monthly = formatUnsignedMoney(ils?.monthlyCost ?? 0),
    annual = formatUnsignedMoney(ils?.annualCost ?? 0);
  const quiet = [s.center, { color: c.muted }];
  function heading(title: string) {
    return (
      <Text accessibilityRole="header" style={[s.title, { color: c.ink }]}>
        {title}
      </Text>
    );
  }
  function entries(title: string, rows: typeof coming) {
    return rows.length ? (
      <View>
        {heading(title)}
        {rows.map((entry, i) => (
          <PaymentRow
            key={paymentKey(entry.payment) + entry.date + i}
            payment={entry.payment}
            entry={entry}
            open={open}
          />
        ))}
      </View>
    ) : null;
  }
  return (
    <>
      <PageLight first={lights[0]} second={lights[1]} height={420} />
      {!!payments.length && (
        <View style={s.hero}>
          {calendar && (
            <>
              <Text testID="calendar-headline" style={quiet}>
                {label}
              </Text>
              <RollingFigure
                size="hero"
                align="center"
                sign="never"
                currencyCode="ILS"
                decimals={Number.isInteger(amount('ILS')) ? 0 : 2}
                value={amount('ILS')}
              />
            </>
          )}
          {ils && (
            <Text style={quiet}>
              {t('subscriptionCosts', { monthly: '|m|', annual: '|a|' })
                .split('|')
                .map((part, i) =>
                  i % 2 ? (
                    <Text key={i} style={{ color: c.ink, fontWeight: '600' }}>
                      {part === 'm' ? monthly : annual}
                    </Text>
                  ) : (
                    part
                  ),
                )}
            </Text>
          )}
          {totals
            .filter((x) => x.currencyCode !== 'ILS')
            .map((x) => (
              <Text key={x.currencyCode} style={quiet}>
                {t('subscriptionMonthly', {
                  amount: formatUnsignedMoney(x.monthlyCost, x.currencyCode, true),
                })}
              </Text>
            ))}
        </View>
      )}
      {calendar && (
        <MonthCard {...{ month, today, direction, range, turn, selected, select, byDay }} />
      )}
      {chosen ? (
        entries(dateLabel(chosen.entries[0].date), chosen.entries)
      ) : (
        <>
          {entries(t('comingUp'), coming)}
          {entries(t('recurringCharged'), charged)}
          {!payments.length && !suggestions.length && (
            <View style={s.empty}>
              <Text style={[s.center, { color: c.ink, fontWeight: '600' }]}>
                {t('noSubscriptionsFound')}
              </Text>
              <Text style={quiet}>{t('recurringNeedsTwoCharges')}</Text>
            </View>
          )}
          {!!suggestions.length && (
            <>
              {heading(t('subscriptionQuestion'))}
              <SuggestionCards />
            </>
          )}
          {!!payments.length && (
            <>
              {heading(t('allSubscriptions'))}
              {byYearlyCost(payments).map((p) => (
                <PaymentRow key={paymentKey(p)} payment={p} legacy={!calendar} open={open} />
              ))}
            </>
          )}
          {!!excluded.length && (
            <>
              <Pressable
                accessibilityLabel={t('excludedCount', { count: excluded.length })}
                accessibilityRole="button"
                accessibilityState={{ expanded }}
                onPress={() => setExpanded(!expanded)}
                style={s.disclosure}
              >
                <Text style={{ fontSize: 17, color: c.muted }}>
                  {t('excludedCount', { count: excluded.length })}
                </Text>
                <SymbolView
                  name={expanded ? 'chevron.down' : 'chevron.forward'}
                  tintColor={c.muted}
                  size={14}
                />
              </Pressable>
              {expanded &&
                excluded.map((p) => (
                  <PaymentRow key={paymentKey(p)} payment={p} excluded open={open} />
                ))}
            </>
          )}
        </>
      )}
    </>
  );
}
const s = StyleSheet.create({
  page: { flex: 1 },
  hero: { alignItems: 'center', gap: 5, marginBottom: 16, paddingHorizontal: 20 },
  center: { textAlign: 'center', fontSize: 17 },
  notice: { marginHorizontal: 20, marginBottom: 10, padding: 12, borderRadius: 24 },
  title: {
    fontSize: 22,
    fontWeight: '700',
    letterSpacing: -0.4,
    marginHorizontal: 20,
    marginTop: 26,
    marginBottom: 6,
  },
  empty: { padding: 28, gap: 8 },
  disclosure: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 14,
    paddingHorizontal: 20,
    minHeight: 48,
  },
});
