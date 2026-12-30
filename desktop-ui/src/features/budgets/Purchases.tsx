import type { TransactionsResponse } from '@shared/api/transactions';
import { isShekel } from '@shared/currency';
import { useSuspenseQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useState } from 'react';
import type { BudgetProgress } from '@/api/budgets';
import type { Category } from '@/api/categories';
import { http } from '@/api/http';
import type { Transaction } from '@/api/transactions';
import { MerchantMark } from '@/domain/MerchantMark';
import { useFormat } from '@/i18n/format';
import { useText } from '@/i18n/text';
import { Amount } from '@/ui/Amount';
import { Button } from '@/ui/Button';
import { Name } from '@/ui/Name';
import { texts } from './texts';

export function Purchases({
  item,
  categories: known,
}: {
  item: BudgetProgress;
  categories: Category[];
}) {
  const text = useText(texts);
  const format = useFormat();
  const [limit, setLimit] = useState(20);
  const categories = [...new Set(item.budget.categoryNames)];
  const { data } = useSuspenseQuery({
    queryKey: ['transactions', 'budget', item.period, categories],
    queryFn: async ({ signal }) => {
      const groups = await Promise.all(
        categories.map(async (category) => {
          const rows = new Map<number, Transaction>();
          for (let offset = 0; ; offset += 500) {
            const before = rows.size;
            const page = await http.get<TransactionsResponse>('/transactions', {
              query: {
                ...item.period,
                category,
                ignored: false,
                maxAmount: -0.01,
                limit: 500,
                offset,
              },
              signal,
            });
            for (const row of page.transactions) rows.set(row.id, row);
            if (!page.pagination.hasMore || rows.size === before) break;
          }
          return [...rows.values()].filter(
            (row) => row.category === category && isShekel(row.chargedCurrency),
          );
        }),
      );
      return groups
        .flat()
        .sort((a, b) => b.reportingDate.localeCompare(a.reportingDate) || b.id - a.id);
    },
  });
  return (
    <section aria-label={text.transactions}>
      {!data.length && <p className="text-muted">{text.noTransactions}</p>}
      {data.slice(0, limit).map((row) => (
        <Link
          key={row.id}
          to="/transactions"
          search={{ month: row.reportingDate.slice(0, 7), transactionId: row.id }}
          className="-mx-2 flex items-center gap-3 rounded-control px-2 py-2 row-hover focus-ring"
        >
          <MerchantMark
            description={row.description}
            category={row.category}
            categoryColor={known.find(({ name }) => name === row.category)?.color}
            size={32}
          />
          <div className="min-w-0 grow">
            <Name className="font-medium">{row.description}</Name>
            <time dateTime={row.reportingDate} className="text-small text-muted">
              {format.date(row.reportingDate)}
            </time>
          </div>
          <Amount value={row.chargedAmount} currency={row.chargedCurrency} />
        </Link>
      ))}
      {data.length > limit && <Button onClick={() => setLimit(limit + 20)}>{text.showMore}</Button>}
    </section>
  );
}
