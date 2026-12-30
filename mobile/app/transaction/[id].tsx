import { useLocalSearchParams } from 'expo-router';
import { TransactionDetail } from '@/activity/TransactionDetail';

export default function TransactionDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <TransactionDetail key={id} id={id} />;
}
