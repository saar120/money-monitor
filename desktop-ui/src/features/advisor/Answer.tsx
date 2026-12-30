import { useState } from 'react';
import { useCategoryOptions } from '@/domain/categories';
import { chartLabel } from './chart-label';
import { Markdown } from './Markdown';
import type { AdvisorChart } from '@/api/advisor';
import { useFormat } from '@/i18n/format';
import { ColumnChart } from '@/ui/charts/ColumnChart';
import { AreaChart } from '@/ui/charts/AreaChart';
export function Answer({ text, chart }: { text: string; chart?: AdvisorChart }) {
  return (
    <div
      data-message="advisor"
      className="space-y-3 select-text text-[15px] leading-6 wrap-anywhere tabular-nums [&_strong]:font-[550]"
      dir="auto"
    >
      <Markdown text={text} />
      {chart && <Figure chart={chart} />}
    </div>
  );
}
function Figure({ chart }: { chart: AdvisorChart }) {
  const format = useFormat();
  const [selected, setSelected] = useState(chart.kind === 'bar' ? 0 : chart.points.length - 1);
  const categories = new Map(useCategoryOptions().map(({ value, label }) => [value, label]));
  const data = chart.points.map((point) => ({
    ...point,
    label: chartLabel(point.label, categories, (value) => format.month(value)),
  }));
  // The server ends its own titles with the month as 2026-09.
  const title = chart.title.replace(/\b\d{4}-(0[1-9]|1[0-2])$/, (value) => format.month(value));
  const point = data[selected];
  const amount = (value: number) => format.amount(value, chart.currencyCode);
  const props = {
    data,
    showAxisLabels: false,
    label: title,
    formatValue: amount,
    onScrub: (index: number | null) => {
      if (index !== null) setSelected(index);
    },
  };
  return (
    <figure dir="ltr">
      <figcaption dir="auto" className="font-semibold">
        {title}
      </figcaption>
      {point && (
        <output>
          <bdi>{point.label}</bdi> · {amount(point.value)}
        </output>
      )}
      <div className="overflow-x-auto">
        <div style={{ minWidth: data.length * 72 }}>
          {chart.kind === 'bar' ? (
            <ColumnChart {...props} selectedIndex={selected} onSelect={setSelected} />
          ) : (
            <div style={{ paddingInline: data.length > 1 ? `${50 / data.length}%` : 0 }}>
              <AreaChart {...props} />
            </div>
          )}
          <div
            className="grid auto-cols-fr grid-flow-col"
            style={{ marginInline: chart.kind === 'bar' ? 4 : 10 }}
          >
            {data.map(({ label, value }, index) => (
              <button
                key={index}
                className="min-w-0 self-start rounded-sm text-micro wrap-break-word hyphens-auto hover:bg-fill aria-pressed:bg-fill"
                aria-label={`${label}, ${amount(value)}`}
                aria-pressed={selected === index}
                onFocus={() => setSelected(index)}
                onClick={() => setSelected(index)}
              >
                <bdi>{label}</bdi>
              </button>
            ))}
          </div>
        </div>
      </div>
    </figure>
  );
}
