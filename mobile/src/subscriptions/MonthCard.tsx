import { useState } from 'react';
import { I18nManager, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, { FadeInRight, useReducedMotion, useSharedValue } from 'react-native-reanimated';
import { DirectionalChevron } from '@/DirectionalChevron';
import { CalendarCard } from '@/design/CalendarCard';
import { calendarLayout } from '@/design/calendar-layout';
import { PHONE_CARD as card } from '@/design/tokens';
import { Text } from '@/LocalizedText';
import { currentLocale, t } from '@/localization';
import { useAppColors } from '@/theme';
import { MonthMarks, type MonthProps } from './MonthMarks';
const rtl = I18nManager.isRTL;
export function MonthCard(props: MonthProps) {
  const c = useAppColors(),
    reduced = useReducedMotion();
  const [width, setWidth] = useState(useWindowDimensions().width - 2 * card.marginHorizontal);
  const { month, today, direction, range } = props;
  const exitSide = useSharedValue(1);
  function turn(step: 1 | -1) {
    exitSide.set(step * (rtl ? 1 : -1));
    props.turn(step);
  }
  const layout = calendarLayout({
    month,
    width,
    height: card.height,
    direction: 'ltr',
    padding: { inline: card.gridPadInline, top: card.gridTop, bottom: card.gridBottom },
  });
  const weekday = new Intl.DateTimeFormat(currentLocale(), { weekday: 'narrow', timeZone: 'UTC' });
  const title = new Intl.DateTimeFormat(currentLocale(), {
    month: 'long',
    year: month.slice(0, 4) === today.slice(0, 4) ? undefined : 'numeric',
    timeZone: 'UTC',
  }).format(new Date(month + '-01T12:00:00Z'));
  const arrows = (
    <View style={s.arrows}>
      {([-1, 1] as const).map((step) => {
        const next = step === 1,
          disabled = next ? month >= range.last : month <= range.first;
        return (
          <Pressable
            key={step}
            disabled={disabled}
            accessibilityRole="button"
            accessibilityLabel={t(next ? 'recurringNextMonth' : 'recurringPreviousMonth')}
            testID={next ? 'calendar-next' : 'calendar-previous'}
            hitSlop={{ top: 5, bottom: 5, left: 3, right: 3 }}
            onPress={() => turn(step)}
            style={({ pressed }) => [s.button, { backgroundColor: pressed ? c.press : c.fill }]}
          >
            <DirectionalChevron
              direction={next ? 'forward' : 'back'}
              size={15}
              tintColor={disabled ? c.faint : c.ink}
            />
          </Pressable>
        );
      })}
    </View>
  );
  return (
    <CalendarCard
      title=""
      headerRight={arrows}
      height={card.height}
      onCardLayout={setWidth}
      testID="subscription-calendar"
    >
      <Animated.View
        key={'title' + month}
        entering={
          !direction || reduced
            ? undefined
            : FadeInRight.duration(160).withInitialValues({
                transform: [{ translateX: direction * (rtl ? -10 : 10) }],
              })
        }
        style={s.title}
      >
        <Text
          numberOfLines={1}
          adjustsFontSizeToFit
          maxFontSizeMultiplier={1.25}
          style={[s.label, { color: c.ink }]}
        >
          {title}
        </Text>
      </Animated.View>
      {layout.weekdays.map(({ weekday: i, x }) => (
        <Text
          key={i}
          allowFontScaling={false}
          style={[
            s.week,
            { start: x - layout.cellWidth / 2, width: layout.cellWidth, color: c.faint },
          ]}
        >
          {weekday.format(new Date(Date.UTC(2026, 1, 1 + i)))}
        </Text>
      ))}
      <MonthMarks
        key={month}
        {...props}
        turn={turn}
        layout={layout}
        width={width}
        exitSide={exitSide}
      />
    </CalendarCard>
  );
}
const s = StyleSheet.create({
  arrows: { flexDirection: 'row', gap: 6 },
  button: {
    width: 38,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  week: {
    position: 'absolute',
    top: card.weekdayY - 9,
    textAlign: 'center',
    fontSize: 13,
    lineHeight: 16,
    fontWeight: '600',
  },
  title: {
    position: 'absolute',
    start: 22,
    end: 106,
    top: card.headerTop,
    height: card.headerHeight,
    justifyContent: 'center',
  },
  label: { fontSize: 21, lineHeight: 26, fontWeight: '700', letterSpacing: -0.5 },
});
