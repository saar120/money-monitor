import { makeImageFromView, type SkImage } from '@shopify/react-native-skia';
import * as Haptics from 'expo-haptics';
import { SymbolView } from 'expo-symbols';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, useColorScheme, View } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  FadeIn,
  FadeInDown,
  FadeOutUp,
  runOnJS,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import {
  calendarHeadline,
  calendarRange,
  chargesInMonth,
  monthGrid,
  PAGE_FLIP_MS,
  shiftMonth,
} from '../../src/shared/subscription-calendar.ts';
import { DirectionalChevron } from './DirectionalChevron';
import { currentLocale, t } from './localization';
import { Text } from './LocalizedText';
import { MerchantMark } from './MerchantMark';
import type { RecurringPayment } from './mobile-api';
import { formatUnsignedMoney } from './money';
import { PageTurn } from './PageTurn';
import { useAppColors } from './theme';
import { ListRow } from './ListRow';

function format(date: string, options: Intl.DateTimeFormatOptions) {
  return new Intl.DateTimeFormat(currentLocale(), { ...options, timeZone: 'UTC' }).format(
    new Date(`${date}T00:00:00Z`),
  );
}

const nextFrames = (count: number) =>
  new Promise<void>((resolve) => {
    const step = (left: number) => (left ? requestAnimationFrame(() => step(left - 1)) : resolve());
    step(count);
  });

function RollingMoney({ value }: { value: string }) {
  const colors = useAppColors();
  const reduced = useReducedMotion();
  // Digits are laid out one by one, so put a trailing Hebrew currency sign where RTL text shows it.
  const characters = [
    ...value.replace(/[\u200e\u200f\u061c]/g, '').replace(/^([\d.,]+)\s*(\D+)$/, '$2 $1'),
  ];
  return (
    <View accessible accessibilityLabel={value} style={styles.amount}>
      {characters.map((character, index) => (
        // Keyed from the end, so cents stay put when the number of digits changes.
        <Animated.Text
          key={`${characters.length - index}-${character}`}
          entering={reduced ? undefined : FadeInDown.duration(260).delay(index * 18)}
          exiting={reduced ? undefined : FadeOutUp.duration(160)}
          allowFontScaling={false}
          style={[styles.digit, { color: colors.text }]}
        >
          {character}
        </Animated.Text>
      ))}
    </View>
  );
}

export function SubscriptionCalendar({
  payments,
  asOfDate,
  onOpen,
}: {
  payments: RecurringPayment[];
  asOfDate: string;
  onOpen: (payment: RecurringPayment) => void;
}) {
  const colors = useAppColors();
  const dark = useColorScheme() === 'dark';
  const reduced = useReducedMotion();
  const [month, setMonth] = useState(asOfDate.slice(0, 7));
  // The amount and list follow once the page has landed.
  const [landedMonth, setLandedMonth] = useState(month);
  const [selectedDay, setSelectedDay] = useState<string | null>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [turning, setTurning] = useState<SkImage | null>(null);
  const [resting, setResting] = useState<SkImage | null>(null);
  const page = useRef<View>(null);
  const progress = useSharedValue(0);
  const target = useRef(month);
  const shown = useRef(month);
  const run = useRef(0);

  useEffect(
    () => () => {
      run.current++;
    },
    [],
  );

  const range = useMemo(() => calendarRange(payments, asOfDate), [asOfDate, payments]);
  const days = useMemo(() => {
    const charges = chargesInMonth(payments, month);
    return monthGrid(month).map((date) => ({
      date,
      outside: !date.startsWith(month),
      charges: charges.filter((entry) => entry.date === date),
    }));
  }, [month, payments]);
  const headline = calendarHeadline(payments, landedMonth, asOfDate);
  const entries = chargesInMonth(payments, landedMonth).filter(
    (entry) => !selectedDay || entry.date === selectedDay,
  );
  const headlineLabel =
    headline.kind === 'remaining'
      ? t('recurringRemaining')
      : t(headline.kind === 'due' ? 'recurringDueIn' : 'recurringChargedIn', {
          month: format(`${landedMonth}-01`, { month: 'long' }),
        });

  function show(next: string) {
    shown.current = next;
    setMonth(next);
    setSelectedDay(null);
  }

  function land(turn: number) {
    if (turn !== run.current) return;
    setTurning(null);
    setResting(null);
    setLandedMonth(shown.current);
  }

  // Taps move the target; a tap during a turn starts one new turn to wherever the target is.
  async function turnPage(by: 1 | -1) {
    const next = shiftMonth(target.current, by);
    if (next < range.first || next > range.last) return;
    target.current = next;
    const turn = ++run.current;
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    cancelAnimation(progress);
    if (reduced) {
      show(next);
      land(turn);
      return;
    }
    try {
      const before = await makeImageFromView(page);
      if (turn !== run.current) return;
      const forward = next > shown.current;
      progress.value = forward ? 0 : 1;
      setTurning(forward ? before : null);
      setResting(forward ? null : before);
      // The snapshot must cover the page before the month beneath it changes.
      await nextFrames(2);
      if (turn !== run.current) return;
      show(next);
      if (!forward) {
        await nextFrames(3);
        const returning = await makeImageFromView(page);
        if (turn !== run.current) return;
        setTurning(returning);
        await nextFrames(1);
      }
      if (turn !== run.current) return;
      progress.value = withTiming(
        forward ? 1 : 0,
        { duration: PAGE_FLIP_MS, easing: Easing.linear },
        (finished) => {
          if (finished) runOnJS(land)(turn);
        },
      );
    } catch {
      // Without a snapshot the month still changes, only without the turn.
      if (turn !== run.current) return;
      show(next);
      land(turn);
    }
  }

  function arrow(by: 1 | -1) {
    const disabled = by === 1 ? month >= range.last : month <= range.first;
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t(by === 1 ? 'recurringNextMonth' : 'recurringPreviousMonth')}
        testID={by === 1 ? 'calendar-next' : 'calendar-previous'}
        disabled={disabled}
        onPress={() => void turnPage(by)}
        style={[styles.arrow, disabled && styles.faded]}
      >
        <DirectionalChevron
          direction={by === 1 ? 'forward' : 'back'}
          size={15}
          tintColor={colors.secondary}
        />
      </Pressable>
    );
  }

  return (
    <View testID="subscription-calendar">
      <Animated.View key={headlineLabel} entering={reduced ? undefined : FadeIn.duration(180)}>
        <Text style={[styles.label, { color: colors.secondary }]} testID="calendar-headline">
          {headlineLabel}
        </Text>
      </Animated.View>
      <View style={styles.amounts}>
        {headline.totals.map((total) => (
          <RollingMoney
            key={total.currencyCode}
            value={formatUnsignedMoney(total.amount, total.currencyCode, true)}
          />
        ))}
      </View>

      <View style={styles.pad}>
        {[8, 4].map((offset) => (
          <View
            key={offset}
            style={[
              styles.sheet,
              {
                bottom: -offset,
                left: offset,
                right: offset,
                backgroundColor: colors.surface,
                borderColor: colors.separator,
              },
            ]}
          />
        ))}
        <View
          ref={page}
          collapsable={false}
          onLayout={({ nativeEvent: { layout } }) =>
            setSize({ width: layout.width, height: layout.height })
          }
          style={[styles.page, { backgroundColor: colors.surface, borderColor: colors.separator }]}
        >
          <View style={styles.header}>
            <Text
              accessibilityRole="header"
              maxFontSizeMultiplier={1.3}
              style={[styles.month, { color: colors.text }]}
            >
              {format(`${month}-01`, { month: 'long' })}{' '}
              <Text style={{ color: colors.tertiary, fontWeight: '400' }}>{month.slice(0, 4)}</Text>
            </Text>
            {arrow(-1)}
            {arrow(1)}
          </View>
          <View style={styles.week} accessibilityElementsHidden>
            {days.slice(0, 7).map(({ date }) => (
              <Text
                key={date}
                allowFontScaling={false}
                style={[styles.weekday, { color: colors.tertiary }]}
              >
                {format(date, { weekday: 'narrow' })}
              </Text>
            ))}
          </View>
          {[0, 1, 2, 3, 4, 5].map((week) => (
            <View key={week} style={styles.week}>
              {days.slice(week * 7, week * 7 + 7).map(({ date, outside, charges }) => {
                const today = date === asOfDate;
                const number = String(Number(date.slice(8)));
                if (!charges.length || outside)
                  return (
                    <View key={date} style={[styles.day, outside && styles.faded]}>
                      <View style={[styles.today, today && { backgroundColor: colors.text }]}>
                        <Text
                          allowFontScaling={false}
                          style={[styles.number, { color: today ? colors.surface : colors.text }]}
                        >
                          {number}
                        </Text>
                      </View>
                    </View>
                  );
                const selected = selectedDay === date;
                return (
                  <Pressable
                    key={date}
                    accessibilityRole="button"
                    accessibilityState={{ selected }}
                    accessibilityLabel={[
                      format(date, { day: 'numeric', month: 'long' }),
                      ...charges.map(
                        ({ payment, amount }) =>
                          `${payment.name} ${formatUnsignedMoney(amount, payment.currencyCode, true)}`,
                      ),
                    ].join(', ')}
                    testID={`calendar-day-${date}`}
                    onPress={() => setSelectedDay(selected ? null : date)}
                    style={[
                      styles.day,
                      styles.charge,
                      selected && { backgroundColor: colors.accentSoft },
                    ]}
                  >
                    {charges.slice(0, 2).map(({ payment }, index) => (
                      <View
                        key={`${payment.accountId}-${payment.merchantKey}`}
                        style={[
                          index > 0 && styles.overlap,
                          { transform: [{ rotate: index ? '5deg' : '-3deg' }] },
                        ]}
                      >
                        <MerchantMark name={payment.name} size={charges.length > 1 ? 21 : 29} />
                      </View>
                    ))}
                    <View
                      style={[
                        styles.badge,
                        { backgroundColor: today ? colors.text : colors.surface },
                      ]}
                    >
                      {charges.every((charge) => charge.status === 'charged') ? (
                        <SymbolView
                          name="checkmark"
                          size={7}
                          weight="bold"
                          tintColor={colors.positive}
                        />
                      ) : null}
                      <Text
                        allowFontScaling={false}
                        style={[
                          styles.badgeNumber,
                          { color: today ? colors.surface : colors.text },
                        ]}
                      >
                        {number}
                      </Text>
                    </View>
                  </Pressable>
                );
              })}
            </View>
          ))}
        </View>
        {size.width ? (
          <PageTurn
            turning={turning}
            resting={resting}
            progress={progress}
            width={size.width}
            height={size.height}
            paper={dark ? [58, 66, 60] : [253, 253, 251]}
          />
        ) : null}
        <View pointerEvents="none" style={styles.rings}>
          {Array.from({ length: 12 }, (_, ring) => (
            <View key={ring} style={styles.ring}>
              <View style={styles.ringShine} />
            </View>
          ))}
        </View>
      </View>

      {entries.map((entry) => (
        <Pressable
          key={`${entry.payment.accountId}-${entry.payment.currencyCode}-${entry.payment.merchantKey}-${entry.date}`}
          accessibilityRole="button"
          accessibilityHint={t('recurringOpenDetails')}
          onPress={() => onOpen(entry.payment)}
        >
          <ListRow
            mark={<MerchantMark name={entry.payment.name} size={36} />}
            title={entry.payment.name}
            amount={formatUnsignedMoney(entry.amount, entry.payment.currencyCode, true)}
          >
            <View style={styles.dateRow}>
              <Text style={[styles.date, { color: colors.secondary }]}>
                {format(entry.date, { weekday: 'long', day: 'numeric', month: 'short' })}
              </Text>
              {entry.status === 'charged' ? (
                <SymbolView
                  name="checkmark"
                  size={10}
                  weight="bold"
                  tintColor={colors.positive}
                  accessibilityLabel={t('recurringCharged')}
                />
              ) : null}
            </View>
          </ListRow>
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  label: { fontSize: 14, textAlign: 'center' },
  amounts: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    columnGap: 20,
    marginTop: 2,
  },
  amount: { flexDirection: 'row', direction: 'ltr' },
  digit: { fontSize: 38, fontWeight: '700', letterSpacing: -1, fontVariant: ['tabular-nums'] },
  pad: { marginTop: 26, marginBottom: 26 },
  sheet: {
    position: 'absolute',
    height: 40,
    borderRadius: 18,
    borderWidth: StyleSheet.hairlineWidth,
  },
  page: {
    borderRadius: 18,
    borderWidth: StyleSheet.hairlineWidth,
    paddingTop: 16,
    paddingBottom: 10,
    paddingHorizontal: 8,
  },
  header: { flexDirection: 'row', alignItems: 'center', paddingStart: 10 },
  month: { flex: 1, fontSize: 18, fontWeight: '700' },
  arrow: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  faded: { opacity: 0.35 },
  week: { flexDirection: 'row' },
  weekday: { flex: 1, textAlign: 'center', fontSize: 12, paddingBottom: 4 },
  day: { flex: 1, height: 44, alignItems: 'center', justifyContent: 'center' },
  charge: { flexDirection: 'row', borderRadius: 12 },
  overlap: { marginStart: -4 },
  today: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  number: { fontSize: 15, fontVariant: ['tabular-nums'] },
  badge: {
    position: 'absolute',
    bottom: 2,
    start: '58%',
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 3,
    borderRadius: 7,
  },
  badgeNumber: { fontSize: 10, fontWeight: '700', fontVariant: ['tabular-nums'] },
  rings: {
    position: 'absolute',
    top: -9,
    left: 26,
    right: 26,
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  ring: { width: 5, height: 19, borderRadius: 3, backgroundColor: '#85888E' },
  ringShine: {
    width: 2,
    height: 15,
    marginTop: 2,
    marginLeft: 1.5,
    borderRadius: 1,
    backgroundColor: '#E9EAEC',
  },
  dateRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  date: { fontSize: 13 },
});
