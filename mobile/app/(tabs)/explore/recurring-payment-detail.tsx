import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { ConnectionState } from '@/ConnectionState';
import { currentLocale, t } from '@/localization';
import { Text } from '@/LocalizedText';
import { useMoneyData } from '@/MoneyData';
import { fixtureRecurringPaymentDetail } from '@/subscriptions/fixtures.ts';
import { getFixtureScenario } from '@/fixture-selection';
import { fetchRecurringPaymentDetail, type RecurringPaymentDetail } from '@/mobile-api';
import { formatMoney } from '@/money';
import { useAppColors, layout } from '@/theme';
import { ListRow } from '@/ListRow';
import { MerchantMark } from '@/MerchantMark';

function money(amount: number, currencyCode: string) {
  return formatMoney(amount, currencyCode, true).replace(/^\+/, '');
}

function displayDate(value: string) {
  return new Intl.DateTimeFormat(currentLocale(), {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${value}T00:00:00Z`));
}

export default function RecurringPaymentDetailScreen() {
  const colors = useAppColors();
  const { accountId, currencyCode, merchantKey } = useLocalSearchParams<{
    accountId: string;
    currencyCode: string;
    merchantKey: string;
  }>();
  const { credential, source, status } = useMoneyData();
  const [detail, setDetail] = useState<RecurringPaymentDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [showOthers, setShowOthers] = useState(false);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    if (status !== 'ready') return;
    if (source === 'fixture') {
      const demo = fixtureRecurringPaymentDetail(getFixtureScenario(), merchantKey);
      setDetail(demo);
      setError(!demo);
      setLoading(false);
      return;
    }
    if (!credential || !accountId || !currencyCode || !merchantKey) {
      setError(true);
      setLoading(false);
      return;
    }
    let current = true;
    setLoading(true);
    setError(false);
    void fetchRecurringPaymentDetail(credential, {
      accountId,
      currencyCode,
      merchantKey,
    })
      .then((value) => {
        if (current) setDetail(value);
      })
      .catch(() => {
        if (current) setError(true);
      })
      .finally(() => {
        if (current) setLoading(false);
      });
    return () => {
      current = false;
    };
  }, [accountId, credential, currencyCode, merchantKey, retry, source, status]);

  if (status !== 'ready') return <ConnectionState />;

  const matched = detail?.transactions.filter((row) => row.inPattern) ?? [];
  const others = detail?.transactions.filter((row) => !row.inPattern) ?? [];
  const chargeRows = (rows: typeof matched) =>
    rows.map((row) => (
      <Pressable
        key={row.id}
        accessibilityRole="button"
        accessibilityHint={t('opensTransactionDetails')}
        onPress={() => router.push(`/transaction/${row.id}`)}
      >
        <ListRow
          title={row.description}
          detail={displayDate(row.date)}
          amount={money(row.amount, detail!.payment.currencyCode)}
        />
      </Pressable>
    ));

  return (
    <>
      <Stack.Screen options={{ title: detail?.payment.name ?? t('subscriptionDetails') }} />
      <ScrollView
        style={{ backgroundColor: colors.background }}
        contentContainerStyle={styles.content}
        contentInsetAdjustmentBehavior="automatic"
        testID="recurring-payment-detail"
      >
        {loading ? (
          <ActivityIndicator style={styles.feedback} color={colors.accent} />
        ) : error || !detail ? (
          <View style={styles.feedback}>
            <Text style={[styles.note, { color: colors.secondary }]}>
              {t('recurringDetailError')}
            </Text>
            <Pressable accessibilityRole="button" onPress={() => setRetry((value) => value + 1)}>
              <Text style={[styles.link, { color: colors.accent }]}>{t('tryAgain')}</Text>
            </Pressable>
          </View>
        ) : (
          <>
            <View style={styles.hero}>
              <MerchantMark name={detail.payment.name} size={56} />
              <Text style={[layout.figureLabel, styles.label, { color: colors.secondary }]}>
                {t('recurringUsualCharge')}
              </Text>
              <Text allowFontScaling={false} style={[layout.figure, { color: colors.text }]}>
                {money(detail.payment.usualAmount, detail.payment.currencyCode)}
              </Text>
              <Text style={[styles.note, { color: colors.secondary }]}>
                {t(detail.payment.frequency === 'monthly' ? 'monthly' : 'everyTwoMonths')} ·{' '}
                {detail.payment.accountName}
              </Text>
            </View>
            <View style={styles.year}>
              <Text style={[styles.yearText, { color: colors.secondary }]}>
                {t('recurringYearCost')}
              </Text>
              <Text style={[styles.yearText, styles.yearValue, { color: colors.text }]}>
                {money(detail.payment.annualCost, detail.payment.currencyCode)}
              </Text>
            </View>
            {detail.previousAmount !== null && detail.changedOnDate && (
              <Text style={[styles.note, { color: colors.secondary }]}>
                {t('recurringPriceChange', {
                  previous: money(detail.previousAmount, detail.payment.currencyCode),
                  current: money(detail.payment.usualAmount, detail.payment.currencyCode),
                  date: displayDate(detail.changedOnDate),
                })}
              </Text>
            )}
            <Text style={[styles.note, { color: colors.secondary }]}>
              {t('recurringNextEstimate', { date: displayDate(detail.payment.nextExpectedDate) })}
            </Text>
            <Text style={[layout.sectionTitle, { color: colors.text }]}>
              {t('recurringPatternCharges')}
            </Text>
            {chargeRows(matched)}
            {others.length > 0 && (
              <>
                <Pressable accessibilityRole="button" onPress={() => setShowOthers(!showOthers)}>
                  <Text style={[styles.otherHeading, { color: colors.accent }]}>
                    {t('recurringOtherCharges', { count: others.length })} {showOthers ? '−' : '+'}
                  </Text>
                </Pressable>
                {showOthers && chargeRows(others)}
              </>
            )}
          </>
        )}
      </ScrollView>
    </>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: 20, paddingBottom: 40 },
  feedback: { paddingTop: 60, alignItems: 'center', gap: 14 },
  hero: { alignItems: 'center', paddingTop: 16 },
  label: { marginTop: 14 },
  note: { fontSize: 13, lineHeight: 20, marginTop: 4 },
  link: { fontSize: 14, fontWeight: '600', padding: 10 },
  year: { marginTop: 24, marginBottom: 6, flexDirection: 'row', justifyContent: 'space-between' },
  yearText: { fontSize: 15, lineHeight: 20 },
  yearValue: { fontWeight: '600', fontVariant: ['tabular-nums'] },
  otherHeading: { fontSize: 15, fontWeight: '600', marginTop: 26, marginBottom: 12 },
});
