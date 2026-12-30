import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { monthName } from '@/design/MonthPill';
import { RollingFigure } from '@/design/RollingFigure';
import type { FigureSize } from '@/design/Figure';
import { t } from '@/localization';
import { Text } from '@/LocalizedText';
import { useAppColors } from '@/theme';
import type { MonthData } from './useMonthSpending';

/** A page's one figure between the line that names it and the line that compares it. */
export function Headline({
  label,
  good,
  note,
  align = 'start',
  testID,
  children,
}: {
  label?: string;
  note?: string | null;
  /** The note says something went well. */
  good?: boolean;
  align?: 'start' | 'center';
  testID?: string;
  /** The figure. */
  children: ReactNode;
}) {
  const colors = useAppColors();
  const line = [
    styles.line,
    {
      alignSelf: align === 'start' ? 'flex-start' : 'center',
      textAlign: align === 'center' ? 'center' : 'auto',
    },
  ] as const;
  return (
    <View style={styles.summary} testID={testID}>
      {label ? (
        <Text maxFontSizeMultiplier={1.3} style={[line, { color: colors.muted }]}>
          {label}
        </Text>
      ) : null}
      {children}
      {note ? (
        <Text
          maxFontSizeMultiplier={1.3}
          style={[line, { color: good ? colors.positive : colors.muted }]}
        >
          {note}
        </Text>
      ) : null}
    </View>
  );
}

export function Summary({
  data,
  size,
  testID,
}: {
  data: MonthData;
  size: FigureSize;
  testID?: string;
}) {
  return (
    <Headline
      good={data.less}
      label={t('spentInMonth', { month: monthName(data.overview.monthKey) })}
      note={data.comparisonText}
      testID={testID}
    >
      <RollingFigure
        align="start"
        currencyCode={data.overview.currencyCode}
        sign="never"
        size={size}
        value={data.spent}
      />
    </Headline>
  );
}

const styles = StyleSheet.create({
  summary: { paddingHorizontal: 20, paddingTop: 8, gap: 2 },
  line: { fontSize: 15, lineHeight: 21 },
});
