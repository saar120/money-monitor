import { useLocalSearchParams } from 'expo-router';
import { monthlyActivity } from '@/activity-filters.ts';
import { ActivityList } from '@/activity/ActivityList';

export default function MonthlyActivity() {
  const { through, flow } = useLocalSearchParams<{ through: string; flow?: string }>();
  return <ActivityList key={through + flow} initial={monthlyActivity(through, flow)} />;
}
