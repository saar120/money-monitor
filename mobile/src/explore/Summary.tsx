import { StyleSheet, View } from 'react-native';
import { monthName } from '@/design/MonthPill';
import { RollingFigure } from '@/design/RollingFigure';
import type { FigureSize } from '@/design/Figure';
import { t } from '@/localization';
import { Text } from '@/LocalizedText';
import { useAppColors } from '@/theme';
import type { MonthData } from './useMonthSpending';

export function Summary({
  data,
  size,
  testID,
}: {
  data: MonthData;
  size: FigureSize;
  testID?: string;
}) {
  const colors = useAppColors();
  return (
    <View style={styles.summary} testID={testID}>
      <Text maxFontSizeMultiplier={1.3} style={[styles.line, { color: colors.muted }]}>
        {t('spentInMonth', { month: monthName(data.overview.monthKey) })}
      </Text>
      <RollingFigure
        align="start"
        currencyCode={data.overview.currencyCode}
        sign="never"
        size={size}
        value={data.spent}
      />
      {data.comparisonText ? (
        <Text
          maxFontSizeMultiplier={1.3}
          style={[styles.line, { color: data.less ? colors.positive : colors.muted }]}
        >
          {data.comparisonText}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  summary: { paddingHorizontal: 20, paddingTop: 8, gap: 2 },
  line: { fontSize: 15, lineHeight: 21, alignSelf: 'flex-start' },
});
