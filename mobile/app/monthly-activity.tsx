import { Stack, useLocalSearchParams } from 'expo-router';
import { monthlyActivity } from '@/activity-filters.ts';
import { ActivityList } from '@/activity/ActivityList';

export default function MonthlyActivity() {
  const { through, flow, categories, title, from, owner } = useLocalSearchParams<{
    through: string;
    from?: string;
    owner?: string;
    flow?: string;
    categories?: string;
    title?: string;
  }>();
  return (
    <>
      {title ? <Stack.Screen options={{ title }} /> : null}
      <ActivityList
        key={JSON.stringify([from, through, flow, categories, owner])}
        initial={{
          ...monthlyActivity(through, flow, categories),
          ...(owner ? { owner } : {}),
          ...(from && /^\d{4}-\d{2}-\d{2}$/.test(from) ? { startDate: from } : {}),
        }}
      />
    </>
  );
}
