import { SymbolView } from 'expo-symbols';
import { useEffect } from 'react';
import {
  I18nManager,
  ScrollView,
  StyleSheet,
  Switch,
  useColorScheme,
  useWindowDimensions,
  View,
  type LayoutChangeEvent,
} from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  Extrapolation,
  interpolate,
  runOnJS,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  type SharedValue,
} from 'react-native-reanimated';
import { useCategoryColor } from '@/activity/category-colors';
import { Figure } from '@/design/Figure';
import { ScaleButton } from '@/design/GlassButton';
import { Group, GroupRow } from '@/design/Group';
import { Mark, Sticker } from '@/design/Mark';
import { PillButton } from '@/design/PillButton';
import { spring } from '@/design/tokens';
import type { Transaction } from '@/fixtures';
import { currentLocale, t } from '@/localization';
import { Text } from '@/LocalizedText';
import { useAppColors } from '@/theme';
import { categoryLabel, ownerLabel } from '@/translations';

export type ThrowSide = 'confirm' | 'later';
export type Departure = { side: ThrowSide; velocity: number };

/** Home's card shadow, shared with the empty cards behind. */
export function useCardSurface() {
  const colors = useAppColors();
  const dark = useColorScheme() === 'dark';
  return [
    styles.surface,
    {
      backgroundColor: colors.raised,
      borderColor: dark ? 'rgba(255, 255, 255, 0.12)' : 'rgba(14, 15, 18, 0.08)',
      shadowColor: dark ? '#000000' : '#0e0f12',
      shadowOffset: { width: 0, height: dark ? 18 : 14 },
      shadowOpacity: dark ? 0.72 : 0.11,
      shadowRadius: dark ? 28 : 24,
    },
  ];
}

export function ReviewCard({
  card,
  suggestions = [],
  today,
  currencyCode,
  error,
  busy,
  canLater,
  returning,
  departure,
  onLayout,
  onThrow,
  onGone,
  onSuggest,
  onCategory,
  onOwner,
  onInclude,
}: {
  card: Transaction;
  suggestions?: string[];
  today?: string;
  currencyCode?: string;
  error?: string | null;
  busy?: boolean;
  canLater: boolean;
  /** A refused card flies back in from the side it left by. */
  returning?: boolean;
  /** Set once the card has been sent away; it is no longer interactive. */
  departure?: Departure;
  onLayout?: (event: LayoutChangeEvent) => void;
  onThrow: (side: ThrowSide, velocity: number) => boolean;
  onGone: () => void;
  onSuggest: (category: string) => void;
  onCategory: () => void;
  onOwner: () => void;
  onInclude: (included: boolean) => void;
}) {
  const colors = useAppColors();
  const surface = useCardSurface();
  const colorFor = useCategoryColor();
  const reduced = useReducedMotion();
  const { width } = useWindowDimensions();
  // Physical direction of the reading end: confirming throws the card that way.
  const end = I18nManager.isRTL ? -1 : 1;
  const gone = departure !== undefined;
  const blocked = card.category === 'Uncategorized';
  const x = useSharedValue(returning && !reduced ? end * width * 1.2 : 0);
  const rise = useSharedValue(returning || reduced ? 1 : 0);

  useEffect(() => {
    if (!reduced) {
      rise.set(withSpring(1, spring.settle));
      if (returning) x.set(withSpring(0, spring.settle));
    }
  }, []);
  useEffect(() => {
    if (!departure) return;
    const side = departure.side === 'confirm' ? end : -end;
    x.set(
      withSpring(
        side * width * 1.35,
        { ...spring.settle, velocity: departure.velocity, overshootClamping: true },
        () => runOnJS(onGone)(),
      ),
    );
  }, [departure]);

  function release(side: ThrowSide, velocity: number) {
    if (!onThrow(side, velocity)) x.set(withSpring(0, spring.settle));
  }
  const pan = Gesture.Pan()
    .enabled(!gone && !busy)
    .activeOffsetX([-12, 12])
    .failOffsetY([-12, 12])
    .onUpdate((event) => {
      const toEnd = event.translationX * end > 0;
      const resists = toEnd ? blocked : !canLater;
      x.set(event.translationX * (resists ? 0.2 : 1));
    })
    .onEnd((event) => {
      const side: ThrowSide = x.get() * end > 0 ? 'confirm' : 'later';
      const allowed = side === 'confirm' ? !blocked : canLater;
      const far = Math.abs(x.get()) > width * 0.35;
      const fast = Math.abs(event.velocityX) > 800 && event.velocityX * x.get() > 0;
      if (allowed && (far || fast)) runOnJS(release)(side, event.velocityX);
      else x.set(reduced ? 0 : withSpring(0, spring.settle));
    })
    .onFinalize((_, success) => {
      if (!success) x.set(reduced ? 0 : withSpring(0, spring.settle));
    });

  const motion = useAnimatedStyle(() => ({
    transform: [
      { translateX: x.get() },
      { translateY: (1 - rise.get()) * 10 },
      { rotate: `${interpolate(x.get(), [-width, width], [-8, 8], Extrapolation.CLAMP)}deg` },
      { scale: 0.95 + rise.get() * 0.05 },
    ],
  }));

  const date = (value: string) => {
    const day = value.slice(0, 10);
    if (day === today) return t('today');
    const before = today ? new Date(`${today}T12:00:00Z`) : null;
    if (before) {
      before.setUTCDate(before.getUTCDate() - 1);
      if (day === before.toISOString().slice(0, 10)) return t('yesterday');
    }
    return new Intl.DateTimeFormat(currentLocale(), { month: 'short', day: 'numeric' }).format(
      new Date(value),
    );
  };
  const id = (name: string) => (gone ? undefined : name);

  return (
    <View
      pointerEvents={gone ? 'none' : 'box-none'}
      accessibilityElementsHidden={gone}
      style={[styles.slot, gone && styles.above]}
    >
      <Glyph
        x={x}
        side={end}
        name="checkmark"
        color={colors.positive}
        style={styles.confirmGlyph}
      />
      <Glyph x={x} side={-end} name="clock" color={colors.muted} style={styles.laterGlyph} />
      <GestureDetector gesture={pan}>
        <Animated.View onLayout={onLayout} style={[surface, motion]}>
          <ScrollView
            style={styles.scroll}
            contentContainerStyle={styles.content}
            alwaysBounceVertical={false}
            showsVerticalScrollIndicator={false}
          >
            <View style={styles.hero}>
              <View>
                <Sticker
                  name={card.merchant}
                  category={card.category}
                  categoryColor={colorFor(card.category)}
                  size={84}
                  tilt={-5}
                />
              </View>
              <Figure
                value={card.amount}
                currencyCode={card.currencyCode ?? currencyCode}
                size="sheet"
                align="center"
                sign="always"
                tone={card.amount > 0 ? 'positive' : 'default'}
                style={styles.figure}
              />
              <Text numberOfLines={2} style={[styles.merchant, { color: colors.ink }]}>
                {card.merchant}
              </Text>
              <Text style={[styles.meta, { color: colors.muted }]}>
                {date(card.occurredAt)} · {card.account}
              </Text>
              {card.description ? (
                <Text numberOfLines={2} style={[styles.meta, { color: colors.muted }]}>
                  {card.description}
                </Text>
              ) : null}
            </View>

            {suggestions.length ? (
              <View style={styles.suggestions}>
                {suggestions.map((label) => (
                  <ScaleButton
                    key={label}
                    accessibilityLabel={categoryLabel(label)}
                    disabled={busy}
                    onPress={() => onSuggest(label)}
                    style={[styles.suggestion, { backgroundColor: colors.fill }]}
                  >
                    <Mark name={label} category={label} categoryColor={colorFor(label)} size={34} />
                    <Text style={[styles.suggestionText, { color: colors.ink }]}>
                      {categoryLabel(label)}
                    </Text>
                  </ScaleButton>
                ))}
              </View>
            ) : (
              <PillButton
                label={t('checkCategory')}
                icon="sparkles"
                tint={colors.warning}
                disabled={busy}
                onPress={onCategory}
              />
            )}
            <Group>
              <GroupRow
                label={t('category')}
                value={categoryLabel(card.category)}
                dot={colorFor(card.category)}
                disabled={busy}
                onPress={onCategory}
                testID={id('review-category')}
              />
              <GroupRow
                label={t('owner')}
                value={ownerLabel(card.owner)}
                disabled={busy}
                onPress={onOwner}
                testID={id('review-owner')}
              />
              <GroupRow label={t('inReports')}>
                {/* UISwitch ignores its Yoga offset on iOS 27; a sized wrapper centers it. */}
                <View style={styles.switch}>
                  <Switch
                    accessibilityLabel={t('includeInReports')}
                    disabled={busy}
                    value={card.included}
                    onValueChange={onInclude}
                    testID={id('review-include')}
                    trackColor={{ true: colors.ink }}
                    thumbColor={card.included ? colors.canvas : undefined}
                  />
                </View>
              </GroupRow>
              {card.effectiveDate !== card.occurredAt.slice(0, 10) ? (
                <GroupRow label={t('reportedIn')} value={date(card.effectiveDate)} />
              ) : null}
            </Group>
            {error ? (
              <Text accessibilityRole="alert" style={[styles.error, { color: colors.critical }]}>
                {error}
              </Text>
            ) : null}
          </ScrollView>
        </Animated.View>
      </GestureDetector>
    </View>
  );
}

/** The action's sign, growing in the space the card uncovers. */
function Glyph({
  x,
  side,
  name,
  color,
  style,
}: {
  x: SharedValue<number>;
  side: number;
  name: 'checkmark' | 'clock';
  color: string;
  style: object;
}) {
  const { width } = useWindowDimensions();
  const grow = useAnimatedStyle(() => {
    const progress = Math.min(1, Math.max(0, (x.get() * side) / (width * 0.35)));
    return { opacity: progress, transform: [{ scale: 0.5 + progress * 0.5 }] };
  });
  return (
    <Animated.View pointerEvents="none" style={[styles.glyph, style, grow]}>
      <SymbolView name={name} size={44} weight="bold" tintColor={color} />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  slot: { ...StyleSheet.absoluteFill, justifyContent: 'center', zIndex: 1 },
  above: { zIndex: 2 },
  surface: {
    maxHeight: '100%',
    borderRadius: 34,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
  },
  scroll: { flexGrow: 0, borderRadius: 34 },
  content: { padding: 16, paddingTop: 24 },
  hero: { alignItems: 'center', paddingBottom: 16, gap: 2 },
  figure: { alignSelf: 'stretch', marginTop: 14 },
  merchant: { fontSize: 21, lineHeight: 27, fontWeight: '600', textAlign: 'center' },
  meta: { fontSize: 15, lineHeight: 20, textAlign: 'center' },
  suggestions: { gap: 8 },
  suggestion: {
    minHeight: 56,
    borderRadius: 20,
    borderCurve: 'continuous',
    paddingHorizontal: 12,
    paddingVertical: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  suggestionText: { fontSize: 17, fontWeight: '600', flexShrink: 1 },
  switch: { width: 64, height: 31, alignItems: 'flex-end' },
  error: { marginTop: 12, fontSize: 15, textAlign: 'center' },
  glyph: { position: 'absolute', top: 0, bottom: 0, justifyContent: 'center' },
  confirmGlyph: { start: 24 },
  laterGlyph: { end: 24 },
});
