import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { RangeSwitch } from '@/charts/ChartPage';
import type { Range } from '@/charts/model';
import { ConnectionState } from '@/ConnectionState';
import { RollingFigure } from '@/design/RollingFigure';
import { currentLocale } from '@/locale-state';
import { t } from '@/localization';
import { Text } from '@/LocalizedText';
import { useMoneyData } from '@/MoneyData';
import { formatUnsignedMoney } from '@/money';
import { NetWorthChart } from '@/networth/NetWorthChart';
import { Tiles } from '@/networth/Tiles';
import { Page } from '@/settings/Page';
import { useAppColors } from '@/theme';

function monthLabel(date: string, month: 'short' | 'long') {
  return new Intl.DateTimeFormat(currentLocale(), { month, year: 'numeric' }).format(
    new Date(`${date}T12:00:00Z`),
  );
}

export default function NetWorthScreen() {
  const colors = useAppColors();
  const { home, status } = useMoneyData();
  const [range, setRange] = useState<Range>('12');
  const [selected, setSelected] = useState<number | null>(null);
  const history = useMemo(
    () => (home?.netWorthHistory ?? []).slice(-Number(range)),
    [home?.netWorthHistory, range],
  );
  const totals = useMemo(() => history.map((point) => point.total), [history]);
  if (status !== 'ready' || !home)
    return (
      <Page title={t('netWorth')}>
        <ConnectionState />
      </Page>
    );

  const inspected = selected === null ? undefined : history[selected];
  const title = inspected ? monthLabel(inspected.date, 'long') : t('netWorth');
  const total = inspected?.total ?? home.netWorth;
  // The Mac's figure; never worked out from the line, which a newly added account also raises.
  const change = home.netWorthChange;
  const step = (direction: 1 | -1) => {
    const from = selected ?? history.length - 1;
    setSelected(Math.max(0, Math.min(history.length - 1, from + direction)));
  };

  return (
    <Page
      light={{ first: change !== null && change > 0 ? colors.positive : null, height: 360 }}
      header={
        <Text
          accessibilityRole="header"
          maxFontSizeMultiplier={1.3}
          numberOfLines={1}
          style={[styles.title, { color: colors.ink }]}
          testID="net-worth-live-date"
        >
          {title}
        </Text>
      }
      testID="net-worth-detail"
    >
      <RollingFigure
        style={{ paddingHorizontal: 20 }}
        currencyCode={home.currencyCode}
        decimals={0}
        instant={!!inspected}
        testID="net-worth-live-amount"
        value={total}
      />
      {change ? (
        <Text
          style={[
            styles.change,
            { color: change > 0 ? colors.positive : colors.ink },
            !!inspected && styles.hidden,
          ]}
        >
          {t(change > 0 ? 'netWorthMoreThisMonth' : 'netWorthLessThisMonth', {
            amount: formatUnsignedMoney(change, home.currencyCode),
          })}
        </Text>
      ) : null}
      {history.length > 1 ? (
        <>
          <View
            accessible
            accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
            accessibilityLabel={`${title}, ${t('netWorthHistoryEnding', {
              amount: formatUnsignedMoney(total, home.currencyCode),
            })}`}
            accessibilityRole="adjustable"
            onAccessibilityAction={(event) =>
              step(event.nativeEvent.actionName === 'increment' ? 1 : -1)
            }
            style={styles.chart}
            testID="net-worth-scrubber"
          >
            <NetWorthChart onSelect={setSelected} selected={selected} totals={totals} />
          </View>
          <View style={styles.dates}>
            {[history[0]!, history.at(-1)!].map((point, index) => (
              <Text key={index} style={[styles.date, { color: colors.faint }]}>
                {monthLabel(point.date, 'short')}
              </Text>
            ))}
          </View>
          <RangeSwitch
            onChange={(next) => {
              setSelected(null);
              setRange(next);
            }}
            testID="net-worth-range"
            value={range}
          />
        </>
      ) : (
        <Text style={[styles.empty, { color: colors.muted }]}>{t('noHistoryAvailableYet')}</Text>
      )}
      <Tiles
        assets={home.assets ?? home.netWorth}
        currencyCode={home.currencyCode}
        debts={home.liabilities ?? 0}
      />
    </Page>
  );
}

const styles = StyleSheet.create({
  title: { fontSize: 17, fontWeight: '600' },
  change: {
    paddingHorizontal: 20,
    fontSize: 15,
    lineHeight: 21,
    fontWeight: '600',
    textAlign: 'center',
  },
  hidden: { opacity: 0 },
  chart: { marginTop: 24 },
  dates: {
    direction: 'ltr',
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    marginTop: 6,
  },
  date: { fontSize: 12, lineHeight: 16 },
  empty: { fontSize: 15, lineHeight: 21, textAlign: 'center', marginTop: 48, marginBottom: 20 },
});
