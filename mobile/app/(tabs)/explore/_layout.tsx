import { Stack } from 'expo-router';
import { useAppColors } from '@/theme';
import { t } from '@/localization';

export default function ExploreLayout() {
  const colors = useAppColors();
  return (
    <Stack
      screenOptions={{
        headerBackButtonDisplayMode: 'minimal',
        headerShadowVisible: false,
        headerStyle: { backgroundColor: colors.background },
        headerLargeStyle: { backgroundColor: colors.background },
        headerLargeTitleStyle: { color: colors.text },
        title: '',
        headerTintColor: colors.accent,
        contentStyle: { backgroundColor: colors.background },
      }}
    >
      <Stack.Screen
        name="index"
        options={{
          headerShown: false,
        }}
      />
      <Stack.Screen name="categories" options={{ headerShown: false }} />
      <Stack.Screen name="monthly-comparison" options={{ headerShown: false }} />
      <Stack.Screen name="budgets" options={{ headerShown: false }} />
      <Stack.Screen name="cash-flow" options={{ headerShown: false }} />
      <Stack.Screen name="recurring-payments" options={{ headerShown: false }} />
      <Stack.Screen name="category/[name]" options={{ headerShown: false }} />
      <Stack.Screen name="merchant/[name]" options={{ headerShown: false }} />
      <Stack.Screen name="net-worth" options={{ title: t('netWorth') }} />
    </Stack>
  );
}
