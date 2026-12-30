import { StyleSheet, View } from 'react-native';
import Animated, { useReducedMotion, ZoomIn } from 'react-native-reanimated';
import { useCategoryColor } from '@/activity/category-colors';
import { Sticker } from '@/design/Mark';
import { PillButton } from '@/design/PillButton';
import { spring } from '@/design/tokens';
import type { Transaction } from '@/fixtures';
import { t } from '@/localization';
import { Text } from '@/LocalizedText';
import { useAppColors } from '@/theme';

export function ReviewDone({ reviewed, onDone }: { reviewed: Transaction[]; onDone: () => void }) {
  const colors = useAppColors();
  const colorFor = useCategoryColor();
  const reduced = useReducedMotion();
  const marks = reviewed.slice(-5);
  return (
    <View style={styles.done} testID="review-complete">
      <View style={styles.center}>
        {marks.length ? (
          <View style={styles.fan} accessibilityElementsHidden>
            {marks.map((row, index) => {
              const offset = index - (marks.length - 1) / 2;
              return (
                <Animated.View
                  key={row.id}
                  entering={
                    reduced
                      ? undefined
                      : ZoomIn.springify()
                          .stiffness(spring.pop.stiffness)
                          .damping(spring.pop.damping)
                          .delay(index * 50)
                  }
                  style={[styles.mark, { marginTop: Math.abs(offset) * 10 }]}
                >
                  <Sticker
                    name={row.merchant}
                    category={row.category}
                    categoryColor={colorFor(row.category)}
                    size={60}
                    tilt={offset * 8}
                  />
                </Animated.View>
              );
            })}
          </View>
        ) : null}
        <Text accessibilityRole="header" style={[styles.title, { color: colors.ink }]}>
          {t('allCaughtUp')}
        </Text>
      </View>
      <PillButton label={t('done')} onPress={onDone} />
    </View>
  );
}

const styles = StyleSheet.create({
  done: { flex: 1, paddingHorizontal: 16 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 28 },
  fan: { flexDirection: 'row', alignItems: 'flex-start' },
  mark: { marginHorizontal: -6 },
  title: { fontSize: 28, lineHeight: 34, fontWeight: '700', textAlign: 'center' },
});
