import * as Haptics from 'expo-haptics';
import type { PropsWithChildren, ReactNode } from 'react';
import {
  I18nManager,
  Pressable,
  StyleSheet,
  useColorScheme,
  View,
  type LayoutChangeEvent,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { Text } from '../LocalizedText';
import { useAppColors } from '../theme';
import { PHONE_CARD, spring } from './tokens';

export interface CalendarCardProps {
  /** Month title at the start of the card header (e.g. "December"). */
  title: string;
  /** Optional tap handler on the month title (opens native month menu). */
  onPressTitle?: () => void;
  titleAccessibilityLabel?: string;
  /** Trailing control in the card header (e.g. Calendar | Pace switch or ‹ › arrows). */
  headerRight?: ReactNode;
  /** Called when the user swipes sideways to turn the month (`-1` older, `1` newer). */
  onSwipeMonth?: (direction: -1 | 1) => void;
  /** Disable horizontal swipe (e.g. while Pace scrubbing owns horizontal drag). */
  swipeEnabled?: boolean;
  height?: number;
  onCardLayout?: (width: number, height: number) => void;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

/**
 * Clean object card shared by Home and Subscriptions.
 * Radius 34 squircle, soft object shadow, zero rings/metal/page-edges.
 */
export function CalendarCard({
  title,
  onPressTitle,
  titleAccessibilityLabel,
  headerRight,
  onSwipeMonth,
  swipeEnabled = true,
  height = PHONE_CARD.height,
  onCardLayout,
  style,
  testID,
  children,
}: PropsWithChildren<CalendarCardProps>) {
  const colors = useAppColors();
  const isDark = useColorScheme() === 'dark';
  const reduced = useReducedMotion();
  const isRtl = I18nManager.isRTL;
  const dragX = useSharedValue(0);

  const commitSwipe = (translationX: number) => {
    if (!onSwipeMonth) return;
    // Swiping towards the reading direction pulls the previous month into view.
    const step: -1 | 1 = translationX * (isRtl ? -1 : 1) > 0 ? -1 : 1;
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    onSwipeMonth(step);
  };

  const pan = Gesture.Pan()
    .enabled(Boolean(onSwipeMonth) && swipeEnabled)
    .activeOffsetX([-20, 20])
    .failOffsetY([-12, 12])
    .onUpdate((event) => {
      if (!reduced) {
        dragX.set(Math.max(-52, Math.min(52, event.translationX * 0.32)));
      }
    })
    .onEnd((event) => {
      if (Math.abs(event.translationX) > 48 || Math.abs(event.velocityX) > 550) {
        scheduleOnRN(commitSwipe, event.translationX);
      }
    })
    .onFinalize(() => {
      dragX.set(reduced ? 0 : withSpring(0, spring.settle));
    });

  const animatedCardStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: dragX.get() }],
  }));

  const handleLayout = (event: LayoutChangeEvent) => {
    const { width, height: measuredHeight } = event.nativeEvent.layout;
    if (width > 0 && measuredHeight > 0) {
      onCardLayout?.(width, measuredHeight);
    }
  };

  const shadowStyle: ViewStyle = isDark
    ? {
        borderColor: 'rgba(255, 255, 255, 0.12)',
        shadowColor: '#000000',
        shadowOffset: { width: 0, height: 18 },
        shadowOpacity: 0.72,
        shadowRadius: 28,
      }
    : {
        borderColor: 'rgba(14, 15, 18, 0.08)',
        shadowColor: '#0e0f12',
        shadowOffset: { width: 0, height: 14 },
        shadowOpacity: 0.11,
        shadowRadius: 24,
      };

  const cardBody = (
    <Animated.View
      onLayout={handleLayout}
      testID={testID}
      style={[
        styles.card,
        {
          height,
          backgroundColor: colors.raised,
        },
        shadowStyle,
        animatedCardStyle,
        style,
      ]}
    >
      <View style={styles.header} pointerEvents="box-none">
        {onPressTitle ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={titleAccessibilityLabel ?? title}
            hitSlop={8}
            onPress={onPressTitle}
            style={({ pressed }) => [styles.titleButton, { opacity: pressed ? 0.55 : 1 }]}
            testID={testID ? `${testID}-month-button` : undefined}
          >
            <Text
              maxFontSizeMultiplier={1.25}
              numberOfLines={1}
              style={[styles.title, { color: colors.ink }]}
            >
              {title}
            </Text>
          </Pressable>
        ) : (
          <Text
            maxFontSizeMultiplier={1.25}
            numberOfLines={1}
            style={[styles.title, { color: colors.ink }]}
          >
            {title}
          </Text>
        )}
        {headerRight ? <View style={styles.headerRight}>{headerRight}</View> : null}
      </View>

      {children}
    </Animated.View>
  );

  return onSwipeMonth ? <GestureDetector gesture={pan}>{cardBody}</GestureDetector> : cardBody;
}

const styles = StyleSheet.create({
  card: {
    marginHorizontal: PHONE_CARD.marginHorizontal,
    borderRadius: PHONE_CARD.radius,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    position: 'relative',
  },
  header: {
    position: 'absolute',
    top: PHONE_CARD.headerTop,
    start: 22,
    end: 14,
    height: PHONE_CARD.headerHeight,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    zIndex: 10,
  },
  titleButton: {
    minHeight: 36,
    justifyContent: 'center',
    flexShrink: 1,
  },
  title: {
    fontSize: 21,
    lineHeight: 26,
    fontWeight: '700',
    letterSpacing: -0.5,
  },
  headerRight: {
    flexShrink: 0,
    marginStart: 8,
  },
});
