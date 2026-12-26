import { Stack, useLocalSearchParams } from 'expo-router';
import { monthlyActivity } from '@/activity-filters.ts';
import { ActivityList } from '@/activity/ActivityList';

export default function MonthlyActivity() {
  const { through, flow, categories, title } = useLocalSearchParams<{
    through: string;
    flow?: string;
    categories?: string;
    title?: string;
  }>();
  return (
    <>
      {title ? <Stack.Screen options={{ title }} /> : null}
      <ActivityList
        key={through + flow + categories}
        initial={monthlyActivity(through, flow, categories)}
      />
    </>
  );
}
