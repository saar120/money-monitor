import { useLayoutEffect, useRef, useState } from 'react';
import type { BudgetProgress } from '@/api/budgets';
import { formatAmountParts, useFormat } from '@/i18n/format';
import { useText } from '@/i18n/text';
import { cn } from '@/lib/cn';
import { Name } from '@/ui/Name';
import { round2 } from '@/lib/round';
import { useTankLayout } from './useTankLayout';
import { Handle, type Pair } from './Handle';
import type { Move } from './useMove';
import { rowSize, transfer } from './model';
import { Tank, type Look } from './Tank';
import { texts } from './texts';

export type Item = BudgetProgress & { look: Look };
interface Props {
  action: Move;
  items: Item[];
  pace: number | null;
  today: string;
  instant: boolean;
  selected?: number;
  open: (id: number, instant: boolean) => void;
}

export function Tanks(props: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(1000);
  useLayoutEffect(() => {
    const node = ref.current;
    if (!node) return;
    const measure = () => setWidth(node.clientWidth);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  const count = rowSize(props.items.length, width);
  const rows = Math.ceil(props.items.length / count);
  const compact = props.items.some((p) => Math.abs(p.remaining) >= 10000);
  return (
    <div
      ref={ref}
      className="grid grid-cols-1 gap-y-28 pt-16"
      style={{
        gridAutoRows: rows === 1 ? 'max(260px, 100dvh - 376px)' : 'max(260px, (100dvh - 500px)/2)',
      }}
    >
      {Array.from({ length: rows }, (_, i) => (
        <TankRow
          key={props.items[i * count]?.budget.id}
          {...props}
          compact={compact}
          items={props.items.slice(i * count, (i + 1) * count)}
        />
      ))}
    </div>
  );
}

function TankRow({
  action,
  items,
  pace,
  today,
  instant,
  open,
  selected,
  compact,
}: Props & { compact: boolean }) {
  const format = useFormat();
  const [draft, setDraft] = useState<{
    pair?: Pair;
    index: number;
    delta: number;
    first: Item;
    second: Item;
  } | null>(null);
  const dragging =
    draft &&
    items[draft.index]?.budget.id === draft.first.budget.id &&
    items[draft.index + 1]?.budget.id === draft.second.budget.id;
  const { row, remember } = useTankLayout(
    selected,
    instant || !!(draft && !draft.pair),
    !!dragging,
  );
  function cancel() {
    if (!action.busy) setDraft(null);
  }
  return (
    <div ref={row} className="relative flex gap-1.5">
      {items.map((item, i) => {
        const { budget } = item;
        const next = items[i + 1];
        const delta = dragging && draft.index === i ? draft.delta : 0;
        const change = dragging && draft.index + 1 === i ? -draft.delta : delta;
        const original =
          dragging && change ? (i === draft.index ? draft.first : draft.second) : item;
        const limit = round2(original.budget.amount + change);
        let width: number | undefined;
        if (dragging && draft.pair && (i === draft.index || i === draft.index + 1)) {
          const pair = draft.pair;
          const shift = Math.max(
            72 - pair.first,
            Math.min(pair.second - 72, draft.delta / pair.scale),
          );
          width = i === draft.index ? pair.first + shift : pair.second - shift;
        }
        return (
          <div
            key={budget.id}
            className="relative min-w-[72px] basis-0"
            style={width === undefined ? { flexGrow: limit } : { flexBasis: width, flexShrink: 0 }}
          >
            <TankButton
              item={item}
              index={i}
              limit={limit}
              compact={compact}
              instant={instant || !!dragging}
              selected={selected}
              open={open}
            />
            {next && (
              <Handle
                first={item}
                second={next}
                delta={delta}
                busy={action.busy}
                cancel={cancel}
                preview={(value, pair) =>
                  setDraft((old) =>
                    !pair && old && old.index === i
                      ? { ...old, delta: value }
                      : { pair, index: i, delta: value, first: item, second: next },
                  )
                }
                save={(value) => {
                  if (!value || !draft || !dragging) {
                    cancel();
                    return;
                  }
                  const { first, second } = draft;
                  const input =
                    value > 0
                      ? transfer(second.budget, first.budget, value)
                      : transfer(first.budget, second.budget, -value);
                  if (draft.pair) remember();
                  void action.move(input).then(() => setDraft(null));
                }}
              />
            )}
          </div>
        );
      })}
      {pace !== null && (
        <div
          className="pointer-events-none absolute inset-x-0 h-px bg-ink"
          style={{ bottom: `${pace * 100}%` }}
        >
          <span
            className={cn(
              'absolute text-small font-semibold',
              pace < 0.17 ? 'start-12' : 'start-3.5',
              pace > 0.92 ? 'top-1' : 'bottom-1.5',
            )}
          >
            {format.longDate(today)}
          </span>
        </div>
      )}
    </div>
  );
}

interface ButtonProps extends Pick<Props, 'instant' | 'selected' | 'open'> {
  item: Item;
  index: number;
  limit: number;
  compact: boolean;
}
function TankButton({ item, index, limit, compact, instant, selected, open }: ButtonProps) {
  const text = useText(texts);
  const format = useFormat();
  const { budget, spent, look } = item;
  const remaining = round2(limit - spent);
  const percentage = round2((spent / limit) * 100);
  const isAlertTriggered = budget.alertEnabled && percentage >= budget.alertThreshold;
  const over = remaining < 0;
  const amount = formatAmountParts(Math.abs(remaining), 'ILS', {
    decimals: Math.abs(remaining) < 1 ? 2 : 0,
    compact: compact && Math.abs(remaining) >= 1,
  }).text;
  const status = over ? text.exceeded : isAlertTriggered ? text.alert : '';
  const label = [
    budget.name,
    format.amount(spent, 'ILS'),
    text.of,
    format.amount(limit, 'ILS'),
    `${Math.round(percentage)}%`,
    status,
  ].join(' ');
  return (
    <button
      type="button"
      className="block h-full w-full rounded-tile text-start focus-ring"
      data-budget={budget.id}
      aria-label={label}
      title={label}
      aria-expanded={selected === budget.id}
      onClick={(e) => open(budget.id, e.detail === 0)}
    >
      <Tank look={look} ratio={spent / limit} index={index} instant={instant} />
      <span className="@container absolute inset-x-0 top-full mt-3 block ps-0.5">
        <Name className="font-semibold">{budget.name}</Name>
        <span
          className={cn(
            'mt-0.5 block text-small font-medium',
            over
              ? 'text-critical text-nowrap @max-[84px]:text-micro'
              : isAlertTriggered && remaining
                ? 'text-warning'
                : 'text-muted',
          )}
        >
          {remaining === 0 ? (
            text.used
          ) : (
            <>
              <bdi dir="ltr">{amount}</bdi>{' '}
              <span className={over ? '' : '@[84px]:inline hidden'}>
                {over ? text.over : text.remaining}
              </span>
            </>
          )}
        </span>
      </span>
    </button>
  );
}
