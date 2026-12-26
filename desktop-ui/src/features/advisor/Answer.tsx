import { useState } from 'react';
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
  const point = chart.points[selected];
  const amount = (value: number) => format.amount(value, chart.currencyCode);
  const props = {
    data: chart.points,
    label: chart.title,
    formatValue: amount,
    onScrub: (index: number | null) => {
      if (index !== null) setSelected(index);
    },
  };
  return (
    <figure dir="ltr">
      <figcaption dir="auto" className="font-semibold">
        {chart.title}
      </figcaption>
      {point && (
        <output>
          <bdi>{point.label}</bdi> · {amount(point.value)}
        </output>
      )}
      {chart.kind === 'bar' ? (
        <ColumnChart {...props} selectedIndex={selected} onSelect={setSelected} />
      ) : (
        <AreaChart {...props} />
      )}
      <div className="flex flex-wrap gap-1">
        {chart.points.map(({ label, value }, index) => (
          <button
            key={index}
            className="sr-only focus:not-sr-only focus:bg-fill"
            aria-label={`${label}, ${amount(value)}`}
            aria-pressed={selected === index}
            onFocus={() => setSelected(index)}
            onClick={() => setSelected(index)}
          >
            {label} · {amount(value)}
          </button>
        ))}
      </div>
    </figure>
  );
}
