import { Ellipsis } from 'lucide-react';
import { useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { useText } from '@/i18n/text';
import { formatAmountParts } from '@/i18n/format';
import { CategoryStrip, type CategoryStripProps } from '@/ui/CategoryStrip';
import type { HomeModelState } from '../model';
import { homeTexts } from '../texts';

/** Keep the live strip mounted so its responsive folding also determines the historical tiles. */
export function RewindStrip({
  history,
  items: liveItems,
  onSelectOther,
}: CategoryStripProps & { history?: HomeModelState }) {
  const ref = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState<string[]>([]);
  const text = useText(homeTexts);
  const active = Boolean(history);
  useLayoutEffect(() => {
    const node = ref.current;
    if (!node || !active) return;
    function read() {
      setVisible(
        Array.from(
          node?.querySelectorAll<HTMLElement>('[data-slice]') ?? [],
          (element) => element.dataset.slice ?? '',
        ),
      );
    }
    read();
    const observer = new MutationObserver(read);
    observer.observe(node, { subtree: true, childList: true });
    return () => observer.disconnect();
  }, [active]);
  const items = liveItems.map((item) => ({
    ...item,
    icon: (
      <span className="contents [&>svg]:size-4" data-slice={item.id}>
        {item.icon}
      </span>
    ),
  }));
  const values = new Map(history?.categories.map((item) => [item.id, item.value]));
  values.set('__refunded__', history?.refunded ?? 0);
  const tiles = visible.flatMap((id) =>
    items.filter((item) => item.id === id).map((item) => ({ ...item, value: values.get(id) ?? 0 })),
  );
  const folded = items.filter((item) => !visible.includes(item.id));
  if (folded.length)
    tiles.push({
      id: 'other',
      label: text.other,
      icon: <Ellipsis size={16} />,
      color: '',
      value: folded.reduce((sum, item) => sum + (values.get(item.id) ?? 0), 0),
    });
  return (
    <div className="relative">
      <div ref={ref} className={active ? 'invisible' : undefined}>
        <CategoryStrip onSelectOther={onSelectOther} items={items} />
      </div>
      {history && (
        <div className="absolute inset-0 flex gap-[3px]">
          {tiles.map((tile) => {
            const amount = formatAmountParts(tile.value, 'ILS', {
              decimals: 0,
              sign: 'never',
            }).text;
            return (
              <div
                key={tile.id}
                className={`@container min-w-[38px] overflow-hidden rounded-control squircle ${tile.color ? 'tile' : 'bg-fill text-muted'}`}
                style={
                  {
                    '--k': tile.color,
                    flex: Math.max(1, tile.value),
                    opacity: tile.value ? 1 : 0.25,
                  } as CSSProperties
                }
                title={`${tile.label} · ${amount}`}
              >
                <div className="flex h-full items-center justify-center gap-[7px] px-[11px] text-body font-[550] whitespace-nowrap [&_svg]:shrink-0">
                  {tile.icon}
                  <bdi className="hidden truncate @min-[100px]:block">{tile.label}</bdi>
                  <bdi
                    dir="ltr"
                    className="ms-auto hidden text-small tabular-nums @min-[170px]:block"
                  >
                    {amount}
                  </bdi>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
