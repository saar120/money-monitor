import { ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { inlineParts, isHebrewText } from '@/advisor-content';
import { useAppColors } from '@/theme';
import { rowDirection, textAlignment } from './direction';

const GAP = 12;

/** A reply's table: names at the start, figures at the end. Wide ones scroll to the screen's edges. */
export function ReplyTable({ headers, rows }: { headers: string[]; rows: string[][] }) {
  const colors = useAppColors();
  const rtl = isHebrewText(headers[0] ?? '');
  const { width } = useWindowDimensions();
  const available = width - 40 - GAP * (headers.length - 1);
  const firstWidth = headers.length === 2 ? available * 0.55 : 148;
  const otherWidth = Math.max(100, (available - firstWidth) / (headers.length - 1));
  const column = (index: number) => ({
    width: index ? otherWidth : firstWidth,
    textAlign: textAlignment(index ? !rtl : rtl),
  });
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      style={styles.table}
      contentContainerStyle={styles.content}
      testID="advisor-table"
    >
      <View>
        <View
          style={[
            styles.row,
            styles.head,
            { flexDirection: rowDirection(rtl), borderColor: colors.line },
          ]}
        >
          {headers.map((header, index) => (
            <Text key={index} style={[styles.headText, column(index), { color: colors.muted }]}>
              {header}
            </Text>
          ))}
        </View>
        {rows.map((row, rowIndex) => (
          <View key={rowIndex} style={[styles.row, { flexDirection: rowDirection(rtl) }]}>
            {row.map((cell, index) => (
              <Text
                key={index}
                selectable
                style={[
                  styles.cell,
                  column(index),
                  { color: cell === '✓' ? colors.positive : colors.ink },
                  index > 0 && inlineParts(cell)[0]?.kind === 'amount' && styles.amount,
                  { writingDirection: /^[₪$€£\d]/.test(cell) ? 'ltr' : 'auto' },
                ]}
              >
                {cell}
              </Text>
            ))}
          </View>
        ))}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  table: { flexGrow: 0, marginHorizontal: -20 },
  content: { paddingHorizontal: 20 },
  row: { alignItems: 'center', gap: GAP, minHeight: 44 },
  head: { borderBottomWidth: StyleSheet.hairlineWidth },
  headText: { fontSize: 13, lineHeight: 18, writingDirection: 'auto' },
  cell: { fontSize: 15, lineHeight: 20, paddingVertical: 8, fontVariant: ['tabular-nums'] },
  amount: { fontWeight: '600' },
});
