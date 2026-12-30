import { shiftMonth } from '../../../../src/shared/subscription-calendar.ts';
import { GlassButton } from '@/design/GlassButton';
import { useSavedViewRoom } from '@/SavedViewStrip';
import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActionSheetIOS,
  ActivityIndicator,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  Settings,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ConnectionState } from '@/ConnectionState';
import { DetailLink } from '@/DetailLink';
import { DirectionalChevron } from '@/DirectionalChevron';
import { BottomFade } from '@/design/BottomFade';
import { Figure } from '@/design/Figure';
import {
  buildPhoneDayFeed,
  categoryColorFor,
  budgetLabelKey,
  computePhoneHomeModel,
  daysInMonth,
  type HomeAttentionEntry,
  type HomeCategoryItem,
} from '@/design/home-model';
import { Mark, Sticker } from '@/design/Mark';
import { fixtureRecurringPayments } from '@/subscriptions/fixtures.ts';
import { PageLight } from '@/design/PageLight';
import { RollingFigure } from '@/design/RollingFigure';
import { formatFigureParts, NEUTRAL_MARK_BG } from '@/design/tokens';
import { getFixtureScenario } from '@/fixture-selection';
import { fixtureHomeMonthTransactions, type HomeData, type Transaction } from '@/fixtures';
import { LARGE_TEXT, ListRow } from '@/ListRow';
import { currentLocale, t } from '@/localization';
import { Text } from '@/LocalizedText';
import { fetchRecurringPayments, type RecurringPayment } from '@/mobile-api';
import {
  useActivityTransactions,
  useMoneyData,
  useOverviewMonth,
  type ActivityCriteria,
} from '@/MoneyData';
import { useAppColors, type AppColors } from '@/theme';
import { categoryLabel, fixtureCategoryName, ownerLabel } from '@/translations';
import { MonthBoard, type BoardView } from '@/design/MonthBoard';
import { useFirstScreenReadyLayout } from '@/security/AuthGate';

const MAX_DAY_ROWS = 4;
const MAX_UPCOMING_ROWS = 3;

function formatMonthWithYear(monthKey: string): string {
  return new Intl.DateTimeFormat(currentLocale(), {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${monthKey}-01T12:00:00Z`));
}

function formatDayMonth(date: string): string {
  return new Intl.DateTimeFormat(currentLocale(), {
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  }).format(new Date(`${date}T12:00:00Z`));
}

function formatWeekdayDayMonth(date: string): string {
  return new Intl.DateTimeFormat(currentLocale(), {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  }).format(new Date(`${date}T12:00:00Z`));
}

function formatDayHeading(date: string, today: string): string {
  if (date === today) return t('today');
  const todayMs = new Date(`${today}T12:00:00Z`).getTime();
  const dateMs = new Date(`${date}T12:00:00Z`).getTime();
  if (Math.round((todayMs - dateMs) / 86_400_000) === 1) return t('yesterday');
  return formatWeekdayDayMonth(date);
}

/**
 * Single seam resolving transactions for Home's calendar stickers and day lists.
 * Uses the phone's transaction API when available; falls back to `fixtureHomeMonthTransactions`
 * for historical fixture months because `/api/mobile/v1/overview` does not yet return per-day
 * top merchants or historical month transactions directly.
 */
function resolveHomeMonthTransactions(
  source: 'fixture' | 'live',
  monthKey: string,
  apiTransactions: readonly Transaction[],
): readonly Transaction[] {
  if (source === 'fixture') {
    const scenario = getFixtureScenario();
    if (monthKey === scenario.monthKey) return apiTransactions;
    return fixtureHomeMonthTransactions(scenario, monthKey);
  }
  return apiTransactions;
}

export default function HomeScreen() {
  const colors = useAppColors();
  const onFirstScreenLayout = useFirstScreenReadyLayout();
  const { fontScale } = useWindowDimensions();
  const largeText = fontScale >= LARGE_TEXT;
  const insets = useSafeAreaInsets();
  const money = useMoneyData();
  const selected = useOverviewMonth();
  const { error, status, reload, source, credential } = money;
  const savedViewRoom = useSavedViewRoom();
  const home = selected.overview;

  const [refreshing, setRefreshing] = useState(false);
  const [refreshNotice, setRefreshNotice] = useState<string | null>(null);
  const [boardView, setBoardView] = useState<BoardView>(() =>
    Settings.get('homeBoardView') === 'calendar' ? 'calendar' : 'pace',
  );
  const [scope, setScope] = useState<string | null>(null);
  const [selectedDay, setSelectedDay] = useState<number | null>(null);
  const [scrubDay, setScrubDay] = useState<number | null>(null);
  const [attentionOpen, setAttentionOpen] = useState(false);
  const [liveRecurring, setLiveRecurring] = useState<RecurringPayment[]>([]);
  const noticeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const monthKey = home?.monthKey ?? selected.month;
  const monthCriteria = useMemo<ActivityCriteria>(() => {
    if (!monthKey) return {};
    const endDay = String(daysInMonth(monthKey)).padStart(2, '0');
    return {
      startDate: `${monthKey}-01`,
      endDate: `${monthKey}-${endDay}`,
      inclusion: 'included',
    };
  }, [monthKey]);

  const activity = useActivityTransactions('', 'all', monthCriteria, false);

  useEffect(() => {
    if (source !== 'live' || status !== 'ready' || !credential) return;
    const controller = new AbortController();
    void fetchRecurringPayments(credential, controller.signal)
      .then((res) => {
        if (!controller.signal.aborted) setLiveRecurring(res.payments);
      })
      .catch(() => undefined);
    return () => controller.abort();
  }, [credential, money.revision, source, status]);

  useEffect(
    () => () => {
      if (noticeTimer.current) clearTimeout(noticeTimer.current);
    },
    [],
  );

  const recurring = useMemo(() => {
    if (source === 'fixture') return fixtureRecurringPayments(getFixtureScenario()).payments;
    return liveRecurring;
  }, [liveRecurring, source]);

  const today = money.home?.currentDate ?? home?.currentDate ?? '2026-09-07';

  const transactions = useMemo(
    () => (monthKey ? resolveHomeMonthTransactions(source, monthKey, activity.transactions) : []),
    [activity.transactions, monthKey, source],
  );

  const model = useMemo(() => {
    if (!home) return null;
    return computePhoneHomeModel({
      overview: home,
      today,
      scope,
      transactions,
      recurring,
    });
  }, [home, recurring, scope, today, transactions]);

  // Reset selected day when switching months.
  const prevMonthKey = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (!model) return;
    if (prevMonthKey.current !== model.monthKey) {
      prevMonthKey.current = model.monthKey;
      setSelectedDay(null);
      setScrubDay(null);
    }
  }, [model]);

  const pickedDay = model && selectedDay && selectedDay <= model.daysTotal ? selectedDay : null;

  const dayFeed = useMemo(() => {
    if (!model) return null;
    return buildPhoneDayFeed(
      model.monthKey,
      transactions,
      model.upcomingCharges,
      pickedDay,
      model.liveDay,
      scope,
    );
  }, [pickedDay, model, scope, transactions]);
  // The day the list below the calendar shows.
  const activeDay = pickedDay ?? dayFeed?.day ?? model?.liveDay ?? 0;

  const orderedMonths = useMemo(
    () => [...new Set([...selected.months, selected.month].filter(Boolean))].sort(),
    [selected.month, selected.months],
  );

  const handleSwipeMonth = useCallback(
    (step: -1 | 1) => {
      if (selected.loading || orderedMonths.length < 2) return;
      const index = orderedMonths.indexOf(selected.month);
      if (index < 0) return;
      const next = orderedMonths[index + step];
      if (next) selected.selectMonth(next);
    },
    [orderedMonths, selected],
  );

  const openMonthMenu = useCallback(() => {
    if (orderedMonths.length === 0) return;
    const descMonths = [...orderedMonths].reverse();
    const options = [...descMonths.map((m) => formatMonthWithYear(m)), t('cancel')];
    ActionSheetIOS.showActionSheetWithOptions(
      {
        title: t('chooseMonth'),
        options,
        cancelButtonIndex: options.length - 1,
      },
      (buttonIndex) => {
        if (buttonIndex >= 0 && buttonIndex < descMonths.length) {
          const picked = descMonths[buttonIndex];
          if (picked && picked !== selected.month) {
            void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
            selected.selectMonth(picked);
          }
        }
      },
    );
  }, [orderedMonths, selected]);

  const openScopeMenu = useCallback(() => {
    const owners = model?.owners ?? [];
    const options = [
      `${scope === null ? '✓ ' : ''}${t('everyone')}`,
      ...owners.map((owner) => `${scope === owner ? '✓ ' : ''}${ownerLabel(owner)}`),
      t('settings'),
      t('cancel'),
    ];
    const settingsIndex = options.length - 2;
    const cancelIndex = options.length - 1;
    ActionSheetIOS.showActionSheetWithOptions(
      {
        title: t('householdScope'),
        options,
        cancelButtonIndex: cancelIndex,
      },
      (buttonIndex) => {
        if (buttonIndex === 0) {
          setScope(null);
        } else if (buttonIndex > 0 && buttonIndex <= owners.length) {
          setScope(owners[buttonIndex - 1] ?? null);
        } else if (buttonIndex === settingsIndex) {
          router.push('/settings');
        }
      },
    );
  }, [model?.owners, scope]);

  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await reload();
      const updated = money.home?.freshness[0]?.detail ?? t('updatedJustNow');
      setRefreshNotice(updated);
      if (noticeTimer.current) clearTimeout(noticeTimer.current);
      noticeTimer.current = setTimeout(() => setRefreshNotice(null), 2000);
    } finally {
      setRefreshing(false);
    }
  }, [money.home?.freshness, reload]);

  if (status !== 'ready') return <ConnectionState />;

  if (!home || !model) {
    return (
      <ScrollView
        onLayout={onFirstScreenLayout}
        style={{ backgroundColor: colors.canvas }}
        contentContainerStyle={[styles.loadingWrap, { paddingTop: insets.top + 24 }]}
      >
        {selected.error ? (
          <Text style={[styles.mutedCenter, { color: colors.warning }]}>{selected.error}</Text>
        ) : (
          <ActivityIndicator color={colors.ink} style={{ marginTop: 48 }} />
        )}
      </ScrollView>
    );
  }

  const activityHref = (flow: 'debit' | 'credit' | 'net', throughDate = home.currentDate) => ({
    pathname: '/monthly-activity' as const,
    params: { through: throughDate, flow, owner: scope ?? undefined },
  });

  // Hero state (live vs scrubbed).
  const isScrubbing = scrubDay !== null && boardView === 'pace';
  const f = model.finance;
  const heroAmount = isScrubbing ? model.paceSeries[scrubDay]?.value : f ? f.free : model.heroValue;
  const heroLabel =
    refreshNotice ??
    (isScrubbing
      ? formatWeekdayDayMonth(model.monthKey + '-' + String(scrubDay).padStart(2, '0'))
      : f
        ? t(f.upcoming.length ? 'estimatedCash' : 'freeCash')
        : t(model.heroMode === 'left' ? budgetLabelKey(model.isOverBudget) : 'spent'));
  const year = home.monthKey.slice(0, 4);
  const savingsHref = (from: string, through = home.currentDate) => ({
    pathname: '/monthly-activity' as const,
    params: { from, through, categories: JSON.stringify(['savings']), title: t('savedMonth') },
  });
  const figures = [
    { label: t('savedMonth'), value: f?.saved, href: savingsHref(home.monthKey + '-01') },
    { label: t('savedYear', { year }), value: f?.yearSaved, href: savingsHref(year + '-01-01') },
    {
      label: t('canSave'),
      value: f?.capacity,
      href: {
        pathname: '/monthly-activity' as const,
        params: {
          from: shiftMonth(home.monthKey, -3) + '-01',
          through: new Date(Date.parse(home.monthKey + '-01') - 86400000)
            .toISOString()
            .slice(0, 10),
        },
      },
    },
  ];
  const stack = fontScale >= 1.3 || figures.some((fig) => Math.abs(fig.value ?? 0) >= 100000);
  const shortComparisonText = model.comparison
    ? model.comparison.kind === 'same'
      ? t('noChange')
      : t(model.comparison.kind === 'less' ? 'amountLess' : 'amountMore', {
          amount: formatFigureParts(model.comparison.delta, home.currencyCode, { decimals: 0 })
            .text,
        })
    : null;

  const stripItems: HomeCategoryItem[] = [
    ...model.categories.map((cat) => ({
      ...cat,
      label: fixtureCategoryName(categoryLabel(cat.label)),
    })),
    ...(model.refunded > 0
      ? [
          {
            id: 'refunded',
            label: t('refunded'),
            value: model.refunded,
            color: NEUTRAL_MARK_BG,
            categoryKey: 'transfer',
          },
        ]
      : []),
  ];

  const categoryColorMap = new Map<string, string>(
    home.categories.map((c) => [c.name.toLowerCase(), c.color]),
  );

  const primaryAttention = model.attention[0] ?? null;
  const extraAttentionCount = Math.max(0, model.attention.length - 1);

  const visibleDayTransactions = dayFeed ? dayFeed.transactions.slice(0, MAX_DAY_ROWS) : [];
  const hiddenDayTransactions = dayFeed
    ? Math.max(0, dayFeed.transactions.length - MAX_DAY_ROWS)
    : 0;
  const visibleUpcoming = model.upcomingCharges.slice(
    0,
    f?.expected ? undefined : MAX_UPCOMING_ROWS,
  );
  const hiddenUpcoming = Math.max(0, model.upcomingCharges.length - visibleUpcoming.length);

  return (
    <View
      onLayout={onFirstScreenLayout}
      style={[styles.screen, { backgroundColor: colors.canvas }]}
    >
      <PageLight first={model.pageLight?.first} second={model.pageLight?.second} height={420} />

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[
          styles.content,
          { paddingTop: insets.top + 6, paddingBottom: insets.bottom + 36 },
        ]}
        showsVerticalScrollIndicator={false}
        testID="home-screen"
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void handleRefresh()}
            tintColor={colors.ink}
          />
        }
      >
        {/* Transparent floating glass header over PageLight */}
        <View style={styles.header}>
          {primaryAttention ? (
            <GlassButton
              onPress={() => {
                if (extraAttentionCount === 0 && primaryAttention.kind === 'review') {
                  router.push('/review');
                } else {
                  setAttentionOpen(true);
                }
              }}

              testID={
                extraAttentionCount === 0 && primaryAttention.kind === 'review'
                  ? 'start-review'
                  : 'home-attention'
              }
            >
              {primaryAttention.kind === 'review' ? (
                <>
                  {model.reviewMarks.length > 0 ? (
                    <View style={styles.fan}>
                      {model.reviewMarks.map((item, idx) => (
                        <View
                          key={`${item.name}-${idx}`}
                          style={[
                            idx > 0 && styles.fanOverlap,
                            { transform: [{ rotate: idx === 1 ? '6deg' : '0deg' }] },
                          ]}
                        >
                          <Sticker
                            name={item.name}
                            category={item.category}
                            categoryColor={item.categoryColor}
                            size={24}
                            surface="raised"
                            ringWidth={1.8}
                            flat
                          />
                        </View>
                      ))}
                    </View>
                  ) : (
                    <SymbolView name="checkmark.circle" size={16} tintColor={colors.ink} />
                  )}
                  <Text
                    maxFontSizeMultiplier={1.3}
                    numberOfLines={1}
                    style={[styles.pillText, { color: colors.ink }]}
                  >
                    {t('reviewCount', { count: primaryAttention.count ?? home.reviewCount })}
                  </Text>
                </>
              ) : (
                <>
                  <SymbolView
                    name="exclamationmark.triangle.fill"
                    size={15}
                    tintColor={
                      primaryAttention.tone === 'critical' ? colors.critical : colors.warning
                    }
                  />
                  <Text
                    maxFontSizeMultiplier={1.3}
                    numberOfLines={1}
                    style={[styles.pillText, { color: colors.ink }]}
                  >
                    {primaryAttention.kind === 'savings'
                      ? t('checkSavings')
                      : primaryAttention.kind === 'stale-account'
                        ? t('accountsNeedAttention', { count: primaryAttention.count ?? 1 })
                        : (primaryAttention.name ?? t('attentionSheetTitle'))}
                  </Text>
                </>
              )}
              {extraAttentionCount > 0 ? (
                <View style={[styles.plusBadge, { backgroundColor: colors.fill }]}>
                  <Text
                    allowFontScaling={false}
                    style={[styles.plusBadgeText, { color: colors.muted }]}
                  >
                    {t('plusMoreCount', { count: extraAttentionCount })}
                  </Text>
                </View>
              ) : null}
            </GlassButton>
          ) : (
            <View testID="home-calm-state" />
          )}

          <GlassButton
            accessibilityLabel={scope ? `${ownerLabel(scope)}, ${t('settings')}` : t('settings')}
            hitSlop={8}
            icon={scope ? 'person.fill' : 'person.2'}
            onPress={openScopeMenu}
            onLongPress={() => router.push('/settings')}

            testID="open-settings"
          ></GlassButton>
        </View>

        <View style={{ height: savedViewRoom }} />

        {error ? (
          <Text style={[styles.errorLine, { color: colors.critical }]}>
            {t('couldnTRefreshPullToRetry')}
          </Text>
        ) : null}

        <View style={styles.hero} testID="home-primary-money">
          <Text style={[styles.heroLabel, { color: colors.muted }]}>{heroLabel}</Text>
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              if (!f && model.heroMode === 'left') {
                router.push({ pathname: '/budgets', params: { month: home.monthKey } });
              } else router.push(activityHref(f ? 'net' : 'debit'));
            }}
            testID="home-hero-figure"
          >
            {heroAmount == null ? (
              <Text style={{ fontSize: 52, color: colors.muted }}>—</Text>
            ) : largeText || Math.abs(heroAmount) >= 100000 ? (
              <Text
                adjustsFontSizeToFit
                numberOfLines={1}
                style={{
                  fontSize: 56,
                  fontWeight: '700',
                  color: heroAmount < 0 ? colors.critical : colors.ink,
                }}
              >
                {formatFigureParts(heroAmount, 'ILS').text}
              </Text>
            ) : (
              <RollingFigure
                value={heroAmount}
                currencyCode="ILS"
                size="hero"
                tone={heroAmount < 0 ? 'critical' : 'default'}
                decimals={2}
                sign="auto"
                align="center"
                instant={isScrubbing}
              />
            )}
          </Pressable>
          {f && (
            <View
              style={{
                width: '100%',
                flexDirection: stack ? 'column' : 'row',
                gap: 6,
                marginTop: 10,
              }}
            >
              {figures.map((fig) => (
                <Pressable
                  disabled={fig.value == null}
                  accessibilityRole="button"
                  accessibilityLabel={
                    fig.label +
                    ', ' +
                    (fig.value == null
                      ? '—'
                      : formatFigureParts(fig.value, 'ILS', { decimals: 2 }).text)
                  }
                  key={fig.label}
                  onPress={() => router.push(fig.href)}
                  style={{
                    flex: stack ? undefined : 1,
                    flexDirection: stack ? 'row' : 'column',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: 3,
                  }}
                >
                  <Text
                    style={{
                      color: colors.muted,
                      fontSize: 13,
                      textAlign: 'center',
                      flexShrink: 1,
                    }}
                  >
                    {fig.label}
                  </Text>
                  <Text
                    adjustsFontSizeToFit
                    numberOfLines={1}
                    style={{
                      fontSize: 19,
                      fontWeight: '600',
                      fontVariant: ['tabular-nums'],
                      color: colors.ink,
                      flexShrink: 1,
                    }}
                  >
                    {fig.value == null
                      ? '—'
                      : '⁦' + formatFigureParts(fig.value, 'ILS', { decimals: 2 }).text + '⁩'}
                  </Text>
                </Pressable>
              ))}
            </View>
          )}
        </View>
        {/* The Calendar / Pace Board */}
        <View style={styles.boardWrap}>
          <MonthBoard
            model={model}
            view={boardView}
            onViewChange={(next) => {
              setBoardView(next);
              Settings.set({ homeBoardView: next });
            }}
            selectedDay={activeDay}
            onSelectDay={setSelectedDay}
            scrubDay={scrubDay}
            onScrubDay={setScrubDay}
            onPressMonth={openMonthMenu}
            onSwipeMonth={handleSwipeMonth}
          />
        </View>

        {stripItems.length > 0 ? (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.strip}
            testID="category-spending"
          >
            {stripItems.map((item, index) => {
              const amount = formatFigureParts(item.value, home.currencyCode, { decimals: 0 }).text;
              return (
                <Pressable
                  key={item.id}
                  accessibilityRole="button"
                  accessibilityLabel={item.label + ', ' + amount}
                  testID={'home-category-' + item.id}
                  style={({ pressed }) => [
                    styles.category,
                    { backgroundColor: pressed ? colors.press : colors.raised },
                  ]}
                  onPress={() =>
                    router.push(
                      item.id === 'refunded'
                        ? activityHref('credit')
                        : {
                            pathname: '/monthly-activity',
                            params: {
                              through: home.currentDate,
                              categories: JSON.stringify([item.id]),
                              owner: scope ?? undefined,
                              title: item.label,
                            },
                          },
                    )
                  }
                >
                  <Mark
                    name={item.label}
                    category={item.categoryKey}
                    categoryColor={item.color}
                    size={34}
                  />
                  {index === 0 || stripItems.length <= 2 ? (
                    <View style={{ maxWidth: 118 }}>
                      <Text
                        numberOfLines={1}
                        maxFontSizeMultiplier={1.4}
                        style={{ fontSize: 12, color: colors.muted }}
                      >
                        {item.label}
                      </Text>
                      <Text
                        maxFontSizeMultiplier={1.4}
                        style={{ fontSize: 15, fontWeight: '600', color: colors.ink }}
                      >
                        {amount}
                      </Text>
                    </View>
                  ) : null}
                </Pressable>
              );
            })}
          </ScrollView>
        ) : null}
        <View style={styles.body}>
          {/* Day Activity Section */}
          {dayFeed ? (
            <View style={styles.section} testID="home-day-feed">
              <View style={styles.sectionHead}>
                <Text
                  maxFontSizeMultiplier={1.4}
                  numberOfLines={1}
                  style={[styles.sectionTitle, { color: colors.ink }]}
                >
                  {formatDayHeading(dayFeed.date, model.today)}
                </Text>
                {dayFeed.totalIls !== null ? (
                  <Figure
                    value={dayFeed.totalIls}
                    currencyCode={home.currencyCode}
                    size="row"
                    tone="muted"
                    sign={dayFeed.totalIls > 0 ? 'always' : 'auto'}
                  />
                ) : null}
              </View>

              {visibleDayTransactions.length > 0 ? (
                <>
                  {visibleDayTransactions.map((tx) => (
                    <DetailLink
                      key={tx.id}
                      href={{ pathname: '/transaction/[id]', params: { id: tx.id } }}
                      accessibilityLabel={`${tx.merchant}, ${formatFigureParts(tx.amount, tx.currencyCode ?? home.currencyCode).text}`}
                      accessibilityRole="button"
                      style={({ pressed }) => [
                        styles.rowPress,
                        { backgroundColor: pressed ? colors.press : 'transparent' },
                      ]}
                      testID={`home-tx-${tx.id}`}
                    >
                      <ListRow
                        mark={
                          <Mark
                            name={tx.merchant}
                            category={tx.category}
                            categoryColor={categoryColorFor(tx.category, categoryColorMap)}
                            size={42}
                          />
                        }
                        title={tx.merchant}
                        amount={
                          <Figure
                            value={tx.amount}
                            currencyCode={tx.currencyCode ?? home.currencyCode}
                            size="row"
                            tone={tx.amount > 0 ? 'positive' : 'default'}
                            sign={tx.amount > 0 ? 'always' : 'auto'}
                          />
                        }
                      />
                    </DetailLink>
                  ))}
                  {hiddenDayTransactions > 0 ? (
                    <DetailLink
                      href={activityHref('net', dayFeed.date)}
                      accessibilityLabel={t('moreCount', { count: hiddenDayTransactions })}
                      accessibilityRole="button"
                      style={({ pressed }) => [styles.moreLink, { opacity: pressed ? 0.55 : 1 }]}
                    >
                      <Text
                        maxFontSizeMultiplier={1.4}
                        style={[styles.moreLinkText, { color: colors.muted }]}
                      >
                        {t('moreCount', { count: hiddenDayTransactions })}
                      </Text>
                      <DirectionalChevron direction="forward" size={12} tintColor={colors.faint} />
                    </DetailLink>
                  ) : null}
                </>
              ) : dayFeed.upcoming.length > 0 ? (
                dayFeed.upcoming.map((item) => (
                  <Pressable
                    key={item.id}
                    accessibilityRole="button"
                    onPress={() => router.push('/(tabs)/explore/recurring-payments')}
                    style={({ pressed }) => [
                      styles.rowPress,
                      { backgroundColor: pressed ? colors.press : 'transparent' },
                    ]}
                  >
                    <ListRow
                      mark={
                        <Mark
                          name={item.name}
                          category={item.category}
                          categoryColor={item.categoryColor}
                          size={42}
                        />
                      }
                      title={
                        item.kind === 'salary'
                          ? t('expectedSalary')
                          : item.kind === 'pending'
                            ? t('pending') + ' · ' + item.name
                            : item.name
                      }
                      detail={formatDayMonth(item.date)}
                      amount={
                        <Figure value={-item.amount} currencyCode={item.currencyCode} size="row" />
                      }
                    />
                  </Pressable>
                ))
              ) : (
                <Text
                  maxFontSizeMultiplier={1.6}
                  style={[styles.emptyDay, { color: colors.muted }]}
                >
                  {t('noActivityOnDay')}
                </Text>
              )}
            </View>
          ) : null}

          {/* Coming up (next 3 expected charges, late first) */}
          {visibleUpcoming.length > 0 ? (
            <View style={styles.section} testID="home-coming-up">
              <View style={styles.sectionHead}>
                <Text
                  maxFontSizeMultiplier={1.4}
                  style={[styles.sectionTitle, { color: colors.ink }]}
                >
                  {t('comingUp')}
                </Text>
                {model.stillComing > 0 ? (
                  <Figure
                    value={-model.stillComing}
                    currencyCode={home.currencyCode}
                    size="row"
                    tone="muted"
                    sign="auto"
                  />
                ) : null}
              </View>

              {visibleUpcoming.map((item) => (
                <Pressable
                  key={item.id}
                  accessibilityRole="button"
                  onPress={() => router.push('/(tabs)/explore/recurring-payments')}
                  style={({ pressed }) => [
                    styles.rowPress,
                    {
                      opacity: item.kind === 'salary' ? 0.65 : 1,
                      backgroundColor: pressed ? colors.press : 'transparent',
                    },
                  ]}
                  testID={`home-upcoming-${item.id}`}
                >
                  <ListRow
                    mark={
                      <Mark
                        name={item.name}
                        category={item.category}
                        categoryColor={item.categoryColor}
                        size={42}
                      />
                    }
                    title={
                      item.kind === 'salary'
                        ? t('expectedSalary')
                        : item.kind === 'pending'
                          ? t('pending') + ' · ' + item.name
                          : item.name
                    }
                    detail={
                      item.late
                        ? `${t('late')} · ${formatDayMonth(item.date)}`
                        : formatDayMonth(item.date)
                    }
                    detailColor={item.late ? colors.warning : colors.muted}
                    accessory={
                      item.late ? (
                        <SymbolView
                          name="clock.fill"
                          size={14}
                          tintColor={colors.warning}
                          accessibilityLabel={t('late')}
                        />
                      ) : undefined
                    }
                    amount={
                      <Figure value={-item.amount} currencyCode={item.currencyCode} size="row" />
                    }
                  />
                </Pressable>
              ))}

              {hiddenUpcoming > 0 ? (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => router.push('/(tabs)/explore/recurring-payments')}
                  style={({ pressed }) => [styles.moreLink, { opacity: pressed ? 0.55 : 1 }]}
                >
                  <Text
                    maxFontSizeMultiplier={1.4}
                    style={[styles.moreLinkText, { color: colors.muted }]}
                  >
                    {t('moreCount', { count: hiddenUpcoming })}
                  </Text>
                  <DirectionalChevron direction="forward" size={12} tintColor={colors.faint} />
                </Pressable>
              ) : null}
            </View>
          ) : null}

          {/* This month: Income, Spent with comparison, Still coming (or Left over) */}
          <View style={styles.section} testID="home-this-month">
            <View style={styles.sectionHead}>
              <Text
                maxFontSizeMultiplier={1.4}
                style={[styles.sectionTitle, { color: colors.ink }]}
              >
                {t('thisMonth2')}
              </Text>
            </View>

            <View style={styles.summaryRow}>
              <DetailLink
                href={activityHref('credit')}
                testID="home-credit"
                accessibilityRole="button"
                accessibilityLabel={`${t('homeCredits')}, ${formatFigureParts(model.income, home.currencyCode, { decimals: 0 }).text}`}
                style={({ pressed }) => [
                  styles.summaryCell,
                  largeText && styles.summaryCellWide,
                  { opacity: pressed ? 0.6 : 1 },
                ]}
              >
                <Text
                  maxFontSizeMultiplier={1.3}
                  numberOfLines={1}
                  style={[styles.summaryLabel, { color: colors.muted }]}
                >
                  {t('homeCredits')}
                </Text>
                <Figure
                  value={model.income}
                  currencyCode={home.currencyCode}
                  size="sm"
                  decimals={0}
                  sign="never"
                />
              </DetailLink>

              <DetailLink
                href={activityHref('debit')}
                testID="home-expenses"
                accessibilityRole="button"
                accessibilityLabel={`${t('homeDebits')}, ${formatFigureParts(model.spent, home.currencyCode, { decimals: 0 }).text}${shortComparisonText ? ', ' + shortComparisonText : ''}`}
                style={({ pressed }) => [
                  styles.summaryCell,
                  largeText && styles.summaryCellWide,
                  { opacity: pressed ? 0.6 : 1 },
                ]}
              >
                <Text
                  maxFontSizeMultiplier={1.3}
                  numberOfLines={1}
                  style={[styles.summaryLabel, { color: colors.muted }]}
                >
                  {t('homeDebits')}
                </Text>
                <Figure
                  value={model.spent}
                  currencyCode={home.currencyCode}
                  size="sm"
                  decimals={0}
                  sign="never"
                />
                {shortComparisonText ? (
                  <Text
                    maxFontSizeMultiplier={1.25}
                    numberOfLines={1}
                    style={[
                      styles.summaryMeta,
                      {
                        color: model.comparison?.kind === 'less' ? colors.positive : colors.muted,
                      },
                    ]}
                  >
                    {shortComparisonText}
                  </Text>
                ) : null}
              </DetailLink>

              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  if (model.monthKind === 'past') {
                    router.push(activityHref('net'));
                  } else {
                    router.push('/(tabs)/explore/recurring-payments');
                  }
                }}
                style={({ pressed }) => [
                  styles.summaryCell,
                  largeText && styles.summaryCellWide,
                  { opacity: pressed ? 0.6 : 1 },
                ]}
                testID="home-net"
              >
                <Text
                  maxFontSizeMultiplier={1.3}
                  numberOfLines={1}
                  style={[styles.summaryLabel, { color: colors.muted }]}
                >
                  {model.monthKind === 'past' ? t('leftOver') : t('stillComing')}
                </Text>
                <Figure
                  value={model.monthKind === 'past' ? model.leftOver : model.stillComing}
                  currencyCode={home.currencyCode}
                  size="sm"
                  decimals={0}
                  tone={model.monthKind === 'past' && model.leftOver > 0 ? 'positive' : 'default'}
                  sign={model.monthKind === 'past' ? 'auto' : 'never'}
                />
              </Pressable>
            </View>

            {/* All activity link */}
            <Pressable
              accessibilityRole="button"
              onPress={() => router.navigate('/(tabs)/activity')}
              style={({ pressed }) => [
                styles.allActivityRow,
                { backgroundColor: pressed ? colors.press : 'transparent' },
              ]}
              testID="home-all-activity"
            >
              <Text
                maxFontSizeMultiplier={1.4}
                style={[styles.allActivityText, { color: colors.ink }]}
              >
                {t('allActivity')}
              </Text>
              <DirectionalChevron direction="forward" size={13} tintColor={colors.faint} />
            </Pressable>
          </View>
        </View>
      </ScrollView>

      <BottomFade />

      {/* Attention Sheet when multiple items wait (review, over budget, stale accounts) */}
      <AttentionSheet
        visible={attentionOpen}
        items={model.attention}
        home={home}
        colors={colors}
        onClose={() => setAttentionOpen(false)}
      />
    </View>
  );
}

function AttentionSheet({
  visible,
  items,
  home,
  colors,
  onClose,
}: {
  visible: boolean;
  items: readonly HomeAttentionEntry[];
  home: HomeData;
  colors: AppColors;
  onClose: () => void;
}) {
  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}
    >
      <View style={[styles.sheet, { backgroundColor: colors.raised }]}>
        <View style={styles.sheetHeader}>
          <Text style={[styles.sheetTitle, { color: colors.ink }]}>{t('attentionSheetTitle')}</Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('done')}
            onPress={onClose}
            style={({ pressed }) => [
              styles.sheetClose,
              { backgroundColor: colors.fill, opacity: pressed ? 0.6 : 1 },
            ]}
          >
            <SymbolView name="xmark" size={14} tintColor={colors.ink} />
          </Pressable>
        </View>

        <View style={styles.sheetList}>
          {items.map((item) => {
            const onPress = () => {
              onClose();
              if (item.kind === 'savings' && home.homeFinance?.pair)
                router.push({
                  pathname: '/monthly-activity',
                  params: {
                    categories: JSON.stringify(['savings']),
                    from: home.homeFinance.pair.from,
                    through: home.homeFinance.pair.to,
                    title: t('checkSavings'),
                  },
                });
              else if (item.kind === 'review') router.push('/review');
              else if (item.kind === 'stale-account') router.push('/accounts-attention');
              else router.push({ pathname: '/budgets', params: { month: home.monthKey } });
            };
            const title =
              item.kind === 'savings'
                ? t('checkSavings')
                : item.kind === 'review'
                  ? t('transactionsToReview', { count: item.count ?? home.reviewCount })
                  : item.kind === 'stale-account'
                    ? t('accountsNeedAttention', { count: item.count ?? 1 })
                    : item.kind === 'budget-over' && item.amount !== undefined
                      ? `${item.name} · ${t('amountOver', {
                          amount: formatFigureParts(item.amount, home.currencyCode, { decimals: 0 })
                            .text,
                        })}`
                      : (item.name ?? t('budgets'));
            const iconName =
              item.kind === 'review'
                ? 'checkmark.circle.fill'
                : item.kind === 'stale-account'
                  ? 'arrow.trianglehead.2.clockwise.rotate.90'
                  : 'exclamationmark.triangle.fill';
            const tint =
              item.tone === 'critical'
                ? colors.critical
                : item.tone === 'warning'
                  ? colors.warning
                  : colors.ink;
            const testID =
              item.kind === 'review'
                ? 'start-review'
                : item.kind === 'stale-account'
                  ? 'account-attention'
                  : 'budget-attention';

            return (
              <Pressable
                key={item.id}
                accessibilityRole="button"
                accessibilityLabel={title}
                onPress={onPress}
                testID={testID}
                style={({ pressed }) => [
                  styles.sheetRow,
                  { backgroundColor: pressed ? colors.press : colors.fill },
                ]}
              >
                <SymbolView name={iconName} size={18} tintColor={tint} />
                <Text style={[styles.sheetRowTitle, { color: colors.ink }]} numberOfLines={2}>
                  {title}
                </Text>
                <DirectionalChevron direction="forward" size={12} tintColor={colors.faint} />
              </Pressable>
            );
          })}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    position: 'relative',
  },
  scroll: {
    flex: 1,
  },
  content: {
    flexGrow: 1,
  },
  loadingWrap: {
    flexGrow: 1,
    paddingHorizontal: 20,
  },
  mutedCenter: {
    fontSize: 15,
    textAlign: 'center',
    marginTop: 24,
  },
  header: {
    height: 44,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    zIndex: 6,
  },
  fan: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  fanOverlap: {
    marginStart: -9,
  },
  pillText: {
    fontSize: 16,
    lineHeight: 20,
    fontWeight: '600',
    letterSpacing: -0.2,
  },
  plusBadge: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 10,
  },
  plusBadgeText: {
    fontSize: 12,
    lineHeight: 15,
    fontWeight: '600',
  },
  errorLine: {
    fontSize: 13,
    lineHeight: 18,
    textAlign: 'center',
    marginTop: 8,
    paddingHorizontal: 20,
  },
  hero: {
    alignItems: 'center',
    paddingHorizontal: 20,
    marginTop: 10,
  },
  heroLabel: {
    fontSize: 16,
    lineHeight: 21,
    fontWeight: '500',
    marginBottom: 2,
    textAlign: 'center',
  },
  heroSub: {
    fontSize: 16,
    lineHeight: 21,
    marginTop: 3,
    textAlign: 'center',
  },
  heroSubSpacer: {
    height: 24,
  },
  boardWrap: {
    marginTop: 22,
  },
  body: {
    paddingHorizontal: 20,
  },
  section: {
    marginTop: 26,
  },
  sectionHead: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    marginBottom: 6,
    gap: 12,
  },
  sectionTitle: {
    fontSize: 22,
    lineHeight: 28,
    fontWeight: '700',
    letterSpacing: -0.5,
    flexShrink: 1,
  },
  rowPress: {
    marginHorizontal: -20,
    paddingHorizontal: 20,
  },
  emptyDay: {
    fontSize: 15,
    lineHeight: 20,
    paddingVertical: 14,
  },
  moreLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingVertical: 10,
    alignSelf: 'flex-start',
  },
  moreLinkText: {
    fontSize: 15,
    lineHeight: 20,
    fontWeight: '500',
  },
  summaryRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
    marginTop: 8,
  },
  summaryCell: {
    flexGrow: 1,
    flexBasis: 100,
    gap: 3,
    paddingVertical: 4,
  },
  summaryCellWide: {
    flexBasis: '100%',
  },
  summaryLabel: {
    fontSize: 13,
    lineHeight: 17,
    fontWeight: '500',
  },
  summaryMeta: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '500',
  },
  strip: { paddingHorizontal: 20, paddingTop: 14, gap: 8 },
  category: { flexDirection: 'row', alignItems: 'center', gap: 7, padding: 6, borderRadius: 16 },
  allActivityRow: {
    marginTop: 18,
    marginHorizontal: -20,
    paddingHorizontal: 20,
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  allActivityText: {
    fontSize: 17,
    lineHeight: 22,
    fontWeight: '600',
  },
  sheet: {
    flex: 1,
    padding: 20,
  },
  sheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 18,
  },
  sheetTitle: {
    fontSize: 20,
    lineHeight: 26,
    fontWeight: '700',
    letterSpacing: -0.4,
  },
  sheetClose: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sheetList: {
    gap: 10,
  },
  sheetRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 15,
    borderRadius: 18,
    borderCurve: 'continuous',
  },
  sheetRowTitle: {
    flex: 1,
    fontSize: 16,
    lineHeight: 21,
    fontWeight: '600',
  },
});
