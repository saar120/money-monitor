import { randomUUID } from 'expo-crypto';
import { MobileRequestError } from '@/request-error';
import { useEffect, useRef, useState } from 'react';
import { router } from 'expo-router';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { ConnectionState } from '@/ConnectionState';
import { currentLocale, t } from '@/localization';
import { Text } from '@/LocalizedText';
import { useMoneyData } from '@/MoneyData';
import { fixtureRecurringPayments } from '@/subscriptions/fixtures.ts';
import { getFixtureScenario } from '@/fixture-selection';
import { SubscriptionCalendar } from '@/SubscriptionCalendar';
import {
  fetchRecurringPayments,
  saveRecurringPaymentDecision,
  type RecurringPayment,
  type RecurringPayments,
} from '@/mobile-api';
import { formatMoney } from '@/money';
import { useAppColors, layout } from '@/theme';
import { ListRow } from '@/ListRow';
import { MerchantMark } from '@/MerchantMark';

function shortDate(value: string) {
  return new Intl.DateTimeFormat(currentLocale(), {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  }).format(new Date(`${value}T00:00:00Z`));
}

function exactMoney(value: number, currencyCode: string) {
  return formatMoney(value, currencyCode, true).replace(/^\+/, '');
}

function frequencyLabel(value: 'monthly' | 'everyTwoMonths') {
  return t(value === 'monthly' ? 'monthly' : 'everyTwoMonths');
}

export default function RecurringPaymentsScreen() {
  const colors = useAppColors();
  const { credential, home, revision, source, status } = useMoneyData();
  const [result, setResult] = useState<RecurringPayments | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [saveError, setSaveError] = useState(false);
  const [saving, setSaving] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const requestVersion = useRef(0);
  const decisionInFlight = useRef(false);
  const pendingDecision = useRef<{
    key: string;
    decision: string;
    commandId: string;
    payment: RecurringPayment;
  } | null>(null);
  const refreshTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => {
    if (status !== 'ready' || !home) return;
    if (source === 'fixture') {
      setResult(fixtureRecurringPayments(getFixtureScenario()));
      setLoading(false);
      return;
    }
    if (!credential) return;
    let current = true;
    const version = ++requestVersion.current;
    let failures = 0;
    const scheduleRefresh = (value: RecurringPayments) => {
      if (!value.classificationPending) return;
      refreshTimer.current = setTimeout(
        () => {
          void fetchRecurringPayments(credential)
            .then((refreshed) => {
              if (!current || version !== requestVersion.current) return;
              failures = 0;
              setError(false);
              setResult(refreshed);
              scheduleRefresh(refreshed);
            })
            .catch(() => {
              if (current && version === requestVersion.current) {
                failures++;
                setError(true);
                scheduleRefresh(value);
              }
            });
        },
        Math.min(30000, 5000 * 2 ** Math.min(failures, 3)),
      );
    };
    setLoading(true);
    setError(false);
    void fetchRecurringPayments(credential)
      .then((value) => {
        if (!current || version !== requestVersion.current) return;
        setResult(value);
        scheduleRefresh(value);
      })
      .catch(() => {
        if (current && version === requestVersion.current) setError(true);
      })
      .finally(() => {
        if (current && version === requestVersion.current) setLoading(false);
      });
    return () => {
      current = false;
      requestVersion.current++;
      clearTimeout(refreshTimer.current);
    };
  }, [attempt, credential, home, revision, source, status]);

  if (status !== 'ready' || !home || (source !== 'fixture' && !credential))
    return <ConnectionState />;

  async function decide(payment: RecurringPayment, decision: 'include' | 'exclude' | 'auto') {
    if (!credential || decisionInFlight.current) return;
    const key = `${payment.accountId}:${payment.currencyCode}:${payment.merchantKey}`;
    if (
      pendingDecision.current &&
      (pendingDecision.current.key !== key || pendingDecision.current.decision !== decision)
    ) {
      setSaveError(true);
      return;
    }
    pendingDecision.current ??= { key, decision, commandId: randomUUID(), payment: { ...payment } };
    decisionInFlight.current = true;
    const version = ++requestVersion.current;
    clearTimeout(refreshTimer.current);
    setSaving(true);
    setSaveError(false);
    try {
      const saved = await saveRecurringPaymentDecision(
        credential,
        pendingDecision.current.payment,
        decision,
        pendingDecision.current.commandId,
      );
      if (version !== requestVersion.current) return;
      pendingDecision.current = null;
      if (saved.result) setResult(saved.result);
      setAttempt((value) => value + 1);
    } catch (cause) {
      if (
        cause instanceof MobileRequestError &&
        cause.kind === 'api' &&
        (cause.status ?? 500) < 500
      )
        pendingDecision.current = null;
      if (version === requestVersion.current) {
        setSaveError(true);
        if (cause instanceof MobileRequestError && cause.code === 'mutation_conflict')
          setAttempt((value) => value + 1);
      }
    } finally {
      decisionInFlight.current = false;
      setSaving(false);
      setLoading(false);
    }
  }

  function openDetail(payment: RecurringPayment) {
    router.push({
      pathname: '/(tabs)/explore/recurring-payment-detail',
      params: {
        accountId: payment.accountId,
        currencyCode: payment.currencyCode,
        merchantKey: payment.merchantKey,
      },
    });
  }

  // Older Mac versions send no charge dates.
  const hasCalendar = !!result?.payments.some((payment) => payment.charges.length);

  function action(
    payment: RecurringPayment,
    decision: 'include' | 'exclude' | 'auto',
    label: string,
  ) {
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${label}, ${payment.name}`}
        disabled={saving || !credential}
        hitSlop={{ top: 13, bottom: 13, left: 10, right: 10 }}
        onPress={() => void decide(payment, decision)}
      >
        <Text
          style={[
            styles.action,
            { color: decision === 'include' ? colors.accent : colors.secondary },
          ]}
        >
          {label}
        </Text>
      </Pressable>
    );
  }

  function row(payment: RecurringPayment, section: 'payments' | 'suggestions' | 'excluded') {
    return (
      <View key={`${payment.accountId}-${payment.currencyCode}-${payment.merchantKey}`}>
        <View style={styles.row}>
          <Pressable
            accessibilityRole="button"
            accessibilityHint={t('recurringOpenDetails')}
            onPress={() => openDetail(payment)}
            style={styles.open}
          >
            <ListRow
              mark={<MerchantMark name={payment.name} size={36} />}
              title={payment.name}
              // Without a calendar, the row is the only place that says when a charge is due.
              detail={
                !hasCalendar && section !== 'excluded'
                  ? t('lastAndNextCharge', {
                      last: shortDate(payment.lastChargeDate),
                      next: shortDate(payment.nextExpectedDate),
                    })
                  : section === 'suggestions'
                    ? `${frequencyLabel(payment.frequency)} · ${t('recurringChargeCount', { count: payment.occurrences })}`
                    : `${frequencyLabel(payment.frequency)} · ${payment.accountName}`
              }
            />
          </Pressable>
          <View style={styles.trailing}>
            <Text
              maxFontSizeMultiplier={1.4}
              numberOfLines={1}
              style={[styles.amount, { color: colors.text }]}
            >
              {exactMoney(payment.usualAmount, payment.currencyCode)}
            </Text>
            {section === 'payments'
              ? action(payment, 'exclude', t('recurringExclude'))
              : section === 'excluded'
                ? action(payment, 'auto', t('recurringUndo'))
                : null}
          </View>
        </View>
        {section === 'suggestions' ? (
          <View style={styles.actions}>
            {action(payment, 'include', t('recurringInclude'))}
            {action(payment, 'exclude', t('recurringNotRecurring'))}
          </View>
        ) : null}
      </View>
    );
  }

  return (
    <ScrollView
      style={{ backgroundColor: colors.background }}
      contentContainerStyle={styles.content}
      contentInsetAdjustmentBehavior="automatic"
      testID="recurring-payments-screen"
    >
      {result?.classificationStatus === 'unavailable' ? (
        <Pressable accessibilityRole="button" onPress={() => setAttempt((value) => value + 1)}>
          <Text style={{ color: colors.warning }}>
            {t('recurringClassificationUnavailable')} · {t('tryAgain')}
          </Text>
        </Pressable>
      ) : null}
      {saveError && (
        <Text accessibilityRole="alert" style={[styles.feedbackText, { color: colors.text }]}>
          {t('recurringSaveError')}
        </Text>
      )}
      {loading ? (
        <ActivityIndicator style={styles.feedback} color={colors.accent} />
      ) : error ? (
        <View style={styles.feedback}>
          <Text style={[styles.feedbackText, { color: colors.secondary }]}>
            {t('recurringLoadError')}
          </Text>
          <Pressable accessibilityRole="button" onPress={() => setAttempt((value) => value + 1)}>
            <Text style={[styles.retry, { color: colors.accent }]}>{t('tryAgain')}</Text>
          </Pressable>
        </View>
      ) : result ? (
        <>
          {hasCalendar ? (
            <SubscriptionCalendar
              payments={result.payments}
              asOfDate={result.asOfDate}
              onOpen={openDetail}
            />
          ) : null}
          {result.totals.map((total) => (
            <View key={total.currencyCode} style={styles.summary}>
              <Text style={[styles.summaryLabel, { color: colors.secondary }]}>
                {t('recurringMonthlyEstimate', { currency: total.currencyCode })}
              </Text>
              <Text
                style={[
                  styles.summaryValue,
                  hasCalendar && styles.summaryValueSmall,
                  { color: colors.text },
                ]}
                allowFontScaling={false}
              >
                {exactMoney(total.monthlyCost, total.currencyCode)}
              </Text>
              <Text style={[styles.summaryAnnual, { color: colors.secondary }]}>
                {t('recurringAnnualEstimate', {
                  amount: exactMoney(total.annualCost, total.currencyCode),
                })}
              </Text>
            </View>
          ))}
          {result.payments.length ? (
            <>
              <Text style={[layout.sectionTitle, { color: colors.text }]}>
                {t('subscriptions')}
              </Text>
              {result.payments.map((payment) => row(payment, 'payments'))}
            </>
          ) : !result.suggestions.length ? (
            <View style={styles.feedback}>
              <Text style={[styles.emptyTitle, { color: colors.text }]}>
                {t('noSubscriptionsFound')}
              </Text>
              <Text style={[styles.feedbackText, { color: colors.secondary }]}>
                {t('recurringNeedsTwoCharges')}
              </Text>
            </View>
          ) : null}
          {!!result.suggestions.length && (
            <>
              <Text style={[layout.sectionTitle, { color: colors.text }]}>
                {t('recurringReviewHeading')}
              </Text>
              {result.suggestions.map((payment) => row(payment, 'suggestions'))}
            </>
          )}
          {!!result.excluded.length && (
            <>
              <Text style={[layout.sectionTitle, { color: colors.text }]}>
                {t('recurringExcluded')}
              </Text>
              {result.excluded.map((payment) => row(payment, 'excluded'))}
            </>
          )}
        </>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: 20, paddingBottom: 40 },
  summary: { marginTop: 16, marginBottom: 20 },
  summaryLabel: { fontSize: 13, fontWeight: '500' },
  summaryValue: {
    fontSize: 36,
    fontWeight: '700',
    letterSpacing: -1.1,
    marginTop: 3,
    fontVariant: ['tabular-nums'],
  },
  summaryValueSmall: { fontSize: 22, letterSpacing: -0.4 },
  summaryAnnual: { fontSize: 13, marginTop: 3 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  open: { flex: 1, minWidth: 0 },
  trailing: { alignItems: 'flex-end', gap: 2 },
  amount: { fontSize: 16, lineHeight: 21, fontWeight: '600', fontVariant: ['tabular-nums'] },
  actions: { flexDirection: 'row', gap: 24, marginStart: 48, marginBottom: 14 },
  action: { fontSize: 13, lineHeight: 18, fontWeight: '600' },
  feedback: { paddingTop: 55, alignItems: 'center', gap: 10 },
  feedbackText: { fontSize: 14, textAlign: 'center', lineHeight: 20 },
  emptyTitle: { fontSize: 17, fontWeight: '600', textAlign: 'center' },
  retry: { fontSize: 14, fontWeight: '600', padding: 12 },
});
