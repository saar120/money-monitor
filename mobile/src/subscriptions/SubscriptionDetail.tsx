import { router } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';
import { useCategoryColor } from '@/activity/category-colors';
import { ConnectionState } from '@/ConnectionState';
import { Figure } from '@/design/Figure';
import { GlassButton } from '@/design/GlassButton';
import { Group, GroupRow } from '@/design/Group';
import { Sticker } from '@/design/Mark';
import { PillButton } from '@/design/PillButton';
import { SheetLight } from '@/design/SheetLight';
import { LARGE_TEXT } from '@/ListRow';
import { currentLocale, t } from '@/localization';
import { Text } from '@/LocalizedText';
import type { RecurringPaymentDetail } from '@/mobile-api';
import { formatUnsignedMoney } from '@/money';
import { useMoneyData } from '@/MoneyData';
import { useAppColors } from '@/theme';
import { paymentKey } from './model.ts';
import { useSubscriptions } from './SubscriptionsProvider';
import { useSubscriptionDetail } from './useSubscriptionDetail';

export function SubscriptionDetail({
  accountId,
  currencyCode,
  merchantKey,
}: {
  accountId: string;
  currencyCode: string;
  merchantKey: string;
}) {
  const colors = useAppColors();
  const { status, detail, loading, error, setRetry } = useSubscriptionDetail(
    accountId,
    currencyCode,
    merchantKey,
  );
  if (status !== 'ready') return <ConnectionState />;
  return (
    <View style={styles.screen}>
      {detail && !loading && !error ? (
        <Loaded detail={detail} />
      ) : (
        <View style={styles.missing}>
          {loading ? (
            <ActivityIndicator color={colors.ink} />
          ) : (
            <>
              <Text style={[styles.text, { color: colors.muted }]}>
                {t('recurringDetailError')}
              </Text>
              <PillButton
                label={t('tryAgain')}
                tint={colors.ink}
                onPress={() => setRetry((value) => value + 1)}
              />
            </>
          )}
        </View>
      )}
      <View style={styles.close}>
        <GlassButton
          icon="xmark"
          accessibilityLabel={t('close')}
          testID="subscription-close"
          onPress={() =>
            router.canGoBack()
              ? router.back()
              : router.replace('/(tabs)/explore/recurring-payments')
          }
        />
      </View>
    </View>
  );
}

function Loaded({ detail }: { detail: RecurringPaymentDetail }) {
  const colors = useAppColors();
  const color = useCategoryColor();
  const large = useWindowDimensions().fontScale >= LARGE_TEXT;
  const currentDate = useMoneyData().home?.currentDate;
  const { result, decide, canDecide, savingKey, saveError, retrySave } = useSubscriptions();
  const [showOthers, setShowOthers] = useState(false);
  const [footHeight, setFootHeight] = useState(0);

  // The provider's copy, so the page and the sheet always agree.
  const key = paymentKey(detail.payment);
  const payment =
    (result && [...result.payments, ...result.suggestions, ...result.excluded])?.find(
      (p) => paymentKey(p) === key,
    ) ?? detail.payment;
  const tint = color(payment.category ?? '');
  const disabled = !result || !canDecide || !!savingKey;
  const saving = savingKey === key;
  const label = (text: Parameters<typeof t>[0]) => t(saving ? 'saving' : text);

  const money = (amount: number) =>
    '\u2066' +
    formatUnsignedMoney(amount, payment.currencyCode, !Number.isInteger(amount)) +
    '\u2069';
  const day = (date: string) =>
    new Intl.DateTimeFormat(currentLocale(), {
      day: 'numeric',
      month: 'long',
      year: date.slice(0, 4) === currentDate?.slice(0, 4) ? undefined : 'numeric',
      timeZone: 'UTC',
    }).format(new Date(date + 'T12:00:00Z'));

  const matched = detail.transactions.filter((row) => row.inPattern);
  const others = detail.transactions.filter((row) => !row.inPattern);
  const rows = (list: typeof matched, prefix: string) =>
    [...list]
      .sort((a, b) => b.date.localeCompare(a.date))
      .map((row, index) => (
        <Pressable
          key={row.id}
          testID={`${prefix}-${index}`}
          accessibilityRole="button"
          accessibilityLabel={`${day(row.date)}, ${money(row.amount)}`}
          accessibilityHint={t('opensTransactionDetails')}
          onPress={() => router.push(`/transaction/${row.id}`)}
          style={({ pressed }) => [
            styles.charge,
            large && styles.stacked,
            pressed && { backgroundColor: colors.press },
          ]}
        >
          <Text style={[styles.text, { color: colors.ink }]}>{day(row.date)}</Text>
          <Figure
            size="row"
            sign="never"
            align={large ? 'start' : 'end'}
            value={row.amount}
            currencyCode={payment.currencyCode}
          />
        </Pressable>
      ));

  const included = payment.source === 'automatic' || payment.source === 'manual';

  return (
    <>
      <ScrollView
        contentInsetAdjustmentBehavior="never"
        testID="subscription-detail"
        contentContainerStyle={[styles.content, { paddingBottom: footHeight }]}
      >
        <SheetLight color={tint} duration={160} />
        <View style={styles.hero}>
          <View>
            <Sticker
              name={payment.name}
              category={payment.category}
              categoryColor={tint}
              size={84}
              tilt={-5}
            />
          </View>
          <Figure
            value={payment.usualAmount}
            currencyCode={payment.currencyCode}
            size="sheet"
            sign="never"
            align="center"
            style={styles.figure}
            accessibilityLabel={`${t('recurringUsualCharge')}, ${money(payment.usualAmount)}`}
          />
          <Text style={[styles.name, { color: colors.ink }]}>{payment.name}</Text>
          <Text style={[styles.text, styles.center, { color: colors.muted }]}>
            {t(payment.frequency === 'monthly' ? 'monthly' : 'everyTwoMonths')} ·{' '}
            {payment.accountName}
          </Text>
          {detail.previousAmount !== null && detail.changedOnDate ? (
            <View style={[styles.changed, { backgroundColor: colors.fill }]}>
              <Text style={[styles.changedText, { color: colors.muted }]}>
                {t('recurringPriceChange', {
                  previous: money(detail.previousAmount),
                  date: day(detail.changedOnDate),
                })}
              </Text>
            </View>
          ) : null}
        </View>
        <Group>
          <GroupRow label={t('recurringYearCost')} value={money(payment.annualCost)} />
          <GroupRow
            label={t('recurringNext')}
            value={t('recurringNextEstimate', { date: day(payment.nextExpectedDate) })}
          />
        </Group>
        <Text accessibilityRole="header" style={[styles.heading, { color: colors.ink }]}>
          {t('recurringPatternCharges')}
        </Text>
        {rows(matched, 'subscription-charge')}
        {others.length > 0 ? (
          <>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('recurringOtherCharges', { count: others.length })}
              accessibilityState={{ expanded: showOthers }}
              onPress={() => setShowOthers(!showOthers)}
              style={({ pressed }) => [
                styles.charge,
                styles.fold,
                pressed && { backgroundColor: colors.press },
              ]}
            >
              <Text style={[styles.text, styles.foldText, { color: colors.muted }]}>
                {t('recurringOtherCharges', { count: others.length })}
              </Text>
              <SymbolView
                name={showOthers ? 'chevron.up' : 'chevron.down'}
                size={13}
                tintColor={colors.faint}
              />
            </Pressable>
            {showOthers ? rows(others, 'subscription-other') : null}
          </>
        ) : null}
      </ScrollView>
      <View
        pointerEvents="box-none"
        onLayout={(e) => setFootHeight(e.nativeEvent.layout.height)}
        style={[
          styles.footer,
          {
            experimental_backgroundImage:
              'linear-gradient(to bottom, ' + colors.raised + '00, ' + colors.raised + ' 36px)',
          },
        ]}
      >
        {saveError ? (
          <Pressable accessibilityRole="button" onPress={retrySave}>
            <Text accessibilityRole="alert" style={[styles.error, { color: colors.critical }]}>
              {t('recurringSaveError')}
            </Text>
          </Pressable>
        ) : null}
        {payment.source === 'suggestion' ? (
          <>
            <PillButton
              label={label('subscription')}
              testID="subscription-include"
              disabled={disabled}
              onPress={() => decide(payment, 'include')}
            />
            <PillButton
              label={t('recurringNotRecurring')}
              tint={colors.ink}
              testID="subscription-not-recurring"
              disabled={disabled}
              onPress={() => decide(payment, 'exclude')}
            />
          </>
        ) : (
          <PillButton
            label={label(included ? 'recurringExclude' : 'recurringUndo')}
            tint={colors.ink}
            testID={included ? 'subscription-exclude' : 'subscription-undo'}
            disabled={disabled}
            onPress={() => decide(payment, included ? 'exclude' : 'auto')}
          />
        )}
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  missing: { flex: 1, justifyContent: 'center', paddingHorizontal: 20, gap: 14 },
  close: { position: 'absolute', top: 18, end: 16 },
  content: { paddingHorizontal: 16 },
  hero: { alignItems: 'center', paddingTop: 49.5, paddingBottom: 16 },
  figure: { marginTop: 15.5 },
  name: {
    fontSize: 21,
    lineHeight: 27,
    fontWeight: '600',
    letterSpacing: -0.42,
    textAlign: 'center',
    marginTop: 6,
  },
  text: { fontSize: 17, lineHeight: 22 },
  center: { textAlign: 'center' },
  changed: { marginTop: 12, borderRadius: 24, paddingHorizontal: 14, paddingVertical: 6 },
  changedText: { fontSize: 15, lineHeight: 20, textAlign: 'center' },
  heading: {
    fontSize: 22,
    lineHeight: 28,
    fontWeight: '700',
    marginTop: 28,
    marginBottom: 6,
    paddingHorizontal: 4,
  },
  charge: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    minHeight: 46,
    marginHorizontal: -8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 14,
  },
  stacked: { flexDirection: 'column', alignItems: 'flex-start', gap: 4 },
  fold: { marginTop: 14 },
  foldText: { flexShrink: 1 },
  footer: {
    position: 'absolute',
    bottom: 0,
    start: 0,
    end: 0,
    gap: 8,
    paddingHorizontal: 21,
    paddingTop: 36,
    paddingBottom: 32,
  },
  error: { fontSize: 15, textAlign: 'center' },
});
