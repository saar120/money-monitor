import * as Haptics from 'expo-haptics';
import { Stack } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useEffect, useState, type ComponentProps } from 'react';
import {
  ActionSheetIOS,
  I18nManager,
  Pressable,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useCategoryColor } from '@/activity/category-colors';
import { budgetHeadline } from '@/design/home-model';
import { categorySymbolName } from '@/design/Mark';
import { CLEAR_HEADER } from '@/design/clear-header';
import { PageLight } from '@/design/PageLight';
import { RollingFigure } from '@/design/RollingFigure';
import { NEUTRAL_MARK_BG, spring } from '@/design/tokens';
import { LARGE_TEXT } from '@/ListRow';
import { Text } from '@/LocalizedText';
import { t } from '@/localization';
import { currentLocale } from '@/locale-state';
import type { ExploreMonth } from '@/mobile-api';
import { useAppColors } from '@/theme';
import { formatDayMonth, isolate, wholeAmount } from './format';
import { Layer, useLayerTones } from './Layer';
import {
  bySpent,
  closedHeights,
  LAYER,
  LAYER_CLOSED,
  LAYER_HEAD,
  layerState,
  openHeights,
} from './layers.ts';
import { Purchases } from './Purchases';

type Budget = ExploreMonth['budgets'][number];
/** Room for the transparent header under the status bar. */
const HEADER = 52;
/** The open figure is 52 points of the hero's 68. */
const OPEN_SCALE = 52 / 68;

function formatMonth(month: string, year?: 'numeric') {
  return new Intl.DateTimeFormat(currentLocale(), { month: 'long', year, timeZone: 'UTC' }).format(
    new Date(`${month}-01T12:00:00Z`),
  );
}

/** Back button and the month, over the light. */
export function BudgetsHeader({
  month,
  months,
  onSelect,
}: {
  month?: string;
  months?: string[];
  onSelect?: (month: string) => void;
}) {
  const colors = useAppColors();
  const openMenu = () => {
    const newest = [...(months ?? [])].reverse();
    const options = [...newest.map((item) => formatMonth(item, 'numeric')), t('cancel')];
    ActionSheetIOS.showActionSheetWithOptions(
      { title: t('chooseMonth'), options, cancelButtonIndex: options.length - 1 },
      (index) => {
        const picked = newest[index];
        if (picked && picked !== month) onSelect?.(picked);
      },
    );
  };
  return (
    <Stack.Screen
      options={{
        title: '',
        ...CLEAR_HEADER,
        headerTintColor: colors.ink,
        headerTitle: month
          ? () => (
              <Pressable
                accessibilityLabel={formatMonth(month)}
                accessibilityRole="button"
                hitSlop={12}
                onPress={openMenu}
                style={({ pressed }) => [styles.month, { opacity: pressed ? 0.6 : 1 }]}
                testID="budgets-month-picker"
              >
                <Text maxFontSizeMultiplier={1.3} style={[styles.monthText, { color: colors.ink }]}>
                  {formatMonth(month)}
                </Text>
                <SymbolView name="chevron.down" size={11} tintColor={colors.muted} />
              </Pressable>
            )
          : undefined,
      }}
    />
  );
}

export function BudgetsPage({ month, today }: { month: ExploreMonth; today: string }) {
  const colors = useAppColors();
  const categoryColor = useCategoryColor();
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  const { height: screen, fontScale } = useWindowDimensions();
  const large = fontScale >= LARGE_TEXT;
  const [viewport, setViewport] = useState(0);
  const [hero, setHero] = useState(0);
  const [bodyHeight, setBodyHeight] = useState(0);
  const [openName, setOpenName] = useState<string | null>(null);
  // The layer opened last keeps following the drag while it springs back.
  const [lastName, setLastName] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const drag = useSharedValue(0);

  const budgets = bySpent(month.budgets);
  const open = budgets.findIndex((budget) => budget.name === openName);
  const last = budgets.findIndex((budget) => budget.name === lastName);
  const selected: Budget | undefined = budgets[open];
  const headline = budgetHeadline(month.budgets, month.month, today);

  const colorOf = (budget: Budget) => {
    if (budget.categoryNames?.length === 0) return NEUTRAL_MARK_BG;
    const category = budget.categoryNames?.[0] ?? budget.name;
    return (
      month.categories.find((item) => item.name === category)?.color ?? categoryColor(category)
    );
  };

  const top = insets.top + HEADER;
  const textScale = large ? Math.min(fontScale, 1.8) : 1;
  const closed = closedHeights(
    budgets.map((budget) => budget.spent),
    {
      area: viewport - top - hero,
      inset: insets.bottom,
      min: Math.round(LAYER * textScale),
      fixed: large,
    },
  );
  const heights =
    open < 0
      ? closed
      : openHeights(budgets.length, open, {
          openHeight: LAYER_HEAD + bodyHeight,
          inset: insets.bottom,
          min: Math.round(LAYER_CLOSED * textScale),
        });
  const offsets = heights.map((_, i) => heights.slice(0, i).reduce((sum, h) => sum + h, 0));
  const stack = Math.max(
    viewport - top - hero,
    heights.reduce((sum, h) => sum + h, 0),
  );

  const scale = useSharedValue(1);
  useEffect(() => {
    const target = open < 0 ? 1 : OPEN_SCALE;
    scale.set(reduced ? target : withSpring(target, spring.settle));
  }, [open, reduced, scale]);
  const figureStyle = useAnimatedStyle(() => ({ transform: [{ scale: scale.get() }] }));

  const toggle = (name: string) => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    setOpenName((current) => (current === name ? null : name));
    setLastName(name);
  };

  const state = selected ? layerState(selected) : null;
  const over = selected ? state?.kind === 'over' : headline.over;
  const value = selected ? Math.abs(selected.remaining) : Math.abs(headline.left);
  const label = selected
    ? t(over ? 'overInBudget' : 'leftForBudget', { name: selected.name })
    : t(headline.labelKey);

  // The light takes the open budget's colour, else those of the two largest.
  const lit = selected
    ? [selected, ...budgets.filter((budget) => budget !== selected).slice(-1)]
    : budgets.slice(-2).reverse();

  return (
    <View
      style={[styles.screen, { backgroundColor: colors.canvas }]}
      onLayout={(event) => setViewport(event.nativeEvent.layout.height)}
    >
      <PageLight first={lit[0] ? colorOf(lit[0]) : null} second={lit[1] ? colorOf(lit[1]) : null} />
      <ScrollView
        alwaysBounceVertical={false}
        contentContainerStyle={{ paddingTop: top }}
        contentInsetAdjustmentBehavior="never"
        showsVerticalScrollIndicator={false}
        testID="budgets-screen"
      >
        {budgets.length ? (
          <>
            <View style={styles.hero} onLayout={(e) => setHero(e.nativeEvent.layout.height)}>
              <Text
                maxFontSizeMultiplier={1.3}
                style={[styles.label, { color: over ? colors.critical : colors.muted }]}
              >
                {label}
              </Text>
              <Animated.View
                style={[
                  { transformOrigin: I18nManager.isRTL ? 'right center' : 'left center' },
                  figureStyle,
                ]}
              >
                <RollingFigure
                  align="start"
                  currencyCode={month.currencyCode}
                  sign="never"
                  tone={over ? 'critical' : 'default'}
                  value={value}
                />
              </Animated.View>
              <Text maxFontSizeMultiplier={1.3} style={[styles.sub, { color: colors.muted }]}>
                {selected ? (
                  t('spentOfLimit', {
                    spent: isolate(wholeAmount(selected.spent, month.currencyCode).text),
                    limit: isolate(wholeAmount(selected.limit, month.currencyCode).text),
                  })
                ) : headline.perDay !== null ? (
                  <>
                    <Text style={{ color: colors.ink, fontWeight: '600' }}>
                      {t('amountADay', {
                        amount: isolate(wholeAmount(headline.perDay, month.currencyCode).text),
                      })}
                    </Text>{' '}
                    {t('perDayUntil', { date: formatDayMonth(headline.endOfMonthDate) })}
                  </>
                ) : (
                  ' '
                )}
              </Text>
            </View>
            {viewport && hero ? (
              <View style={{ height: stack }}>
                {budgets.map((budget, i) => (
                  <BudgetLayer
                    key={budget.name}
                    budget={budget}
                    color={colorOf(budget)}
                    month={month}
                    y={offsets[i]!}
                    visible={heights[i]!}
                    height={stack + screen}
                    open={i === open}
                    follows={last >= 0 && i >= last}
                    drag={drag}
                    attempt={attempt}
                    onToggle={() => toggle(budget.name)}
                    onRetry={() => setAttempt((n) => n + 1)}
                    onBodyHeight={setBodyHeight}
                  />
                ))}
              </View>
            ) : null}
          </>
        ) : (
          <NoBudgets height={viewport - top} />
        )}
      </ScrollView>
    </View>
  );
}

function BudgetLayer({
  budget,
  month,
  attempt,
  onRetry,
  onBodyHeight,
  ...layer
}: {
  budget: Budget;
  month: ExploreMonth;
  attempt: number;
  onRetry: () => void;
  onBodyHeight: (height: number) => void;
} & Pick<
  ComponentProps<typeof Layer>,
  'color' | 'y' | 'visible' | 'height' | 'open' | 'follows' | 'drag' | 'onToggle'
>) {
  const { ink } = useLayerTones(layer.color);
  const glyph =
    budget.categoryNames?.length === 0
      ? undefined
      : categorySymbolName(budget.categoryNames?.[0] ?? budget.name);
  return (
    <Layer
      {...layer}
      budget={budget}
      currencyCode={month.currencyCode}
      icon={glyph ?? 'wallet.pass'}
      name={budget.name}
    >
      {layer.open ? (
        <View
          style={styles.body}
          onLayout={(event) => onBodyHeight(event.nativeEvent.layout.height)}
        >
          <View style={[styles.track, { backgroundColor: `${ink}2e` }]}>
            <View
              style={[
                styles.fill,
                { backgroundColor: `${ink}b3`, width: `${clamp(budget.usedPercent)}%` },
              ]}
            />
            <View
              style={[
                styles.today,
                { backgroundColor: ink, start: `${clamp(budget.elapsedPercent)}%` },
              ]}
            />
          </View>
          {budget.categoryNames === null ? (
            <Text style={[styles.note, { color: ink }]}>
              {t('updateMoneyMonitorOnYourMacToLoadThisBudgetSTransactions')}
            </Text>
          ) : (
            <Purchases
              key={attempt}
              categories={budget.categoryNames}
              currencyCode={month.currencyCode}
              ink={ink}
              month={month.month}
              name={budget.name}
              onRetry={onRetry}
            />
          )}
        </View>
      ) : null}
    </Layer>
  );
}

const clamp = (percent: number) => Math.max(0, Math.min(100, percent));

function NoBudgets({ height }: { height: number }) {
  const colors = useAppColors();
  return (
    <View style={[styles.empty, { minHeight: Math.max(height, 0) }]}>
      {[0.5, 0.64, 0.78].map((at) => (
        <FadedLayer key={at} top={height * at} height={height} />
      ))}
      <Text style={[styles.emptyTitle, { color: colors.ink }]}>{t('noBudgetsForThisMonth')}</Text>
      <Text style={[styles.sub, { color: colors.muted }]}>{t('budgetsAreSetOnYourMac')}</Text>
    </View>
  );
}

function FadedLayer({ top, height }: { top: number; height: number }) {
  const tones = useLayerTones(NEUTRAL_MARK_BG);
  return (
    <View
      style={[styles.faded, { top, height, backgroundColor: tones.top, boxShadow: tones.shadow }]}
    />
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  month: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  monthText: { fontSize: 17, fontWeight: '600' },
  hero: { paddingHorizontal: 22, paddingTop: 8, paddingBottom: 22 },
  label: { fontSize: 15, lineHeight: 20, textAlign: 'auto', alignSelf: 'flex-start' },
  sub: { marginTop: 4, fontSize: 15, lineHeight: 22, alignSelf: 'flex-start' },
  body: { paddingBottom: 12 },
  track: { height: 6, borderRadius: 3, marginHorizontal: 22, marginTop: 4, marginBottom: 10 },
  fill: { height: '100%', borderRadius: 3 },
  today: { position: 'absolute', top: -2, width: 2, height: 10, borderRadius: 1 },
  note: { paddingHorizontal: 22, paddingVertical: 16, fontSize: 15, lineHeight: 20 },
  empty: { paddingHorizontal: 22, paddingTop: 48 },
  emptyTitle: { fontSize: 22, lineHeight: 28, fontWeight: '700', alignSelf: 'flex-start' },
  faded: {
    position: 'absolute',
    start: 0,
    end: 0,
    opacity: 0.4,
    borderTopStartRadius: 34,
    borderTopEndRadius: 34,
    borderCurve: 'continuous',
  },
});
