import { I18nManager, Pressable, StyleSheet, View } from 'react-native';
import { SymbolView } from 'expo-symbols';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  FadeIn,
  useAnimatedStyle,
  useSharedValue,
  useReducedMotion,
  withTiming,
  withSpring,
  withDelay,
  type SharedValue,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { Sticker } from '@/design/Mark';
import { spring, PHONE_CARD } from '@/design/tokens';
import type { calendarLayout } from '@/design/calendar-layout';
import { useCategoryColor } from '@/activity/category-colors';
import { Text } from '@/LocalizedText';
import { t } from '@/localization';
import { formatUnsignedMoney } from '@/money';
import { useAppColors } from '@/theme';
import { dateLabel } from './PaymentRow';
import type { monthView } from './model.ts';
export type MonthProps = {
  month: string;
  today: string;
  direction: 0 | 1 | -1;
  range: { first: string; last: string };
  turn: (step: 1 | -1) => void;
  selected: number | null;
  select: (day: number) => void;
  byDay: ReturnType<typeof monthView>['byDay'];
};
type Props = MonthProps & {
  layout: ReturnType<typeof calendarLayout>;
  width: number;
  exitSide: SharedValue<number>;
};
const mirror = I18nManager.isRTL ? -1 : 1;
function arrival(index: number, side: number) {
  return () => {
    'worklet';
    const pop = (value: number) =>
      withDelay(Math.min(index * 12, 120), withSpring(value, spring.pop));
    return {
      initialValues: { opacity: 0, transform: [{ translateX: 18 * side }, { scale: 0.7 }] },
      animations: { opacity: pop(1), transform: [{ translateX: pop(0) }, { scale: pop(1) }] },
    };
  };
}
export function MonthMarks({
  month,
  today,
  direction,
  range,
  turn,
  selected,
  select,
  byDay,
  layout,
  width,
  exitSide,
}: Props) {
  const c = useAppColors(),
    color = useCategoryColor(),
    reduced = useReducedMotion();
  const drag = useSharedValue(0);
  const moving = useAnimatedStyle(() => ({ transform: [{ translateX: drag.get() }] }));
  const pan = Gesture.Pan()
    .activeOffsetX([-14, 14])
    .failOffsetY([-12, 12])
    .onUpdate(({ translationX: x }) => {
      if (!reduced) drag.set(x - Math.sign(x) * Math.max(0, Math.abs(x) - width / 3) * 0.75);
    })
    .onFinalize(({ translationX: x, velocityX: v }, success) => {
      const step = x * mirror < 0 ? 1 : -1;
      if (
        success &&
        (Math.abs(x) > width / 3 || v * Math.sign(x) > 550) &&
        (step === 1 ? month < range.last : month > range.first)
      )
        scheduleOnRN(turn, step);
      else drag.set(reduced ? 0 : withSpring(0, spring.settle));
    });
  function leave() {
    'worklet';
    const x = drag.get(),
      timing = { duration: 110 };
    return {
      initialValues: { opacity: 1, transform: [{ translateX: x }, { scale: 1 }] },
      animations: {
        opacity: withTiming(0, timing),
        transform: [
          { translateX: withTiming(x + 18 * exitSide.get(), timing) },
          { scale: withTiming(0.96, timing) },
        ],
      },
    };
  }
  const { cellWidth: w, cellHeight: h, weeks } = layout;
  const animate = direction !== 0 && !reduced;
  let index = 0;
  return (
    <GestureDetector gesture={pan}>
      <Animated.View exiting={reduced ? undefined : leave} style={[s.layer, moving]}>
        {layout.cells.map(({ day, date, x, y, inMonth }) => {
          const group = inMonth ? byDay.get(day) : undefined;
          const entries = group?.entries ?? [],
            multi = entries.length > 1;
          const size = weeks === 6 ? (multi ? 27 : 34) : multi ? 31 : 40;
          const now = date === today;
          const status = group?.allCharged ? t('recurringCharged') : group?.late ? t('late') : '';
          const label = [
            dateLabel(date),
            ...entries.map(
              ({ payment, amount }) =>
                payment.name + ' ' + formatUnsignedMoney(amount, payment.currencyCode, true),
            ),
            status,
          ]
            .filter(Boolean)
            .join(', ');
          return (
            <Pressable
              key={date}
              disabled={!group}
              accessible={inMonth}
              accessibilityRole="button"
              accessibilityLabel={label}
              accessibilityState={{ selected: inMonth && selected === day }}
              onPress={() => select(day)}
              testID={inMonth ? 'subscription-day-' + day : undefined}
              style={[
                s.cell,
                { start: x - w / 2, top: y - h / 2 - PHONE_CARD.gridTop, width: w, height: h },
              ]}
            >
              {inMonth && selected === day && (
                <View style={[s.pill, { backgroundColor: c.fill }]} />
              )}
              {group ? (
                <Animated.View
                  entering={animate ? arrival(index++, direction * mirror) : undefined}
                  style={s.stack}
                >
                  {entries.slice(0, 2).map(({ payment: p }, i) => (
                    <View key={i} style={i ? s.overlap : undefined}>
                      <Sticker
                        name={p.name}
                        category={p.category}
                        categoryColor={color(p.category ?? '')}
                        size={size}
                        surface="raised"
                        tilt={(day % 2 ? 5 : -5) * (i ? -1 : 1)}
                        ghost={entries.every((e) => e.status === 'expected')}
                      />
                      {i === 1 && entries.length > 2 && (
                        <View style={[s.more, { backgroundColor: c.fill }]}>
                          <Text allowFontScaling={false} style={[s.small, { color: c.ink }]}>
                            {'\u200e'}+{entries.length - 1}
                          </Text>
                        </View>
                      )}
                    </View>
                  ))}
                  <View
                    style={[
                      s.badge,
                      { backgroundColor: now ? c.ink : c.raised, shadowColor: c.ink },
                    ]}
                  >
                    {!!status && (
                      <SymbolView
                        name={group.late ? 'clock' : 'checkmark'}
                        size={9}
                        tintColor={group.late ? c.warning : c.positive}
                      />
                    )}
                    <Text
                      allowFontScaling={false}
                      style={[s.small, { color: now ? c.canvas : c.ink }]}
                    >
                      {day}
                    </Text>
                  </View>
                </Animated.View>
              ) : (
                <Animated.View
                  entering={
                    animate ? FadeIn.duration(160).withInitialValues({ opacity: 0.3 }) : undefined
                  }
                  style={[s.dot, now && { backgroundColor: c.ink }]}
                >
                  <Text
                    allowFontScaling={false}
                    style={[
                      s.number,
                      {
                        color: now ? c.canvas : !inMonth || date > today ? c.faint : c.ink,
                        opacity: inMonth ? 1 : 0.5,
                      },
                    ]}
                  >
                    {day}
                  </Text>
                </Animated.View>
              )}
            </Pressable>
          );
        })}
      </Animated.View>
    </GestureDetector>
  );
}
const s = StyleSheet.create({
  layer: { position: 'absolute', top: PHONE_CARD.gridTop, start: 0, end: 0, bottom: 0 },
  cell: { position: 'absolute', alignItems: 'center', justifyContent: 'center' },
  pill: { position: 'absolute', inset: 2, borderRadius: 18, borderCurve: 'continuous' },
  dot: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  number: { fontSize: 18, fontWeight: '500', lineHeight: 24, fontVariant: ['tabular-nums'] },
  stack: { flexDirection: 'row', alignItems: 'center' },
  overlap: { marginStart: -12 },
  more: {
    ...StyleSheet.absoluteFill,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badge: {
    position: 'absolute',
    bottom: -8,
    end: -4,
    height: 20,
    minWidth: 20,
    borderRadius: 10,
    paddingHorizontal: 4,
    gap: 2,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
  },
  small: { fontSize: 12, fontWeight: '700' },
});
