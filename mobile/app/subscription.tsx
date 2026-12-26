import { useLocalSearchParams } from 'expo-router';
import { SubscriptionDetail } from '@/subscriptions/SubscriptionDetail';

export default function SubscriptionScreen() {
  const params = useLocalSearchParams<{
    accountId: string;
    currencyCode: string;
    merchantKey: string;
  }>();
  return (
    <SubscriptionDetail
      key={`${params.accountId}:${params.currencyCode}:${params.merchantKey}`}
      {...params}
    />
  );
}
