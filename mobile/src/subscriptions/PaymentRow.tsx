import { useRef, useEffect, type RefObject } from 'react';
import { I18nManager, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import Swipeable, { type SwipeableMethods } from 'react-native-gesture-handler/ReanimatedSwipeable';
import { router } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { Mark } from '@/design/Mark';
import { Figure } from '@/design/Figure';
import { useCategoryColor } from '@/activity/category-colors';
import { Text } from '@/LocalizedText';
import { BACK_EDGE, LARGE_TEXT } from '@/ListRow';
import { currentLocale, t } from '@/localization';
import { useAppColors } from '@/theme';
import type { RecurringPayment } from '@/mobile-api';
import { isLate, type CalendarEntry } from '../../../src/shared/subscription-calendar.ts';
import { useSubscriptions } from './SubscriptionsProvider';

export function dateLabel(date: string, short = false) {
  return new Intl.DateTimeFormat(currentLocale(), {
    weekday: short ? undefined : 'long',
    month: short ? 'short' : 'long',
    day: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(date + 'T12:00:00Z'));
}
export function openPayment({ accountId, currencyCode, merchantKey }: RecurringPayment) {
  router.push({
    pathname: '/(tabs)/explore/recurring-payment-detail',
    params: { accountId, currencyCode, merchantKey },
  });
}
type Props = {
  payment: RecurringPayment;
  open: RefObject<SwipeableMethods | null>;
  entry?: CalendarEntry<RecurringPayment>;
  excluded?: boolean;
  legacy?: boolean;
};
export function PaymentRow({ payment: p, entry, open, excluded, legacy }: Props) {
  const c = useAppColors(),
    color = useCategoryColor();
  const { result, decide, canDecide, savingKey } = useSubscriptions();
  const large = useWindowDimensions().fontScale >= LARGE_TEXT;
  const ref = useRef<SwipeableMethods>(null),
    dragging = useRef(false);
  const enabled = canDecide && !savingKey;
  const swipe = !entry && !excluded;
  const late = entry && isLate(entry, result?.asOfDate ?? '');
  const charged = entry?.status === 'charged';
  const detail = entry
    ? dateLabel(entry.date)
    : legacy
      ? t('lastAndNextCharge', {
          last: dateLabel(p.lastChargeDate, true),
          next: dateLabel(p.nextExpectedDate, true),
        })
      : [t(p.frequency === 'monthly' ? 'monthly' : 'everyTwoMonths'), p.accountName].join(' · ');
  useEffect(() => {
    const row = ref.current;
    return () => {
      if (open.current === row) open.current = null;
    };
  }, [open]);
  function close() {
    const row = open.current;
    open.current = null;
    row?.close();
    return !!row;
  }
  function exclude() {
    close();
    if (enabled) decide(p, 'exclude');
  }
  const action = () => (
    <Pressable
      disabled={!enabled}
      accessibilityElementsHidden
      onPress={exclude}
      style={[s.action, { backgroundColor: c.fill }]}
    >
      <SymbolView name="minus.circle" size={20} tintColor={c.ink} />
      <Text adjustsFontSizeToFit numberOfLines={1} style={{ color: c.ink }}>
        {t('recurringExclude')}
      </Text>
    </Pressable>
  );
  const row = (
    <View style={s.row}>
      <Pressable
        accessibilityRole="button"
        accessibilityHint={t('recurringOpenDetails')}
        testID={swipe ? `subscription-${p.name}` : undefined}
        accessibilityActions={
          swipe && enabled ? [{ name: 'exclude', label: t('recurringExclude') }] : undefined
        }
        onAccessibilityAction={(e) => {
          if (e.nativeEvent.actionName === 'exclude') exclude();
        }}
        onPressIn={() => {
          dragging.current = false;
        }}
        onPress={() => {
          if (!dragging.current && !close()) openPayment(p);
        }}
        style={({ pressed }) => [s.tap, { backgroundColor: pressed ? c.press : c.canvas }]}
      >
        <Mark
          size={42}
          name={p.name}
          category={p.category}
          categoryColor={color(p.category ?? '')}
        />
        <View style={[s.flex, !large && s.row]}>
          <View style={s.flex}>
            <Text numberOfLines={large ? 2 : 1} style={[s.name, { color: c.ink }]}>
              {p.name}
            </Text>
            <View style={s.detail}>
              {(late || charged) && (
                <SymbolView
                  name={late ? 'clock' : 'checkmark'}
                  tintColor={late ? c.warning : c.positive}
                  size={12}
                />
              )}
              {late && <Text style={{ color: c.warning, fontSize: 15 }}>{t('late')}</Text>}
              <Text
                numberOfLines={large ? 2 : 1}
                style={{ color: c.muted, fontSize: 15, flexShrink: 1 }}
              >
                {detail}
              </Text>
            </View>
          </View>
          <Figure
            size="row"
            align={large ? 'start' : 'end'}
            sign="never"
            tone={charged ? 'muted' : 'default'}
            value={entry?.amount ?? p.usualAmount}
            currencyCode={p.currencyCode}
          />
        </View>
      </Pressable>
      {excluded && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('recurringUndo') + ', ' + p.name}
          disabled={!enabled}
          style={[s.undo, { backgroundColor: c.fill }]}
          onPress={() => decide(p, 'auto')}
        >
          <Text style={{ color: c.ink }}>{t('recurringUndo')}</Text>
        </Pressable>
      )}
    </View>
  );
  const rtl = I18nManager.isRTL;
  return swipe ? (
    <Swipeable
      ref={ref}
      enabled={enabled}
      friction={1}
      overshootFriction={8}
      hitSlop={BACK_EDGE}
      leftThreshold={rtl ? 44 : 120}
      rightThreshold={rtl ? 120 : 44}
      renderLeftActions={rtl ? action : undefined}
      renderRightActions={rtl ? undefined : action}
      onSwipeableOpenStartDrag={() => {
        dragging.current = true;
        if (open.current !== ref.current) close();
      }}
      onSwipeableCloseStartDrag={() => {
        dragging.current = true;
      }}
      onSwipeableWillOpen={() => {
        if (open.current !== ref.current) close();
        open.current = ref.current;
      }}
      onSwipeableWillClose={() => {
        if (open.current === ref.current) open.current = null;
      }}
    >
      {row}
    </Swipeable>
  ) : (
    row
  );
}
const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  tap: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 20,
    paddingVertical: 8,
    minHeight: 60,
  },
  flex: { flex: 1, gap: 2 },
  detail: { flexDirection: 'row', gap: 4, alignItems: 'center' },
  name: { fontSize: 17, fontWeight: '600' },
  action: { width: 88, alignItems: 'center', justifyContent: 'center', borderRadius: 16 },
  undo: { marginEnd: 20, paddingHorizontal: 14, paddingVertical: 10, borderRadius: 24 },
});
