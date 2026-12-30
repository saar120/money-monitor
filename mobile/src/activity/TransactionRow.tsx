import { useEffect, useRef, type RefObject } from 'react';
import { I18nManager, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, {
  LinearTransition,
  useReducedMotion,
  FadeInLeft,
  FadeInRight,
} from 'react-native-reanimated';
import Swipeable, { type SwipeableMethods } from 'react-native-gesture-handler/ReanimatedSwipeable';
import { SymbolView } from 'expo-symbols';
import { Mark } from '@/design/Mark';
import { Figure } from '@/design/Figure';
import { BACK_EDGE, LARGE_TEXT } from '@/ListRow';
import { Text } from '@/LocalizedText';
import { t } from '@/localization';
import { useAppColors } from '@/theme';
import { categoryLabel } from '@/translations.ts';
import { formatMoney } from '@/money';
import type { Transaction } from '@/fixtures.ts';
import { useCategoryColor } from './category-colors';
import type { Selection } from './useSelection';

export type OpenRow = SwipeableMethods;
const rtl = I18nManager.isRTL;
export function TransactionRow({
  transaction,
  selection,
  open,
  canMutate,
  blur,
  onDetails,
}: {
  transaction: Transaction;
  selection: Selection;
  open: RefObject<OpenRow | null>;
  canMutate: boolean;
  blur: () => void;
  onDetails: () => void;
}) {
  const colors = useAppColors();
  const color = useCategoryColor();
  const large = useWindowDimensions().fontScale >= LARGE_TEXT;
  const reduced = useReducedMotion();
  const layout = reduced ? undefined : LinearTransition.duration(180);
  const ref = useRef<SwipeableMethods>(null);
  const dragging = useRef(false);
  const { selecting, selectedSet, bulkBusy } = selection;
  const selected = selectedSet.has(transaction.id);
  const enabled = canMutate && !selecting && !bulkBusy;
  useEffect(() => {
    const row = ref.current;
    return () => {
      if (open.current === row) open.current = null;
    };
  }, [open, transaction.id]);
  function close() {
    const current = open.current;
    open.current = null;
    current?.close();
    return !!current;
  }
  function act(review: boolean) {
    close();
    blur();
    if (!enabled) return;
    if (review) {
      if (transaction.needsReview) void selection.reviewRow(transaction);
    } else selection.setPicker({ kind: 'row', transaction });
  }
  function action(review: boolean) {
    const tint = review ? colors.canvas : colors.ink;
    return (
      <Pressable
        accessible={false}
        accessibilityElementsHidden
        onPress={() => act(review)}
        style={[
          styles.action,
          { width: review ? 128 : 88, backgroundColor: review ? colors.positive : colors.fill },
        ]}
      >
        <SymbolView name={review ? 'checkmark' : 'tag'} size={20} tintColor={tint} />
        <Text adjustsFontSizeToFit numberOfLines={1} style={[styles.flag, { color: tint }]}>
          {review ? t('reviewed') : t('category')}
        </Text>
      </Pressable>
    );
  }
  const start = transaction.needsReview ? () => action(true) : undefined;
  const end = () => action(false);
  const actions = [{ name: 'category', label: t('category') }];
  if (transaction.needsReview) actions.push({ name: 'reviewed', label: t('reviewed') });
  function onPress() {
    if (dragging.current || close()) return;
    blur();
    if (!selecting) onDetails();
    else if (!bulkBusy) selection.toggleSelection(transaction.id);
  }
  function onLongPress() {
    if (!enabled || dragging.current || close()) return;
    blur();
    selection.start(transaction.id);
  }
  return (
    <Swipeable
      ref={ref}
      enabled={enabled}
      friction={1}
      overshootFriction={8}
      hitSlop={BACK_EDGE}
      leftThreshold={rtl ? 44 : 120}
      rightThreshold={rtl ? 120 : 44}
      renderLeftActions={rtl ? end : start}
      renderRightActions={rtl ? start : end}
      onSwipeableOpenStartDrag={() => {
        dragging.current = true;
        if (open.current !== ref.current) close();
      }}
      onSwipeableCloseStartDrag={() => {
        dragging.current = true;
      }}
      onSwipeableWillOpen={(direction) => {
        if (open.current !== ref.current) close();
        open.current = ref.current;
        if (transaction.needsReview && direction === (rtl ? 'left' : 'right')) act(true);
      }}
      onSwipeableWillClose={() => {
        if (open.current === ref.current) open.current = null;
      }}
    >
      <Pressable
        onPressIn={() => {
          dragging.current = false;
        }}
        accessibilityActions={enabled ? actions : undefined}
        onAccessibilityAction={(e) => act(e.nativeEvent.actionName === 'reviewed')}
        accessibilityRole={selecting ? 'checkbox' : 'button'}
        accessibilityState={selecting ? { checked: selected } : undefined}
        accessibilityLabel={[
          transaction.merchant,
          formatMoney(transaction.amount, transaction.currencyCode, true),
          categoryLabel(transaction.category),
          transaction.account,
          transaction.note ? t('note') : '',
          transaction.pending ? t('pending') : '',
          transaction.needsReview ? t('needsReview') : '',
        ]
          .filter(Boolean)
          .join(', ')}
        accessibilityHint={selecting ? undefined : t('opensTransactionDetails')}
        // Stays set while selecting: without it, lifting the finger counts as a tap and unselects.
        onLongPress={canMutate ? onLongPress : undefined}
        onPress={onPress}
        testID={`transaction-${transaction.id}`}
        style={({ pressed }) => [
          styles.row,
          { backgroundColor: pressed ? colors.press : selected ? colors.fill : colors.canvas },
        ]}
      >
        <View
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={styles.content}
        >
          {selecting && (
            <Animated.View
              entering={reduced ? undefined : (rtl ? FadeInRight : FadeInLeft).duration(180)}
            >
              <SymbolView
                name={selected ? 'checkmark.circle.fill' : 'circle'}
                size={22}
                tintColor={selected ? colors.ink : colors.ghost}
              />
            </Animated.View>
          )}
          <Animated.View layout={layout}>
            <Mark
              name={transaction.merchant}
              category={transaction.category}
              categoryColor={color(transaction.category)}
              size={42}
            />
          </Animated.View>
          <Animated.View layout={layout} style={[styles.body, !large && styles.horizontal]}>
            <View style={styles.name}>
              <View style={styles.horizontal}>
                <Text
                  maxFontSizeMultiplier={1.6}
                  numberOfLines={large ? 2 : 1}
                  style={[styles.merchant, { color: colors.ink }]}
                >
                  {transaction.merchant}
                </Text>
                {!!transaction.note && (
                  <SymbolView name="note.text" size={13} tintColor={colors.faint} />
                )}
              </View>
              <Text
                maxFontSizeMultiplier={1.5}
                numberOfLines={1}
                style={{ fontSize: 15, color: colors.muted }}
              >
                {categoryLabel(transaction.category)} · {transaction.account}
              </Text>
            </View>
            <View style={{ alignItems: large ? 'flex-start' : 'flex-end', gap: 2 }}>
              <Figure
                size="row"
                align="end"
                value={transaction.amount}
                currencyCode={transaction.currencyCode}
                tone={transaction.amount > 0 ? 'positive' : 'default'}
                sign="always"
              />
              {transaction.pending ? (
                <View style={styles.horizontal}>
                  <SymbolView name="clock" size={12} tintColor={colors.muted} />
                  <Text maxFontSizeMultiplier={1.5} style={[styles.flag, { color: colors.muted }]}>
                    {t('pending')}
                  </Text>
                </View>
              ) : transaction.needsReview ? (
                <Text maxFontSizeMultiplier={1.5} style={[styles.flag, { color: colors.warning }]}>
                  {t('check')}
                </Text>
              ) : null}
            </View>
          </Animated.View>
        </View>
      </Pressable>
    </Swipeable>
  );
}
const styles = StyleSheet.create({
  row: { paddingHorizontal: 20, paddingVertical: 8, minHeight: 64, justifyContent: 'center' },
  content: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  horizontal: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  body: { flex: 1, gap: 6 },
  name: { flexGrow: 1, flexShrink: 1, minWidth: 0, gap: 2 },
  merchant: { flexShrink: 1, fontSize: 17, fontWeight: '600', letterSpacing: -0.17 },
  flag: { fontSize: 13, fontWeight: '500' },
  action: { alignItems: 'center', justifyContent: 'center', gap: 4 },
});
