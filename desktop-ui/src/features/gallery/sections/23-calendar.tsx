import { useState } from 'react';
import { CategoryMark } from '@/domain/CategoryMark';
import { MerchantMark } from '@/domain/MerchantMark';
import { type Month } from '@/lib/month';
import { MonthCalendar, type CalendarDayMark } from '@/ui/MonthCalendar';
import { RollingAmount } from '@/ui/RollingAmount';

export const title = 'Month calendar and month turn';

interface DemoMonth {
  month: Month;
  label: string;
  total: number;
  marks: Record<number, CalendarDayMark>;
}

const demoMonths: Record<Month, DemoMonth> = {
  '2026-10': {
    month: '2026-10',
    label: 'Charged in October',
    total: 512.4,
    marks: {
      3: {
        done: true,
        label: 'Notion',
        nodes: [<MerchantMark key="n" description="Notion" size={38} sticker surface="raised" />],
      },
      9: {
        done: true,
        label: 'Google One',
        nodes: [
          <MerchantMark key="g" description="Google One" size={38} sticker surface="raised" />,
        ],
      },
      15: {
        done: true,
        label: 'Spotify',
        nodes: [<MerchantMark key="s" description="Spotify" size={38} sticker surface="raised" />],
      },
      22: {
        done: true,
        label: 'Electricity',
        nodes: [
          <CategoryMark
            key="u"
            category="utilities"
            color="#f5b301"
            size={38}
            sticker
            surface="raised"
          />,
        ],
      },
      27: {
        done: true,
        label: 'Netflix',
        nodes: [<MerchantMark key="nf" description="Netflix" size={38} sticker surface="raised" />],
      },
    },
  },
  '2026-11': {
    month: '2026-11',
    label: 'Charged in November',
    total: 535.8,
    marks: {
      2: {
        done: true,
        label: 'Notion and Health',
        nodes: [
          <MerchantMark key="n" description="Notion" size={31} sticker surface="raised" />,
          <CategoryMark
            key="h"
            category="health"
            color="#14b8a6"
            size={31}
            sticker
            surface="raised"
            index={1}
          />,
        ],
      },
      6: {
        done: true,
        label: 'Google One',
        nodes: [
          <MerchantMark key="g" description="Google One" size={38} sticker surface="raised" />,
        ],
      },
      11: {
        done: true,
        label: 'Claude',
        nodes: [
          <MerchantMark
            key="c"
            description="Claude"
            size={38}
            sticker
            surface="raised"
            index={1}
          />,
        ],
      },
      17: {
        done: true,
        label: 'Spotify',
        nodes: [<MerchantMark key="s" description="Spotify" size={38} sticker surface="raised" />],
      },
      22: {
        done: true,
        label: 'Electricity',
        nodes: [
          <CategoryMark
            key="u"
            category="utilities"
            color="#f5b301"
            size={38}
            sticker
            surface="raised"
            index={1}
          />,
        ],
      },
      25: {
        done: true,
        label: 'Dropbox',
        nodes: [<MerchantMark key="d" description="Dropbox" size={38} sticker surface="raised" />],
      },
      29: {
        done: true,
        label: 'Netflix',
        nodes: [
          <MerchantMark
            key="nf"
            description="Netflix"
            size={38}
            sticker
            surface="raised"
            index={1}
          />,
        ],
      },
    },
  },
  '2026-12': {
    month: '2026-12',
    label: 'Remaining this month',
    total: 465.9,
    marks: {
      2: {
        done: true,
        label: 'Notion and Holmes Place',
        nodes: [
          <MerchantMark key="n" description="Notion" size={31} sticker surface="raised" />,
          <CategoryMark
            key="h"
            category="health"
            color="#14b8a6"
            size={31}
            sticker
            surface="raised"
            index={1}
          />,
        ],
      },
      6: {
        done: true,
        label: 'Google One',
        nodes: [
          <MerchantMark key="g" description="Google One" size={38} sticker surface="raised" />,
        ],
      },
      11: {
        done: true,
        label: 'Claude',
        nodes: [
          <MerchantMark
            key="c"
            description="Claude"
            size={38}
            sticker
            surface="raised"
            index={1}
          />,
        ],
      },
      17: {
        done: true,
        label: 'Spotify',
        nodes: [<MerchantMark key="s" description="Spotify" size={38} sticker surface="raised" />],
      },
      21: {
        label: 'Figma, Electricity and 1 more',
        nodes: [
          <MerchantMark key="f" description="Figma" size={31} sticker surface="raised" />,
          <CategoryMark
            key="u"
            category="utilities"
            color="#f5b301"
            size={31}
            sticker
            surface="raised"
            index={1}
          />,
          <MerchantMark key="g2" description="GitHub" size={31} sticker surface="raised" />,
        ],
      },
      24: {
        label: 'Dropbox',
        nodes: [
          <MerchantMark
            key="d"
            description="Dropbox"
            size={38}
            sticker
            surface="raised"
            index={1}
          />,
        ],
      },
      28: {
        label: 'Netflix',
        nodes: [<MerchantMark key="nf" description="Netflix" size={38} sticker surface="raised" />],
      },
    },
  },
  '2027-01': {
    month: '2027-01',
    label: 'Due in January',
    total: 454.7,
    marks: {
      2: {
        label: 'Notion and Health',
        nodes: [
          <MerchantMark key="n" description="Notion" size={31} sticker surface="raised" />,
          <CategoryMark
            key="h"
            category="health"
            color="#14b8a6"
            size={31}
            sticker
            surface="raised"
            index={1}
          />,
        ],
      },
      6: {
        label: 'Google One',
        nodes: [
          <MerchantMark key="g" description="Google One" size={38} sticker surface="raised" />,
        ],
      },
      12: {
        label: 'Claude',
        nodes: [
          <MerchantMark
            key="c"
            description="Claude"
            size={38}
            sticker
            surface="raised"
            index={1}
          />,
        ],
      },
      17: {
        label: 'Spotify',
        nodes: [<MerchantMark key="s" description="Spotify" size={38} sticker surface="raised" />],
      },
      21: {
        label: 'Figma',
        nodes: [
          <MerchantMark key="f" description="Figma" size={38} sticker surface="raised" index={1} />,
        ],
      },
      24: {
        label: 'Dropbox',
        nodes: [<MerchantMark key="d" description="Dropbox" size={38} sticker surface="raised" />],
      },
      28: {
        label: 'Netflix',
        nodes: [
          <MerchantMark
            key="nf"
            description="Netflix"
            size={38}
            sticker
            surface="raised"
            index={1}
          />,
        ],
      },
    },
  },
  '2027-02': {
    month: '2027-02',
    label: 'Due in February',
    total: 764.7,
    marks: {
      2: {
        label: 'Notion',
        nodes: [<MerchantMark key="n" description="Notion" size={38} sticker surface="raised" />],
      },
      6: {
        label: 'Google One',
        nodes: [
          <MerchantMark
            key="g"
            description="Google One"
            size={38}
            sticker
            surface="raised"
            index={1}
          />,
        ],
      },
      11: {
        label: 'Claude',
        nodes: [<MerchantMark key="c" description="Claude" size={38} sticker surface="raised" />],
      },
      17: {
        label: 'Spotify',
        nodes: [
          <MerchantMark
            key="s"
            description="Spotify"
            size={38}
            sticker
            surface="raised"
            index={1}
          />,
        ],
      },
      21: {
        label: 'Figma and Electricity',
        nodes: [
          <MerchantMark key="f" description="Figma" size={31} sticker surface="raised" />,
          <CategoryMark
            key="u"
            category="utilities"
            color="#f5b301"
            size={31}
            sticker
            surface="raised"
            index={1}
          />,
        ],
      },
      24: {
        label: 'Dropbox',
        nodes: [<MerchantMark key="d" description="Dropbox" size={38} sticker surface="raised" />],
      },
      28: {
        label: 'Netflix',
        nodes: [
          <MerchantMark
            key="nf"
            description="Netflix"
            size={38}
            sticker
            surface="raised"
            index={1}
          />,
        ],
      },
    },
  },
  '2027-03': {
    month: '2027-03',
    label: 'Due in March',
    total: 412.8,
    marks: {
      5: {
        label: 'Spotify',
        nodes: [<MerchantMark key="s" description="Spotify" size={38} sticker surface="raised" />],
      },
      14: {
        label: 'Claude',
        nodes: [
          <MerchantMark
            key="c"
            description="Claude"
            size={38}
            sticker
            surface="raised"
            index={1}
          />,
        ],
      },
      21: {
        label: 'Figma',
        nodes: [<MerchantMark key="f" description="Figma" size={38} sticker surface="raised" />],
      },
      28: {
        label: 'Netflix',
        nodes: [
          <MerchantMark
            key="nf"
            description="Netflix"
            size={38}
            sticker
            surface="raised"
            index={1}
          />,
        ],
      },
    },
  },
};

export default function CalendarSection() {
  const [month, setMonth] = useState<Month>('2026-12');
  const [instant, setInstant] = useState(false);
  const [selectedDay, setSelectedDay] = useState<number | null>(null);

  const active = demoMonths[month] ?? demoMonths['2026-12']!;

  return (
    <div className="grid gap-6">
      <div>
        <div className="text-body font-medium text-muted">{active.label}</div>
        <RollingAmount value={active.total} currency="ILS" size="hero" instant={instant} />
      </div>
      <div className="grid max-w-[920px] grid-cols-[minmax(0,1fr)_240px] items-start gap-8">
        <MonthCalendar
          month={month}
          today="2026-12-17"
          marks={active.marks}
          selectedDay={selectedDay}
          onSelect={setSelectedDay}
          onMonthChange={(next, meta) => {
            setInstant(meta.instant);
            setSelectedDay(null);
            setMonth(next);
          }}
          minMonth="2026-10"
          maxMonth="2027-03"
        />
        <div className="grid gap-2 pt-2">
          <div className="text-title">{selectedDay ? `Day ${selectedDay}` : 'All days'}</div>
          <p className="text-small text-muted">
            {selectedDay && active.marks[selectedDay]?.label
              ? active.marks[selectedDay].label
              : `${Object.keys(active.marks).length} days with charges`}
          </p>
        </div>
      </div>
    </div>
  );
}
