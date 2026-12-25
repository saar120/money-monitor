import type { LedgerTotal } from '@shared/api/transactions';
import { useFormat } from '@/i18n/format';
import { useText } from '@/i18n/text';
import { activityTexts } from './texts';

/** One line for each currency: they are never added together. */
export function Totals({ totals }: { totals: LedgerTotal[] }) {
  const text = useText(activityTexts);
  const format = useFormat();
  return (
    <section aria-label={text.totals} className="px-6 py-4">
      {totals.map(({ currency, income, expense }) => (
        <dl key={currency} data-currency={currency} className="flex gap-10">
          <Total label={text.includedIncome} value={format.amount(income, currency)} />
          <Total label={text.includedSpending} value={format.amount(expense, currency)} />
          <Total label={text.netCashFlow} value={format.signedAmount(income - expense, currency)} />
        </dl>
      ))}
    </section>
  );
}

function Total({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col-reverse">
      <dt className="text-muted">{label}</dt>
      <dd dir="ltr" className="text-figure-sm font-semibold tabular-nums select-text rtl:text-end">
        {value}
      </dd>
    </div>
  );
}
