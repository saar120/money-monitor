import { router } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useEffect, useRef, useState } from 'react';
import { ActionSheetIOS, ActivityIndicator, StyleSheet, View } from 'react-native';
import Animated, {
  FadeInDown,
  FadeOutUp,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useCategoryColor } from '@/activity/category-colors';
import { CategoryPickerSheet } from '@/CategoryPickerSheet';
import { ConnectionState } from '@/ConnectionState';
import { GlassButton, ScaleButton } from '@/design/GlassButton';
import { PillButton } from '@/design/PillButton';
import { SheetLight } from '@/design/SheetLight';
import type { Transaction } from '@/fixtures';
import { t } from '@/localization';
import { Text } from '@/LocalizedText';
import { useMoneyData } from '@/MoneyData';
import { ReviewCard, useCardSurface, type Departure, type ThrowSide } from '@/review/ReviewCard';
import { ReviewDone } from '@/review/ReviewDone';
import { useReviewSession } from '@/review/useReviewSession';
import { useAppColors } from '@/theme';
import { ownerLabel } from '@/translations';

type Leaving = { key: string; card: Transaction; suggestions: string[]; departure: Departure };

function close() {
  if (router.canGoBack()) router.back();
  else router.replace('/(tabs)/home');
}

export default function ReviewScreen() {
  const colors = useAppColors();
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  const colorFor = useCategoryColor();
  const surface = useCardSurface();
  const { canMutate } = useMoneyData();
  const review = useReviewSession();
  const { current, viewState, options } = review;
  const [leaving, setLeaving] = useState<Leaving[]>([]);
  // How often each card has left, so a returning one is a new card and not the one flying off.
  const [laps, setLaps] = useState<Record<string, number>>({});
  const [height, setHeight] = useState(0);
  const [picker, setPicker] = useState<string | null>(null);
  const pressedAt = useRef(0);
  const keyOf = (id: string) => `${id}:${laps[id] ?? 0}`;

  const suggestions =
    current?.categorySuggestions?.filter((label) => options.categories.includes(label)) ?? [];

  /** Sends the top card away. The save starts at once; the motion only follows it. */
  function depart(side: ThrowSide, velocity = 0, suggestion?: string) {
    if (!current) return false;
    const accepted =
      side === 'confirm' ? review.confirm(current.id, suggestion) : review.later(current.id);
    if (!accepted) return false;
    const key = keyOf(current.id);
    if (!reduced)
      setLeaving((items) => [
        ...items,
        { key, card: current, suggestions, departure: { side, velocity } },
      ]);
    setLaps((value) => ({ ...value, [current.id]: (value[current.id] ?? 0) + 1 }));
    return true;
  }
  // A double tap must not also answer the card that was not seen yet.
  function press(side: ThrowSide, suggestion?: string) {
    if (Date.now() - pressedAt.current < 350) return;
    pressedAt.current = Date.now();
    depart(side, 0, suggestion);
  }
  function chooseOwner(card: Transaction) {
    const labels = options.owners.map(ownerLabel);
    ActionSheetIOS.showActionSheetWithOptions(
      {
        title: t('chooseOwner'),
        options: [...labels, t('cancel')],
        cancelButtonIndex: labels.length,
        tintColor: colors.ink,
      },
      (index) => {
        const owner = options.owners[index];
        if (owner) review.saveField(card.id, { owner });
      },
    );
  }

  if (!canMutate)
    return (
      <View style={styles.screen}>
        <ConnectionState />
        <View style={[styles.floatingClose, { top: insets.top + 6 }]}>
          <GlassButton icon="xmark" accessibilityLabel={t('close')} onPress={close} />
        </View>
      </View>
    );

  const gone = leaving.map((item) => item.key);
  const cards = [
    ...(current && !gone.includes(keyOf(current.id))
      ? [{ key: keyOf(current.id), card: current, suggestions, departure: undefined }]
      : []),
    ...leaving,
  ];
  const position = Math.min(review.done + 1, review.total);

  return (
    <View
      testID="review-screen"
      style={[
        styles.screen,
        { backgroundColor: colors.canvas, paddingBottom: Math.max(insets.bottom, 12) },
      ]}
    >
      <SheetLight color={current ? colorFor(current.category) : null} />
      <View style={[styles.header, { paddingTop: insets.top + 6 }]}>
        <GlassButton
          icon="xmark"
          accessibilityLabel={t('close')}
          testID="review-close"
          onPress={close}
        />
        <View
          accessible
          accessibilityRole="header"
          accessibilityLabel={
            review.remaining
              ? t('transactionsToReview', { count: review.remaining })
              : viewState === 'loading'
                ? t('savingChanges')
                : t('inboxZero')
          }
          style={styles.counter}
        >
          {review.remaining ? (
            <>
              <Animated.View
                key={position}
                entering={reduced ? undefined : FadeInDown.duration(220)}
                exiting={reduced ? undefined : FadeOutUp.duration(160)}
              >
                <Text maxFontSizeMultiplier={1.3} style={[styles.count, { color: colors.ink }]}>
                  {position}
                </Text>
              </Animated.View>
              <Text maxFontSizeMultiplier={1.3} style={[styles.count, { color: colors.ink }]}>
                {t('ofTotal', { total: review.total })}
              </Text>
            </>
          ) : (
            <Text maxFontSizeMultiplier={1.3} style={[styles.count, { color: colors.ink }]}>
              {viewState === 'loading' ? t('savingChanges') : t('inboxZero')}
            </Text>
          )}
        </View>
        <View style={styles.spacer} />
      </View>
      <Progress value={review.total ? review.done / review.total : 1} />

      {viewState === 'complete' && !leaving.length ? (
        <ReviewDone reviewed={review.reviewed} onDone={close} />
      ) : viewState === 'error' ? (
        <View style={styles.state} testID="review-error">
          <SymbolView name="exclamationmark.triangle.fill" size={44} tintColor={colors.warning} />
          <Text style={[styles.stateTitle, { color: colors.ink }]}>{t('couldnTLoadReview')}</Text>
          <Text style={[styles.stateBody, { color: colors.muted }]}>{review.loadError}</Text>
          <PillButton label={t('tryAgain')} onPress={() => void review.reload()} />
        </View>
      ) : (
        <View style={styles.stack}>
          {viewState === 'loading' && !leaving.length ? (
            <View style={styles.state}>
              <ActivityIndicator color={colors.ink} />
              <Text style={{ color: colors.muted }}>{t('loadingReviewQueue')}</Text>
            </View>
          ) : null}
          {current && height
            ? [2, 1]
                .filter((depth) => review.behind >= depth)
                .map((depth) => (
                  <View
                    key={depth}
                    pointerEvents="none"
                    accessibilityElementsHidden
                    style={styles.behind}
                  >
                    <View
                      style={[
                        surface,
                        styles.behindCard,
                        {
                          height,
                          transform: [{ translateY: depth * 10 }, { scale: 1 - depth * 0.05 }],
                        },
                      ]}
                    />
                  </View>
                ))
            : null}
          {cards.map(({ key, card, suggestions: choices, departure }) => (
            <ReviewCard
              key={key}
              card={card}
              departure={departure}
              suggestions={choices}
              today={review.today}
              currencyCode={review.currencyCode}
              error={departure ? null : review.cardError}
              returning={!departure && !key.endsWith(':0') && review.refused}
              busy={!departure && review.busy}
              canLater={review.canLater}
              onLayout={
                departure ? undefined : (event) => setHeight(event.nativeEvent.layout.height)
              }
              onThrow={depart}
              onGone={() => setLeaving((items) => items.filter((item) => item.key !== key))}
              onSuggest={(category) => press('confirm', category)}
              onCategory={() => setPicker(card.id)}
              onOwner={() => chooseOwner(card)}
              onInclude={(included) => review.saveField(card.id, { included })}
            />
          ))}
        </View>
      )}

      {current && viewState === 'transaction' ? (
        <View style={styles.foot}>
          {review.canLater ? (
            <ScaleButton
              containerStyle={styles.later}
              disabled={review.busy}
              onPress={() => press('later')}
              testID="review-later"
              style={[styles.laterButton, { backgroundColor: colors.fill }]}
            >
              <Text maxFontSizeMultiplier={1.5} style={[styles.laterText, { color: colors.ink }]}>
                {t('later')}
              </Text>
            </ScaleButton>
          ) : null}
          <View style={styles.confirm}>
            <PillButton
              label={t(review.busy ? 'saving' : 'looksRight')}
              testID="looks-right"
              disabled={review.busy || current.category === 'Uncategorized'}
              onPress={() => press('confirm')}
            />
          </View>
        </View>
      ) : null}
      <CategoryPickerSheet
        visible={picker !== null}
        categories={options.categories}
        selected={current?.category}
        onClose={() => setPicker(null)}
        onSelect={(category) => {
          if (picker) review.pickCategory(picker, category);
          setPicker(null);
        }}
      />
    </View>
  );
}

function Progress({ value }: { value: number }) {
  const colors = useAppColors();
  const reduced = useReducedMotion();
  const progress = useSharedValue(value);
  useEffect(() => {
    progress.set(reduced ? value : withTiming(value, { duration: 360 }));
  }, [progress, reduced, value]);
  const fill = useAnimatedStyle(() => ({ width: `${progress.get() * 100}%` }));
  return (
    <View style={[styles.track, { backgroundColor: colors.fill }]}>
      <Animated.View style={[styles.fill, { backgroundColor: colors.ink }, fill]} />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  floatingClose: { position: 'absolute', start: 16 },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16 },
  counter: { flex: 1, flexDirection: 'row', justifyContent: 'center', gap: 4 },
  count: { fontSize: 17, lineHeight: 22, fontWeight: '600', fontVariant: ['tabular-nums'] },
  spacer: { width: 44 },
  track: { height: 3, borderRadius: 2, overflow: 'hidden', marginHorizontal: 20, marginTop: 12 },
  fill: { height: 3, borderRadius: 2 },
  stack: { flex: 1, marginHorizontal: 16, marginTop: 16, marginBottom: 28 },
  behind: { ...StyleSheet.absoluteFill, justifyContent: 'center' },
  behindCard: { transformOrigin: 'bottom' },
  state: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 10, padding: 32 },
  stateTitle: { fontSize: 22, lineHeight: 28, fontWeight: '700', textAlign: 'center' },
  stateBody: { fontSize: 15, lineHeight: 21, textAlign: 'center' },
  foot: { flexDirection: 'row', gap: 10, paddingHorizontal: 16 },
  later: { flex: 1 },
  laterButton: {
    minHeight: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
  },
  laterText: { fontSize: 18, fontWeight: '600' },
  confirm: { flex: 2 },
});
