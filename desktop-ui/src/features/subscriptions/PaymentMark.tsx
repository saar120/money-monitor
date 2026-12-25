import type { RecurringPayment } from '@shared/api/recurring';
import { useQuery } from '@tanstack/react-query';
import { categoryQueries } from '@/api/categories';
import { MerchantMark, type MerchantMarkProps } from '@/domain/MerchantMark';

interface PaymentMarkProps extends Omit<
  MerchantMarkProps,
  'description' | 'category' | 'categoryColor'
> {
  payment: RecurringPayment;
}

export function PaymentMark({ payment, ...props }: PaymentMarkProps) {
  const { data: categories } = useQuery(categoryQueries.all());
  return (
    <MerchantMark
      description={payment.name}
      category={payment.category}
      categoryColor={categories?.find(({ name }) => name === payment.category)?.color}
      {...props}
    />
  );
}
