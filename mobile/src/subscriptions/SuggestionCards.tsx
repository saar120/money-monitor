import { Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import Animated, { FadeOut, LinearTransition, useReducedMotion } from 'react-native-reanimated';
import { useCategoryColor } from '@/activity/category-colors';
import { Mark } from '@/design/Mark';
import { Figure } from '@/design/Figure';
import { Text } from '@/LocalizedText';
import { t } from '@/localization';
import { LARGE_TEXT } from '@/ListRow';
import { useAppColors } from '@/theme';
import { paymentKey } from './model.ts';
import { openPayment } from './PaymentRow';
import { useSubscriptions } from './SubscriptionsProvider';
export function SuggestionCards() {
  const { result, canDecide, savingKey, decide } = useSubscriptions();
  const c = useAppColors(),
    color = useCategoryColor(),
    reduced = useReducedMotion();
  const large = useWindowDimensions().fontScale >= LARGE_TEXT;
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.strip}>
      {result?.suggestions.map((p) => (
        <Animated.View
          key={paymentKey(p)}
          exiting={reduced ? undefined : FadeOut.duration(180)}
          layout={reduced ? undefined : LinearTransition.duration(180)}
          style={[s.card, { backgroundColor: c.fill }]}
        >
          <Pressable accessibilityRole="button" onPress={() => openPayment(p)} style={s.row}>
            <Mark
              size={42}
              name={p.name}
              category={p.category}
              categoryColor={color(p.category ?? '')}
            />
            <View style={{ flex: 1 }}>
              <Text style={[s.name, { color: c.ink }]} numberOfLines={large ? 2 : 1}>
                {p.name}
              </Text>
              <Figure
                size="row"
                sign="never"
                align="start"
                value={p.usualAmount}
                currencyCode={p.currencyCode}
              />
              <Text style={{ color: c.muted, fontSize: 15 }}>
                {t('recurringChargeCount', { count: p.occurrences })}
              </Text>
            </View>
          </Pressable>
          <View style={large ? s.column : s.row}>
            {(['include', 'exclude'] as const).map((decision) => {
              const include = decision === 'include',
                label = t(include ? 'subscription' : 'recurringNotRecurring');
              return (
                <Pressable
                  key={decision}
                  disabled={!canDecide || !!savingKey}
                  accessibilityRole="button"
                  accessibilityLabel={label + ', ' + p.name}
                  onPress={() => decide(p, decision)}
                  style={[
                    s.button,
                    !large && { flex: 1 },
                    { backgroundColor: include ? c.ink : c.raised },
                  ]}
                >
                  <Text
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    style={{ color: include ? c.canvas : c.ink, fontWeight: '600' }}
                  >
                    {label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </Animated.View>
      ))}
    </ScrollView>
  );
}
const s = StyleSheet.create({
  strip: { paddingHorizontal: 20, gap: 12 },
  card: { width: 260, borderRadius: 24, padding: 16, gap: 14, justifyContent: 'space-between' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  column: { gap: 8 },
  button: {
    minHeight: 40,
    borderRadius: 24,
    paddingHorizontal: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  name: { fontSize: 17, fontWeight: '600' },
});
