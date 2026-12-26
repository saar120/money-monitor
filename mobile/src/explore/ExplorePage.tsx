import { router } from 'expo-router';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ConnectionState } from '@/ConnectionState';
import { BottomFade } from '@/design/BottomFade';
import { LightScroll } from '@/design/LightScroll';
import { MonthPill } from '@/design/MonthPill';
import type { MosaicItem } from '@/design/Mosaic';
import { PageLight } from '@/design/PageLight';
import { t } from '@/localization';
import { Text } from '@/LocalizedText';
import { useMoneyData } from '@/MoneyData';
import { useFirstScreenReadyLayout } from '@/security/AuthGate';
import { useAppColors } from '@/theme';
import { Doors } from './Doors';
import { ExploreMosaic } from './ExploreMosaic';
import { Ranking, rowHref } from './Ranking';
import { Summary } from './Summary';
import { categoryName, useMonthSpending } from './useMonthSpending';

export function ExplorePage() {
  const colors = useAppColors();
  const onFirstScreenLayout = useFirstScreenReadyLayout();
  const insets = useSafeAreaInsets();
  const { status } = useMoneyData();
  const { selected, today, data } = useMonthSpending();
  if (status !== 'ready') return <ConnectionState />;

  // The mosaic shows what the month's spending is made of; money that came back is only a row.
  const items: MosaicItem[] = (data?.rows ?? [])
    .filter((row) => row.kind !== 'received')
    .map((row) => ({
      id: row.name,
      label: row.kind === 'refunded' ? t('refunded') : categoryName(row.name),
      value: row.value,
      color: row.color,
      categoryKey: row.kind === 'refunded' ? 'transfer' : row.name,
    }));
  const lit = data?.rows.filter((row) => row.kind === 'category') ?? [];

  return (
    <View onLayout={onFirstScreenLayout} style={[styles.page, { backgroundColor: colors.canvas }]}>
      <PageLight first={lit[0]?.color} second={lit[1]?.color} />
      <LightScroll
        contentContainerStyle={{ paddingBottom: insets.bottom + 36 }}
        showsVerticalScrollIndicator={false}
        testID="explore-screen"
      >
        {data ? (
          <>
            <Summary data={data} size="hero" testID="explore-summary" />
            <View style={styles.mosaic}>
              <ExploreMosaic
                currencyCode={data.overview.currencyCode}
                items={items}
                onPressItem={(item) =>
                  router.push(
                    rowHref(
                      {
                        name: item.id,
                        kind: item.id === 'refunded' ? 'refunded' : 'category',
                      },
                      data.overview.monthKey,
                      today,
                    ),
                  )
                }
                total={data.spent}
              />
            </View>
            <Ranking data={data} today={today} />
            <Doors data={data} today={today} />
          </>
        ) : selected.error ? (
          <Text style={[styles.error, { color: colors.warning }]}>{selected.error}</Text>
        ) : (
          <ActivityIndicator color={colors.ink} style={styles.loading} />
        )}
      </LightScroll>
      <BottomFade />
      <View pointerEvents="box-none" style={[styles.header, { top: insets.top }]}>
        <Text
          accessibilityRole="header"
          maxFontSizeMultiplier={1.4}
          numberOfLines={1}
          style={[styles.title, { color: colors.ink }]}
        >
          {t('explore')}
        </Text>
        {selected.month ? (
          <MonthPill
            month={selected.month}
            months={selected.months}
            onSelect={selected.selectMonth}
            testID="explore-month-picker"
            today={today}
          />
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1 },
  header: {
    position: 'absolute',
    start: 20,
    end: 20,
    height: 52,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  title: { flexShrink: 1, fontSize: 34, lineHeight: 41, fontWeight: '700' },
  mosaic: { marginTop: 18 },
  error: { paddingHorizontal: 20, paddingTop: 24, fontSize: 15, lineHeight: 21 },
  loading: { marginTop: 48 },
});
