import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { BudgetsHeader, BudgetsPage } from '@/budgets/BudgetsPage';
import { ConnectionState } from '@/ConnectionState';
import { Text } from '@/LocalizedText';
import { t } from '@/localization';
import { useExploreHistory, useMoneyData } from '@/MoneyData';
import { useAppColors } from '@/theme';

export default function BudgetsScreen() {
  const colors = useAppColors();
  const params = useLocalSearchParams<{ month?: string }>();
  const { home, status } = useMoneyData();
  const { months, loading, error, retry } = useExploreHistory(params.month);
  const [picked, setPicked] = useState(params.month);
  const ready = status === 'ready' && home;
  if (!ready || error)
    return (
      <>
        <ConnectionState {...(ready ? { error, onRetry: retry } : {})} />
        <BudgetsHeader />
      </>
    );
  const selected = months.find((item) => item.month === picked) ?? months.at(-1);
  return (
    <>
      {selected ? (
        <BudgetsPage key={selected.month} month={selected} today={home.currentDate} />
      ) : (
        <View style={[styles.loading, { backgroundColor: colors.canvas }]} testID="budgets-screen">
          {loading ? <ActivityIndicator color={colors.ink} /> : null}
          <Text style={{ color: colors.muted }}>
            {loading ? t('loadingBudgets') : t('budgetHistoryIsUnavailable')}
          </Text>
        </View>
      )}
      <BudgetsHeader
        month={selected?.month}
        months={months.map((item) => item.month)}
        onSelect={setPicked}
      />
    </>
  );
}

const styles = StyleSheet.create({
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12 },
});
