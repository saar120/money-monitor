import { SymbolView, type SFSymbol } from 'expo-symbols';
import { useEffect, type ReactNode } from 'react';
import { Pressable, StyleSheet, useColorScheme, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  FadeIn,
  FadeOut,
  runOnJS,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  type SharedValue,
} from 'react-native-reanimated';
import { spring, tone } from '@/design/tokens';
import { Text } from '@/LocalizedText';
import { t } from '@/localization';
import { isolate, wholeAmount } from './format';
import { LAYER_HEAD, layerState } from './layers.ts';

/** A layer's own colours: its background and the dark (or white) tone written on it. */
export function useLayerTones(color: string) {
  const dark = useColorScheme() === 'dark';
  return {
    top: tone(color, dark ? [0.47, 0.13] : [0.9, 0.09]),
    bottom: tone(color, dark ? [0.33, 0.11] : [0.8, 0.14]),
    ink: tone(color, dark ? [1, 0] : [0.27, 0.1]),
    shadow: dark
      ? 'inset 0px 1px 0px 0px rgba(255,255,255,0.2), 0px -10px 24px -10px rgba(0,0,0,0.6)'
      : 'inset 0px 1px 0px 0px rgba(255,255,255,0.7), 0px -10px 24px -14px rgba(14,15,18,0.35)',
  };
}

export interface LayerProps {
  name: string;
  icon: SFSymbol;
  color: string;
  budget: { spent: number; limit: number; remaining: number };
  currencyCode: string;
  /** Where the layer's top is and how much of it shows. */
  y: number;
  visible: number;
  /** Tall enough to reach the screen's end from anywhere. */
  height: number;
  open: boolean;
  /** Moves down with the finger while the open layer is dragged. */
  follows: boolean;
  drag: SharedValue<number>;
  onToggle: () => void;
  children?: ReactNode;
}

export function Layer(props: LayerProps) {
  const { name, budget, currencyCode, open, follows, drag, onToggle, visible } = props;
  const reduced = useReducedMotion();
  const tones = useLayerTones(props.color);
  const y = useSharedValue(props.y);

  useEffect(() => {
    y.set(reduced ? props.y : withSpring(props.y, spring.settle));
  }, [props.y, reduced, y]);

  const moved = useAnimatedStyle(() => ({
    transform: [{ translateY: y.get() + (follows ? drag.get() : 0) }],
  }));

  const pan = Gesture.Pan()
    .enabled(open)
    .activeOffsetY(8)
    .failOffsetY(-8)
    .onUpdate((event) => {
      drag.set(Math.max(0, event.translationY));
    })
    .onEnd((event) => {
      if (event.translationY > 60 || event.velocityY > 600) runOnJS(onToggle)();
    })
    .onFinalize(() => {
      drag.set(reduced ? 0 : withSpring(0, spring.settle));
    });

  const state = layerState(budget);
  const amount = wholeAmount(state.amount, currencyCode);
  const words =
    state.kind === 'used'
      ? t('budgetUsedUp')
      : t(state.kind === 'over' ? 'amountOver' : 'amountLeft', { amount: isolate(amount.text) });
  const [before, after] = state.kind === 'used' ? [words] : words.split(amount.symbol);
  const head = Math.min(LAYER_HEAD, visible);

  return (
    <Animated.View
      style={[
        styles.layer,
        {
          height: props.height,
          backgroundColor: tones.bottom,
          experimental_backgroundImage: `linear-gradient(to bottom, ${tones.top} 0px, ${tones.bottom} 240px)`,
          boxShadow: tones.shadow,
        },
        moved,
      ]}
    >
      <GestureDetector gesture={pan}>
        <View collapsable={false}>
          <Pressable
            accessibilityHint={t('showsTheTransactionsCountedInThisBudget')}
            accessibilityLabel={t('budgetLayerLabel', {
              name,
              state: words,
              spent: wholeAmount(budget.spent, currencyCode).text,
              limit: wholeAmount(budget.limit, currencyCode).text,
            })}
            accessibilityRole="button"
            accessibilityState={{ expanded: open }}
            onPress={onToggle}
            style={{ height: open ? LAYER_HEAD : visible }}
            testID={`budget-row-${name}`}
          >
            <View style={[styles.head, { height: head }]}>
              <SymbolView name={props.icon} size={21} tintColor={tones.ink} />
              <Text
                maxFontSizeMultiplier={1.6}
                numberOfLines={2}
                style={[styles.name, { color: tones.ink }]}
              >
                {name}
              </Text>
              {state.kind === 'over' ? (
                <SymbolView name="exclamationmark.triangle.fill" size={14} tintColor={tones.ink} />
              ) : null}
              <Text
                maxFontSizeMultiplier={1.6}
                numberOfLines={1}
                style={[styles.words, { color: tones.ink }]}
              >
                {before}
                {after === undefined ? null : (
                  <>
                    <Text style={{ color: `${tones.ink}99` }}>{amount.symbol}</Text>
                    {after}
                  </>
                )}
              </Text>
            </View>
          </Pressable>
        </View>
      </GestureDetector>
      {props.children ? (
        <Animated.View
          entering={reduced ? undefined : FadeIn.duration(140)}
          exiting={reduced ? undefined : FadeOut.duration(140)}
        >
          {props.children}
        </Animated.View>
      ) : null}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  layer: {
    position: 'absolute',
    top: 0,
    start: 0,
    end: 0,
    borderTopStartRadius: 34,
    borderTopEndRadius: 34,
    borderCurve: 'continuous',
  },
  head: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 22 },
  name: { flex: 1, fontSize: 17, fontWeight: '600', letterSpacing: -0.25 },
  words: { fontSize: 16, fontWeight: '600', fontVariant: ['tabular-nums'] },
});
