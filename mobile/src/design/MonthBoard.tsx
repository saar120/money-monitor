import { Canvas, Path, Skia } from '@shopify/react-native-skia';
import * as Haptics from 'expo-haptics';
import { SymbolView } from 'expo-symbols';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  I18nManager,
  Pressable,
  StyleSheet,
  useColorScheme,
  useWindowDimensions,
  View,
} from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  Easing,
  Extrapolation,
  interpolate,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { currentLocale, t } from '../localization';
import { Text } from '../LocalizedText';
import { useAppColors } from '../theme';
import { CalendarCard } from './CalendarCard';
import { calendarLayout } from './calendar-layout';
import type { HomeDayMark, HomeModel } from './home-model';
import { Sticker } from './Mark';
import { buildPhonePaceGeometry, type PlacedPhonePaceMark } from './pace-geometry';
import { PaceLine } from './PaceLine';
import { formatFigureParts, PHONE_CARD, spring } from './tokens';

export type BoardView = 'calendar' | 'pace';

export interface MonthBoardProps {
  model: HomeModel;
  view: BoardView;
  onViewChange: (next: BoardView) => void;
  selectedDay: number;
  onSelectDay: (day: number) => void;
  scrubDay: number | null;
  onScrubDay: (day: number | null) => void;
  onPressMonth?: () => void;
  onSwipeMonth?: (direction: -1 | 1) => void;
}

/** 20x20 centered pace curve glyph matching `phone2.html` (`M3 5c3 0 3 7 7 7s4 6 11 6`). */
const PACE_GLYPH_PATH = Skia.Path.MakeFromSVGString('M2.5 4.5c2.5 0 2.5 5.5 5.8 5.5s3.3 5 9.2 5');
const EASE_OUT = Easing.bezier(0.22, 1, 0.36, 1);

function spokenDay(date: string): string {
  return new Intl.DateTimeFormat(currentLocale(), {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  }).format(new Date(`${date}T12:00:00Z`));
}

function formatMonthTitle(monthKey: string, today: string): string {
  const sameYear = monthKey.slice(0, 4) === today.slice(0, 4);
  return new Intl.DateTimeFormat(currentLocale(), {
    month: 'long',
    year: sameYear ? undefined : 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${monthKey}-01T12:00:00Z`));
}

function weekdayHeaders(): string[] {
  const formatter = new Intl.DateTimeFormat(currentLocale(), {
    weekday: 'narrow',
    timeZone: 'UTC',
  });
  // 2026-02-01 is a Sunday.
  return Array.from({ length: 7 }, (_, i) =>
    formatter.format(new Date(Date.UTC(2026, 1, 1 + i, 12))),
  );
}

interface FlyingMarkProps {
  mark: HomeDayMark;
  index: number;
  calX: number;
  calY: number;
  pace: PlacedPhonePaceMark;
  view: BoardView;
  isScrubbed: boolean;
  isSelected: boolean;
  monthDir: -1 | 0 | 1;
  reduced: boolean;
  onPress: (day: number) => void;
}

function FlyingMark({
  mark,
  index,
  calX,
  calY,
  pace,
  view,
  isScrubbed,
  isSelected,
  monthDir,
  reduced,
  onPress,
}: FlyingMarkProps) {
  const ringWidth = 2.5;
  const boxSize = mark.baseSize + ringWidth * 2;
  const half = boxSize / 2;
  const paceScale = mark.baseSize > 0 ? pace.targetSize / mark.baseSize : 1;
  const isHiddenInPace = pace.role === 'hidden';
  const tilt = mark.day % 2 === 1 ? 5 : -5;

  const tVal = useSharedValue(view === 'pace' ? 1 : 0);
  const enterVal = useSharedValue(monthDir === 0 || reduced ? 1 : 0);
  const pressScale = useSharedValue(1);

  useEffect(() => {
    const target = view === 'pace' ? 1 : 0;
    if (reduced) {
      tVal.set(target);
      return;
    }
    const delay = Math.min(index * 7, 112);
    tVal.set(withDelay(delay, withSpring(target, spring.pop)));
  }, [index, reduced, tVal, view]);

  useEffect(() => {
    if (monthDir === 0 || reduced) {
      enterVal.set(1);
      return;
    }
    enterVal.set(0);
    const delay = 20 + Math.min(index * 10, 100);
    enterVal.set(withDelay(delay, withSpring(1, spring.pop)));
  }, [enterVal, index, monthDir, reduced]);

  const animatedStyle = useAnimatedStyle(() => {
    const p = tVal.get();
    const e = enterVal.get();
    const x = calX + (pace.x - calX) * p;
    const y = calY + (pace.y - calY) * p;
    const enterDx = (1 - e) * monthDir * 22;
    const enterScale = 0.65 + 0.35 * e;
    const baseScale = 1 + (paceScale - 1) * p;
    const scrubBoost = isScrubbed ? 1.12 : 1;
    const opacity = isHiddenInPace ? interpolate(p, [0, 0.55], [1, 0], Extrapolation.CLAMP) * e : e;

    return {
      opacity,
      transform: [
        { translateX: x - half + enterDx },
        { translateY: y - half },
        { scale: baseScale * enterScale * pressScale.get() * scrubBoost },
      ],
    };
  });

  const amountText = formatFigureParts(mark.amount, mark.currencyCode, { sign: 'never' }).text;

  return (
    <Animated.View
      style={[
        styles.flyingMark,
        {
          width: boxSize,
          height: boxSize,
          zIndex: isScrubbed ? 8 : isSelected ? 5 : mark.kind === 'spent' ? 4 : 3,
        },
        animatedStyle,
      ]}
      pointerEvents={view === 'pace' && isHiddenInPace ? 'none' : 'auto'}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ selected: isSelected }}
        accessibilityLabel={`${spokenDay(mark.date)}, ${mark.description}, ${amountText}`}
        hitSlop={6}
        onPressIn={() => {
          if (!reduced) pressScale.set(withTiming(0.94, { duration: 90, easing: EASE_OUT }));
        }}
        onPressOut={() => {
          if (!reduced) pressScale.set(withTiming(1, { duration: 150, easing: EASE_OUT }));
        }}
        onPress={() => onPress(mark.day)}
        testID={`home-day-${mark.day}`}
      >
        <Sticker
          name={mark.description}
          category={mark.salary ? 'income' : mark.category}
          categoryColor={mark.salary ? '#139C70' : mark.categoryColor}
          size={mark.baseSize}
          surface="raised"
          tilt={tilt}
          ghost={mark.kind === 'upcoming'}
          ringWidth={ringWidth}
        />
      </Pressable>
    </Animated.View>
  );
}

/**
 * Home's signature interactive card: one set of marks living at two coordinates (calendar cells and
 * pace curve), flying smoothly between them on the UI thread with full mid-flight interruptibility.
 */
export function MonthBoard({
  model,
  view,
  onViewChange,
  selectedDay,
  onSelectDay,
  scrubDay,
  onScrubDay,
  onPressMonth,
  onSwipeMonth,
}: MonthBoardProps) {
  const colors = useAppColors();
  const isDark = useColorScheme() === 'dark';
  const reduced = useReducedMotion();
  const { width: windowWidth } = useWindowDimensions();
  const isRtl = I18nManager.isRTL;
  const direction = isRtl ? 'rtl' : 'ltr';

  const fallbackWidth = Math.max(300, windowWidth - PHONE_CARD.marginHorizontal * 2);
  const [cardSize, setCardSize] = useState<{ width: number; height: number }>({
    width: fallbackWidth,
    height: PHONE_CARD.height,
  });
  const prevMonthRef = useRef(model.monthKey);
  const monthDirRef = useRef<-1 | 0 | 1>(0);

  if (prevMonthRef.current !== model.monthKey) {
    const chrono: -1 | 1 = model.monthKey > prevMonthRef.current ? 1 : -1;
    monthDirRef.current = (chrono * (isRtl ? -1 : 1)) as -1 | 1;
    prevMonthRef.current = model.monthKey;
  }

  const calOpacity = useSharedValue(view === 'calendar' ? 1 : 0);
  const paceOpacity = useSharedValue(view === 'pace' ? 1 : 0);
  const toggleSlide = useSharedValue(view === 'pace' ? 1 : 0);

  useEffect(() => {
    if (reduced) {
      calOpacity.set(view === 'calendar' ? 1 : 0);
      paceOpacity.set(view === 'pace' ? 1 : 0);
      toggleSlide.set(view === 'pace' ? 1 : 0);
      return;
    }
    if (view === 'pace') {
      calOpacity.set(withTiming(0, { duration: 140, easing: EASE_OUT }));
      paceOpacity.set(withDelay(130, withTiming(1, { duration: 220, easing: EASE_OUT })));
      toggleSlide.set(withSpring(1, spring.pop));
    } else {
      paceOpacity.set(withTiming(0, { duration: 140, easing: EASE_OUT }));
      calOpacity.set(withDelay(130, withTiming(1, { duration: 220, easing: EASE_OUT })));
      toggleSlide.set(withSpring(0, spring.pop));
    }
  }, [calOpacity, paceOpacity, reduced, toggleSlide, view]);

  const calLayerStyle = useAnimatedStyle(() => ({
    opacity: calOpacity.get(),
  }));

  const paceLayerStyle = useAnimatedStyle(() => ({
    opacity: paceOpacity.get(),
  }));

  const togglePillStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: toggleSlide.get() * 42 * (isRtl ? -1 : 1) }],
  }));

  const calLayout = useMemo(
    () =>
      calendarLayout({
        month: model.monthKey,
        width: cardSize.width,
        height: cardSize.height,
        direction,
        padding: {
          top: PHONE_CARD.gridTop,
          bottom: PHONE_CARD.gridBottom,
          inline: PHONE_CARD.gridPadInline,
        },
      }),
    [cardSize.height, cardSize.width, direction, model.monthKey],
  );

  const paceGeometry = useMemo(
    () =>
      buildPhonePaceGeometry({
        width: cardSize.width,
        height: cardSize.height,
        daysTotal: model.daysTotal,
        heroMode: model.heroMode,
        planned: model.budgetsPlanned,
        series: model.paceSeries,
        forecast: model.finance?.forecast,
        prevSeries: model.prevPaceSeries,
        marks: model.dayMarks,
      }),
    [
      cardSize.height,
      cardSize.width,
      model.budgetsPlanned,
      model.dayMarks,
      model.daysTotal,
      model.heroMode,
      model.finance,
      model.paceSeries,
      model.prevPaceSeries,
    ],
  );

  const marksByDay = useMemo(() => {
    const map = new Map<number, HomeDayMark>();
    for (const mark of model.dayMarks) map.set(mark.day, mark);
    return map;
  }, [model.dayMarks]);

  const stickerDaysInPace = useMemo(() => {
    const set = new Set<number>();
    for (const [day, placed] of paceGeometry.marks.entries()) {
      if (placed.role === 'sticker') set.add(day);
    }
    return set;
  }, [paceGeometry.marks]);

  const todayInMonth =
    model.today.slice(0, 7) === model.monthKey ? Number(model.today.slice(8, 10)) : null;

  const lastScrubDayRef = useRef<number | null>(null);
  const handleScrubDay = useCallback(
    (day: number | null) => {
      if (day === lastScrubDayRef.current) return;
      lastScrubDayRef.current = day;
      if (day !== null && stickerDaysInPace.has(day)) {
        void Haptics.selectionAsync().catch(() => {});
      }
      onScrubDay(day);
    },
    [onScrubDay, stickerDaysInPace],
  );

  const handleDayPress = useCallback(
    (day: number) => {
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
      onSelectDay(day);
    },
    [onSelectDay],
  );

  const maxScrubDay = model.monthKind === 'future' ? 0 : Math.max(0, model.liveDay);
  const plotLeft = paceGeometry.plotLeft;
  const plotWidth = Math.max(1, paceGeometry.plotRight - paceGeometry.plotLeft);
  const daysTotal = Math.max(1, model.daysTotal);
  const lastWorkletDay = useSharedValue(-1);

  const paceScrubGesture = useMemo(
    () =>
      Gesture.Pan()
        .enabled(view === 'pace' && maxScrubDay > 0)
        .activeOffsetX([-8, 8])
        .failOffsetY([-12, 12])
        .onStart((event) => {
          const ratio = (event.x - plotLeft) / plotWidth;
          const day = Math.max(1, Math.min(maxScrubDay, Math.round(ratio * daysTotal)));
          lastWorkletDay.set(day);
          scheduleOnRN(handleScrubDay, day);
        })
        .onUpdate((event) => {
          const ratio = (event.x - plotLeft) / plotWidth;
          const day = Math.max(1, Math.min(maxScrubDay, Math.round(ratio * daysTotal)));
          if (day !== lastWorkletDay.get()) {
            lastWorkletDay.set(day);
            scheduleOnRN(handleScrubDay, day);
          }
        })
        .onFinalize(() => {
          lastWorkletDay.set(-1);
          scheduleOnRN(handleScrubDay, null);
        }),
    [daysTotal, handleScrubDay, lastWorkletDay, maxScrubDay, plotLeft, plotWidth, view],
  );

  const handleToggle = (next: BoardView) => {
    if (next === view) return;
    void Haptics.selectionAsync().catch(() => {});
    if (next !== 'pace') handleScrubDay(null);
    onViewChange(next);
  };

  const scrubValue =
    scrubDay !== null
      ? (model.paceSeries.find((pt) => pt.day === scrubDay)?.value ?? model.heroValue)
      : null;

  const weekdays = useMemo(() => weekdayHeaders(), []);
  const selectedCell = calLayout.days.get(selectedDay);
  const chipSign = isRtl ? -1 : 1;
  const hasPaceSeries = model.paceSeries.length > 0;

  const toggleSwitch = (
    <View style={[styles.toggle, { backgroundColor: colors.fill }]} accessibilityRole="tablist">
      <Animated.View
        pointerEvents="none"
        style={[
          styles.togglePill,
          {
            backgroundColor: isDark ? 'rgba(255, 255, 255, 0.2)' : colors.raised,
            borderColor: isDark ? 'transparent' : colors.line,
          },
          togglePillStyle,
        ]}
      />
      <Pressable
        accessibilityRole="tab"
        accessibilityState={{ selected: view === 'calendar' }}
        accessibilityLabel={t('calendarView')}
        onPress={() => handleToggle('calendar')}
        style={styles.toggleBtn}
        testID="home-view-calendar"
      >
        <SymbolView
          name="calendar"
          size={17}
          tintColor={view === 'calendar' ? colors.ink : colors.muted}
        />
      </Pressable>
      <Pressable
        accessibilityRole="tab"
        accessibilityState={{ selected: view === 'pace' }}
        accessibilityLabel={t('paceView')}
        onPress={() => handleToggle('pace')}
        style={styles.toggleBtn}
        testID="home-view-pace"
      >
        <Canvas style={styles.paceIconCanvas}>
          {PACE_GLYPH_PATH ? (
            <Path
              path={PACE_GLYPH_PATH}
              color={view === 'pace' ? colors.ink : colors.muted}
              style="stroke"
              strokeWidth={1.9}
              strokeCap="round"
              strokeJoin="round"
            />
          ) : null}
        </Canvas>
      </Pressable>
    </View>
  );

  return (
    <CalendarCard
      title={formatMonthTitle(model.monthKey, model.today)}
      onPressTitle={onPressMonth}
      titleAccessibilityLabel={t('chooseMonth')}
      headerRight={toggleSwitch}
      onSwipeMonth={onSwipeMonth}
      swipeEnabled={view === 'calendar'}
      height={PHONE_CARD.height}
      onCardLayout={(width, height) => {
        if (Math.abs(width - cardSize.width) > 1 || Math.abs(height - cardSize.height) > 1) {
          setCardSize({ width, height });
        }
      }}
      testID="home-month-board"
    >
      {/* Physical LTR coordinate stage so Calendar cells and Pace points share one origin. */}
      <GestureDetector gesture={paceScrubGesture}>
        <View style={[styles.stage, { width: cardSize.width, height: cardSize.height }]}>
          {/* Calendar-only layer: weekday letters, selection pill, plain day numbers */}
          <Animated.View
            style={[StyleSheet.absoluteFill, calLayerStyle]}
            pointerEvents={view === 'calendar' ? 'auto' : 'none'}
            accessibilityElementsHidden={view === 'pace'}
          >
            {calLayout.weekdays.map((slot) => (
              <Text
                key={slot.weekday}
                allowFontScaling={false}
                style={[
                  styles.weekday,
                  {
                    color: colors.faint,
                    left: slot.x - calLayout.cellWidth / 2,
                    top: PHONE_CARD.weekdayY - 9,
                    width: calLayout.cellWidth,
                  },
                ]}
              >
                {weekdays[slot.weekday]}
              </Text>
            ))}

            {selectedCell ? (
              <View
                pointerEvents="none"
                style={[
                  styles.selectionPill,
                  {
                    backgroundColor: colors.fill,
                    left: selectedCell.x - (calLayout.cellWidth - 4) / 2,
                    top: selectedCell.y - (calLayout.cellHeight - 4) / 2,
                    width: calLayout.cellWidth - 4,
                    height: calLayout.cellHeight - 4,
                  },
                ]}
              />
            ) : null}

            {calLayout.cells.map((cell) => {
              if (!cell.inMonth) {
                return (
                  <Text
                    key={`out-${cell.date}`}
                    allowFontScaling={false}
                    style={[
                      styles.plainNum,
                      styles.overflowNum,
                      {
                        color: colors.faint,
                        left: cell.x - 18,
                        top: cell.y - 12,
                      },
                    ]}
                  >
                    {String(cell.day)}
                  </Text>
                );
              }

              if (marksByDay.has(cell.day)) return null;

              const isToday = cell.day === todayInMonth;
              const isFuture =
                model.monthKind === 'future' ||
                (model.monthKind === 'current' && todayInMonth !== null && cell.day > todayInMonth);

              return (
                <Pressable
                  key={`plain-${cell.date}`}
                  accessibilityRole="button"
                  accessibilityLabel={spokenDay(cell.date)}
                  accessibilityState={{ selected: selectedDay === cell.day }}
                  onPress={() => handleDayPress(cell.day)}
                  testID={`home-day-${cell.day}`}
                  style={[
                    styles.plainHit,
                    {
                      left: cell.x - calLayout.cellWidth / 2,
                      top: cell.y - calLayout.cellHeight / 2,
                      width: calLayout.cellWidth,
                      height: calLayout.cellHeight,
                    },
                  ]}
                >
                  <View style={[styles.todayDot, isToday && { backgroundColor: colors.ink }]}>
                    <Text
                      allowFontScaling={false}
                      style={[
                        styles.plainNumText,
                        {
                          color: isToday ? colors.canvas : isFuture ? colors.faint : colors.ink,
                        },
                      ]}
                    >
                      {String(cell.day)}
                    </Text>
                  </View>
                </Pressable>
              );
            })}
          </Animated.View>

          {/* Pace-only layer: Skia line + area gradient + dotted continuation + x-axis */}
          <Animated.View
            style={[StyleSheet.absoluteFill, paceLayerStyle]}
            pointerEvents="none"
            accessibilityElementsHidden={view !== 'pace'}
          >
            {hasPaceSeries ? (
              <PaceLine
                width={cardSize.width}
                height={cardSize.height}
                geometry={paceGeometry}
                scrubDay={scrubDay}
                scrubValue={scrubValue}
              />
            ) : (
              <View style={styles.emptyPace}>
                <Text style={[styles.emptyPaceText, { color: colors.muted }]}>
                  {model.finance?.pair ? t('checkSavings') : '—'}
                </Text>
              </View>
            )}
          </Animated.View>

          {/* Accessible scrubber handle in Pace mode for VoiceOver */}
          {view === 'pace' && hasPaceSeries && maxScrubDay > 0 ? (
            <View
              accessible
              accessibilityRole="adjustable"
              accessibilityLabel={t('spendingThroughDayNumber', { count: scrubDay ?? maxScrubDay })}
              accessibilityValue={{
                min: 1,
                max: maxScrubDay,
                now: scrubDay ?? maxScrubDay,
              }}
              accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
              onAccessibilityAction={(event) => {
                const cur = scrubDay ?? maxScrubDay;
                const next =
                  event.nativeEvent.actionName === 'increment'
                    ? Math.min(maxScrubDay, cur + 1)
                    : Math.max(1, cur - 1);
                handleScrubDay(next);
              }}
              style={styles.a11yScrubTarget}
              pointerEvents="none"
            />
          ) : null}

          {/* THE FLYING MARKS: one animated sticker per day with spending or upcoming charge */}
          {model.dayMarks.map((mark, index) => {
            const cell = calLayout.days.get(mark.day);
            const pace = paceGeometry.marks.get(mark.day);
            if (!cell || !pace) return null;
            const sizedMark =
              calLayout.weeks === 6
                ? { ...mark, baseSize: Math.round(mark.baseSize * 0.86) }
                : mark;
            return (
              <FlyingMark
                key={`${model.monthKey}-${mark.day}`}
                mark={sizedMark}
                index={index}
                calX={cell.x}
                calY={cell.y}
                pace={pace}
                view={view}
                isScrubbed={scrubDay === mark.day}
                isSelected={selectedDay === mark.day}
                monthDir={monthDirRef.current}
                reduced={reduced}
                onPress={handleDayPress}
              />
            );
          })}

          {/* Calendar day-number corner chips cleanly layered above the stickers */}
          <Animated.View
            style={[StyleSheet.absoluteFill, styles.chipOverlay, calLayerStyle]}
            pointerEvents="none"
            accessibilityElementsHidden
          >
            {model.dayMarks.map((mark) => {
              const cell = calLayout.days.get(mark.day);
              if (!cell) return null;
              const isToday = mark.day === todayInMonth;
              const calMarkSize =
                calLayout.weeks === 6 ? Math.round(mark.baseSize * 0.86) : mark.baseSize;
              const offset = calMarkSize / 2;
              const chipLeft = Math.max(
                6,
                Math.min(cardSize.width - 26, cell.x + offset * chipSign - 9.5),
              );
              const chipTop = cell.y + offset - 9.5;
              return (
                <View
                  key={`chip-${model.monthKey}-${mark.day}`}
                  style={[
                    styles.dayChip,
                    {
                      left: chipLeft,
                      top: chipTop,
                      backgroundColor: isToday ? colors.ink : colors.raised,
                    },
                  ]}
                >
                  <Text
                    allowFontScaling={false}
                    style={[styles.dayChipText, { color: isToday ? colors.canvas : colors.ink }]}
                  >
                    {String(mark.day)}
                  </Text>
                </View>
              );
            })}
          </Animated.View>
        </View>
      </GestureDetector>
    </CalendarCard>
  );
}

const styles = StyleSheet.create({
  stage: {
    position: 'absolute',
    top: 0,
    left: 0,
    direction: 'ltr',
  },
  toggle: {
    flexDirection: 'row',
    height: 34,
    borderRadius: 17,
    padding: 2,
    position: 'relative',
  },
  togglePill: {
    position: 'absolute',
    top: 2,
    start: 2,
    width: 42,
    height: 30,
    borderRadius: 15,
    borderWidth: StyleSheet.hairlineWidth,
    shadowColor: '#0e0f12',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.14,
    shadowRadius: 3,
  },
  toggleBtn: {
    width: 42,
    height: 30,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 1,
  },
  paceIconCanvas: {
    width: 20,
    height: 20,
  },
  weekday: {
    position: 'absolute',
    textAlign: 'center',
    fontSize: 13,
    lineHeight: 16,
    fontWeight: '600',
  },
  selectionPill: {
    position: 'absolute',
    borderRadius: 18,
    borderCurve: 'continuous',
  },
  plainHit: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
  },
  todayDot: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  plainNum: {
    position: 'absolute',
    width: 36,
    textAlign: 'center',
    fontSize: 18,
    lineHeight: 24,
    fontWeight: '500',
    fontVariant: ['tabular-nums'],
  },
  plainNumText: {
    fontSize: 18,
    lineHeight: 22,
    fontWeight: '500',
    fontVariant: ['tabular-nums'],
  },
  overflowNum: {
    opacity: 0.42,
  },
  flyingMark: {
    position: 'absolute',
    top: 0,
    left: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipOverlay: {
    zIndex: 12,
  },
  dayChip: {
    position: 'absolute',
    minWidth: 20,
    height: 20,
    borderRadius: 10,
    paddingHorizontal: 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dayChipText: {
    fontSize: 12,
    lineHeight: 15,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  emptyPace: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingTop: 56,
  },
  emptyPaceText: {
    fontSize: 15,
    lineHeight: 20,
  },
  a11yScrubTarget: {
    position: 'absolute',
    top: 64,
    left: 0,
    right: 0,
    bottom: 0,
  },
});
