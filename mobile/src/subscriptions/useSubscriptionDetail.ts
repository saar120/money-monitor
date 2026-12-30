import { useLayoutEffect, useState } from 'react';
import { useMoneyData } from '@/MoneyData';
import { fixtureRecurringPaymentDetail } from '@/subscriptions/fixtures.ts';
import { getFixtureScenario } from '@/fixture-selection';
import { fetchRecurringPaymentDetail, type RecurringPaymentDetail } from '@/mobile-api';
export function useSubscriptionDetail(
  accountId: string,
  currencyCode: string,
  merchantKey: string,
) {
  const { credential, source, status } = useMoneyData();
  const [detail, setDetail] = useState<RecurringPaymentDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  const [retry, setRetry] = useState(0);

  useLayoutEffect(() => {
    setDetail(null);
    if (status !== 'ready') return;
    if (source === 'fixture') {
      const demo = fixtureRecurringPaymentDetail(getFixtureScenario(), merchantKey);
      setDetail(demo);
      setError(!demo);
      setLoading(false);
      return;
    }
    if (!credential || !accountId || !currencyCode || !merchantKey) {
      setError(true);
      setLoading(false);
      return;
    }
    let current = true;
    setLoading(true);
    setError(false);
    void fetchRecurringPaymentDetail(credential, {
      accountId,
      currencyCode,
      merchantKey,
    })
      .then((value) => {
        if (current) setDetail(value);
      })
      .catch(() => {
        if (current) setError(true);
      })
      .finally(() => {
        if (current) setLoading(false);
      });
    return () => {
      current = false;
    };
  }, [accountId, credential, currencyCode, merchantKey, retry, source, status]);

  return { status, detail, loading, error, setRetry };
}
