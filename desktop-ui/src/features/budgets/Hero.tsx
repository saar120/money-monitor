import { useFormat } from '@/i18n/format';
import { useText } from '@/i18n/text';
import { Amount } from '@/ui/Amount';
import { Popover } from '@/ui/Popover';
import { BudgetBar } from '@/ui/charts/BudgetBar';
import { RollingAmount } from '@/ui/RollingAmount';
import type { summary } from './model';
import { texts } from './texts';

export function Hero({ data, instant }: { data: ReturnType<typeof summary>; instant: boolean }) {
  const text = useText(texts);
  const format = useFormat();
  return (
    <div className="flex flex-wrap items-end justify-between gap-x-9 gap-y-3 text-muted">
      <div data-total="left" className="grid gap-0.5">
        <span className="font-medium">{text.left}</span>
        <RollingAmount size="hero" value={data.left} instant={instant} />
        <div className="mt-2.5 min-h-[18px]">
          {data.perDay !== null ? (
            <>
              <strong className="font-semibold text-ink">
                <Amount value={data.perDay} decimals={0} /> {text.daily}
              </strong>{' '}
              {text.until} {format.longDate(data.lastDate)}
            </>
          ) : data.yearly ? (
            <>
              <Amount value={data.left / 12} /> {text.perMonth}
            </>
          ) : null}
        </div>
      </div>
      <div className="flex flex-wrap gap-x-9 gap-y-2 pb-1">
        {(
          [
            ['spent', text.spent, data.spent],
            ['limit', text.limit, data.planned],
          ] as const
        ).map(([key, label, value]) => (
          <div data-total={key} className="grid" key={key}>
            <Popover
              align="end"
              title={text.title}
              trigger={
                <button className="w-fit rounded-small text-start font-medium hover:text-ink focus-ring">
                  {label}
                </button>
              }
            >
              <div className="grid min-w-48 gap-2">
                <div className="flex justify-between gap-3">
                  <span>
                    {text.title} · {data.items.length}
                  </span>
                  <bdi>{data.percent}%</bdi>
                </div>
                <BudgetBar
                  spent={data.spent}
                  limit={data.planned}
                  label={text.spent}
                  color="var(--ink)"
                  alertAt={Infinity}
                />
                <span className={data.attention ? 'text-warning' : 'text-muted'}>
                  {data.attention ? `${text.attention} · ${data.attention}` : text.fine}
                </span>
              </div>
            </Popover>
            <RollingAmount size="sm" value={value} instant={instant} />
            {data.yearly && (
              <span className="text-small">
                <Amount size="small" tone="muted" value={value / 12} /> {text.perMonth}
              </span>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
