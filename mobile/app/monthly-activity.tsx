import { useLocalSearchParams } from 'expo-router';
import { monthlyActivity } from '@/activity-filters';
import { ActivityList } from './(tabs)/activity';

export default function MonthlyActivity() {
  const { through, flow } = useLocalSearchParams<{ through: string; flow?: string }>();
  return <ActivityList key={through + flow} initial={monthlyActivity(through, flow)} />;
}
