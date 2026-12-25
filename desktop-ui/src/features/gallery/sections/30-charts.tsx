import { Home, Wallet } from 'lucide-react';
import { useState } from 'react';
import { useFormat } from '@/i18n/format';
import { useLanguage } from '@/i18n/language';
import { defineText, useText } from '@/i18n/text';
import { categoryPalette } from '@shared/design/tokens';
import { Button } from '@/ui/Button';
import { AreaChart, type AreaPoint } from '@/ui/charts/AreaChart';
import { BudgetBar } from '@/ui/charts/BudgetBar';
import { ColumnChart, type ColumnItem } from '@/ui/charts/ColumnChart';
import { FlowColumns, type FlowColumnItem } from '@/ui/charts/FlowColumns';
import { FlowDiagram, type FlowBranch } from '@/ui/charts/FlowDiagram';
import { ShareBar } from '@/ui/charts/ShareBar';
import { Sparkline } from '@/ui/charts/Sparkline';
import { StackedColumns, type StackedSeries } from '@/ui/charts/StackedColumns';
import { StepLine, type StepRecord } from '@/ui/charts/StepLine';

export const title = 'Charts';

const texts = defineText({
  en: {
    areaHeading: 'AreaChart · Net worth & stretch',
    areaLabel: 'Net worth over time',
    clear: 'Clear',
    sixMonths: '6M',
    oneYear: '1Y',
    netWorth: 'Net worth',
    to: 'to',
    stepHeading: 'StepLine · Bank balance records',
    stepLabel: 'Bank balance history',
    emptyStep: 'Single record (no line drawn)',
    barsHeading: 'Sparkline · ShareBar · BudgetBar',
    sparkRise: 'Rising',
    sparkGap: 'Honest gap',
    sparkFlat: 'Flat',
    whatMovedIt: 'What moved it',
    budgetNormal: 'Groceries',
    budgetWarning: 'Dining (85%)',
    budgetOver: 'Shopping (over)',
    bumpBudget: '+₪200',
    resetBudget: 'Reset',
    columnHeading: 'ColumnChart · Choose one',
    columnPlain: 'Six months',
    columnColored: 'Category history',
    stackedHeading: 'StackedColumns · Drag & spotlight',
    stackedLabel: 'Monthly spending by category',
    flowColsHeading: 'FlowColumns · Income & spending',
    flowColsLabel: 'Monthly cash flow',
    flowDiagramHeading: 'FlowDiagram · Sankey',
    flowDiagramInteractive: 'Interactive (drag & zoom)',
    flowHub: 'Cash flow',
    worstHeading: 'Edge cases · Long labels, extremes, 200 points',
    longCategory:
      'Extremely long synthetic category name for stress testing horizontal truncation and layout stability',
    monthsShort: ['Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
    yearLabels: [
      'Jan',
      'Feb',
      'Mar',
      'Apr',
      'May',
      'Jun',
      'Jul',
      'Aug',
      'Sep',
      'Oct',
      'Nov',
      'Dec',
    ],
    cats: {
      housing: 'Housing',
      kids: 'Kids',
      groceries: 'Groceries',
      shopping: 'Shopping',
      utilities: 'Utilities',
      leftOver: 'Left over',
      salaryA: 'Salary, Daniel',
      salaryB: 'Salary, Noa',
    },
    drivers: ['World index fund', 'Pension fund', 'Bank Hapoalim', 'Study fund', 'Crypto'],
  },
  he: {
    areaHeading: 'AreaChart · שווי נקי וטווח',
    areaLabel: 'שווי נקי לאורך זמן',
    clear: 'ניקוי',
    sixMonths: '6 ח׳',
    oneYear: 'שנה',
    netWorth: 'שווי נקי',
    to: 'עד',
    stepHeading: 'StepLine · יתרת חשבון בנק',
    stepLabel: 'היסטוריית יתרת בנק',
    emptyStep: 'רשומה אחת (ללא קו)',
    barsHeading: 'Sparkline · ShareBar · BudgetBar',
    sparkRise: 'עלייה',
    sparkGap: 'פער נתונים',
    sparkFlat: 'יציב',
    whatMovedIt: 'מה הזיז אותו',
    budgetNormal: 'מכולת',
    budgetWarning: 'מסעדות (85%)',
    budgetOver: 'קניות (חריגה)',
    bumpBudget: '+₪200',
    resetBudget: 'איפוס',
    columnHeading: 'ColumnChart · בחירת חודש',
    columnPlain: 'שישה חודשים',
    columnColored: 'היסטוריית קטגוריה',
    stackedHeading: 'StackedColumns · גרירה והדגשה',
    stackedLabel: 'הוצאות חודשיות לפי קטגוריה',
    flowColsHeading: 'FlowColumns · הכנסות והוצאות',
    flowColsLabel: 'תזרים מזומנים חודשי',
    flowDiagramHeading: 'FlowDiagram · תזרים',
    flowDiagramInteractive: 'אינטראקטיבי (גרירה והגדלה)',
    flowHub: 'תזרים',
    worstHeading: 'מקרי קצה · שמות ארוכים, קיצון, 200 נקודות',
    longCategory:
      'שם קטגוריה ארוך במיוחד לצורך בדיקת קיצור טקסט ויציבות פריסה במסכים צרים ורחבים בעברית',
    monthsShort: ['יול', 'אוג', 'ספט', 'אוק', 'נוב', 'דצמ'],
    yearLabels: [
      'ינו',
      'פבר',
      'מרץ',
      'אפר',
      'מאי',
      'יונ',
      'יול',
      'אוג',
      'ספט',
      'אוק',
      'נוב',
      'דצמ',
    ],
    cats: {
      housing: 'דיור',
      kids: 'ילדים',
      groceries: 'מכולת',
      shopping: 'קניות',
      utilities: 'חשבונות',
      leftOver: 'נותר',
      salaryA: 'משכורת, דניאל',
      salaryB: 'משכורת, נועה',
    },
    drivers: ['קרן מדד עולמית', 'קרן פנסיה', 'בנק הפועלים', 'קרן השתלמות', 'קריפטו'],
  },
});

const NET_WORTH_1Y = [
  921_000, 929_000, 938_000, 935_000, 948_000, 961_000, 972_000, 978_000, 991_000, 1_012_000,
  1_074_000, 1_093_000.4,
];

const NET_WORTH_6M = [972_000, 978_000, 991_000, 1_012_000, 1_074_000, 1_093_000.4];

const DENSE_200: readonly AreaPoint[] = Array.from({ length: 200 }, (_, i) => ({
  label: `Day ${i + 1}`,
  axisLabel: i % 40 === 0 ? `D${i + 1}` : '',
  value: Math.round(50_000 + i * 240 + Math.sin(i / 7) * 3200),
}));

function StepSticker({ color, icon }: { color: string; icon: 'home' | 'wallet' }) {
  return (
    <span
      className="squircle inline-flex size-7 items-center justify-center rounded-[11px] text-on-ink shadow-sticker ring-2 ring-canvas"
      style={{
        background: `linear-gradient(180deg, color-mix(in oklab, ${color} 88%, white), ${color} 70%)`,
      }}
    >
      {icon === 'home' ? (
        <Home size={14} strokeWidth={2.2} />
      ) : (
        <Wallet size={14} strokeWidth={2.2} />
      )}
    </span>
  );
}

export default function ChartsSection() {
  const t = useText(texts);
  const format = useFormat();
  const language = useLanguage();

  // AreaChart state
  const [range, setRange] = useState<'6M' | '1Y'>('1Y');
  const [stretch, setStretch] = useState<readonly [number, number] | null>([8, 11]);
  const [areaScrub, setAreaScrub] = useState<number | null>(null);

  const areaValues = range === '1Y' ? NET_WORTH_1Y : NET_WORTH_6M;
  const areaLabels = range === '1Y' ? t.yearLabels : t.monthsShort;
  const areaData: AreaPoint[] = areaValues.map((value, index) => ({
    label: areaLabels[index] ?? '',
    value,
  }));

  const validStretch =
    stretch && stretch[0] >= 0 && stretch[1] < areaData.length && stretch[0] < stretch[1]
      ? stretch
      : null;
  const scrubbedPoint = areaScrub !== null ? areaData[areaScrub] : undefined;
  const startPoint = validStretch ? areaData[validStretch[0]] : undefined;
  const endPoint = validStretch ? areaData[validStretch[1]] : undefined;
  const stretchDelta =
    startPoint?.value != null && endPoint?.value != null ? endPoint.value - startPoint.value : null;

  // StepLine state
  const [stepScrub, setStepScrub] = useState<number | null>(null);
  const stepRecords: StepRecord[] = [
    { at: 10, value: 31_200, label: format.date('2026-11-10') },
    {
      at: 18,
      value: 25_800,
      label: format.date('2026-11-18'),
      sticker: <StepSticker color={categoryPalette[3]} icon="home" />,
    },
    { at: 26, value: 25_400, label: format.date('2026-11-26') },
    { at: 35, value: 23_100, label: format.date('2026-12-01') },
    { at: 44, value: 22_900, label: format.date('2026-12-06') },
    {
      at: 52,
      value: 41_400,
      label: format.date('2026-12-10'),
      sticker: <StepSticker color={categoryPalette[0]} icon="wallet" />,
    },
    { at: 64, value: 40_900, label: format.date('2026-12-14') },
    { at: 74, value: 41_230.55, label: format.date('2026-12-17') },
  ];
  const scrubbedStep = stepScrub !== null ? stepRecords[stepScrub] : undefined;

  // BudgetBar interactive state
  const [groceriesSpent, setGroceriesSpent] = useState(1342);

  // ColumnChart state
  const [selectedPlainCol, setSelectedPlainCol] = useState(5);
  const [selectedColorCol, setSelectedColorCol] = useState(5);
  const [colScrub, setColScrub] = useState<number | null>(null);

  const plainColumns: ColumnItem[] = [11_420, 13_180, 12_040, 12_890, 13_274, 12_590].map(
    (value, index) => ({
      label: t.monthsShort[index] ?? '',
      value,
      valueLabel: `₪${Math.round(value / 1000)}k`,
    }),
  );

  const coloredColumns: ColumnItem[] = [2_410, 2_890, 2_320, 2_610, 2_540, 2_700].map(
    (value, index) => ({
      label: t.monthsShort[index] ?? '',
      value,
      valueLabel: `₪${value.toLocaleString('en-US')}`,
    }),
  );

  // StackedColumns state
  const [stackedMonth, setStackedMonth] = useState(5);
  const [highlightedCat, setHighlightedCat] = useState<string | null>(null);
  const stackedSeries: StackedSeries[] = [
    {
      id: 'housing',
      label: t.cats.housing,
      color: categoryPalette[3],
      values: [5400, 5400, 5400, 5400, 5400, 5400],
    },
    {
      id: 'kids',
      label: t.cats.kids,
      color: categoryPalette[6],
      values: [2100, 2450, 2300, 2350, 2400, 2350],
    },
    {
      id: 'groceries',
      label: t.cats.groceries,
      color: categoryPalette[0],
      values: [1950, 2400, 2120, 2280, 2510, 1890],
    },
    {
      id: 'shopping',
      label: t.cats.shopping,
      color: categoryPalette[7],
      values: [820, 1460, 910, 1210, 1620, 1180],
    },
    {
      id: 'utilities',
      label: t.cats.utilities,
      color: categoryPalette[10],
      values: [640, 790, 680, 620, 590, 585],
    },
  ];

  // FlowColumns state
  const [flowMonth, setFlowMonth] = useState(5);
  const [flowScrub, setFlowScrub] = useState<number | null>(null);
  const flowColumnsData: FlowColumnItem[] = [
    { label: t.monthsShort[0]!, income: 33_400, spending: 14_200 },
    { label: t.monthsShort[1]!, income: 33_800, spending: 16_900 },
    { label: t.monthsShort[2]!, income: 34_100, spending: 13_800 },
    { label: t.monthsShort[3]!, income: 35_200, spending: 12_900 },
    { label: t.monthsShort[4]!, income: 34_000, spending: 11_800 },
    { label: t.monthsShort[5]!, income: 34_700, spending: 12_590.44 },
  ];
  const shownFlow = flowColumnsData[flowScrub ?? flowMonth] ?? flowColumnsData[5]!;

  // FlowDiagram data
  const flowSources: FlowBranch[] = [
    { id: 'sal-a', label: t.cats.salaryA, value: 18_500, color: categoryPalette[0] },
    { id: 'sal-b', label: t.cats.salaryB, value: 16_200, color: categoryPalette[1] },
  ];
  const flowUses: FlowBranch[] = [
    { id: 'left', label: t.cats.leftOver, value: 22_109.56, color: categoryPalette[0] },
    { id: 'housing', label: t.cats.housing, value: 5_400, color: categoryPalette[3] },
    { id: 'kids', label: t.cats.kids, value: 2_350, color: categoryPalette[6] },
    { id: 'groceries', label: t.cats.groceries, value: 1_890, color: categoryPalette[0] },
    { id: 'shopping', label: t.cats.shopping, value: 1_180, color: categoryPalette[7] },
    { id: 'utilities', label: t.cats.utilities, value: 585, color: categoryPalette[10] },
  ];

  // Drivers for diverging ShareBar
  const drivers = [
    { name: t.drivers[0]!, value: 61_200, color: categoryPalette[3] },
    { name: t.drivers[1]!, value: 28_400, color: categoryPalette[10] },
    { name: t.drivers[2]!, value: 19_850, color: categoryPalette[8] },
    { name: t.drivers[3]!, value: 7_150, color: categoryPalette[1] },
    { name: t.drivers[4]!, value: -14_600, color: categoryPalette[5] },
  ];

  const fmtIls = (v: number) => format.amount(v, 'ILS');
  const fmtSignedIls = (v: number) => format.signedAmount(v, 'ILS');

  return (
    <div className="grid gap-10" data-gallery-charts="" data-lang={language}>
      {/* 1. AreaChart with scrub + stretch */}
      <div className="grid gap-3">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="grid gap-0.5">
            <span className="text-small text-muted">
              {scrubbedPoint
                ? scrubbedPoint.label
                : validStretch && startPoint && endPoint
                  ? `${startPoint.label} ${t.to} ${endPoint.label}`
                  : t.areaHeading}
            </span>
            <p
              data-area-readout=""
              dir="ltr"
              className={`font-display text-figure-md tabular-nums ${
                !scrubbedPoint && stretchDelta !== null && stretchDelta >= 0
                  ? 'text-positive'
                  : 'text-ink'
              }`}
            >
              {scrubbedPoint?.value != null
                ? fmtIls(scrubbedPoint.value)
                : stretchDelta !== null
                  ? fmtSignedIls(stretchDelta)
                  : fmtIls(areaValues[areaValues.length - 1] ?? 0)}
            </p>
          </div>
          <div className="flex items-center gap-2">
            {validStretch && (
              <Button variant="quiet" onClick={() => setStretch(null)}>
                {t.clear}
              </Button>
            )}
            <Button
              variant={range === '6M' ? 'primary' : 'secondary'}
              onClick={() => {
                setRange('6M');
                setStretch(null);
              }}
            >
              {t.sixMonths}
            </Button>
            <Button
              variant={range === '1Y' ? 'primary' : 'secondary'}
              onClick={() => {
                setRange('1Y');
                setStretch([8, 11]);
              }}
            >
              {t.oneYear}
            </Button>
          </div>
        </div>
        <div data-chart-area="">
          <AreaChart
            chartKey="gallery-area"
            data={areaData}
            label={t.areaLabel}
            stretchable
            stretch={validStretch}
            onStretch={setStretch}
            onScrub={setAreaScrub}
            formatValue={fmtIls}
          />
        </div>
      </div>

      {/* 2. StepLine */}
      <div className="grid gap-3">
        <div className="flex items-baseline justify-between gap-4">
          <div className="grid gap-0.5">
            <span className="text-small text-muted">
              {scrubbedStep ? scrubbedStep.label : t.stepHeading}
            </span>
            <p
              data-step-readout=""
              dir="ltr"
              className="font-display text-figure-sm text-ink tabular-nums"
            >
              {fmtIls(scrubbedStep ? scrubbedStep.value : 41_230.55)}
            </p>
          </div>
          <span className="text-micro text-faint">{t.emptyStep}</span>
        </div>
        <div className="grid grid-cols-1 gap-6 md:grid-cols-[2fr_1fr]">
          <div data-chart-step="">
            <StepLine
              chartKey="gallery-step"
              records={stepRecords}
              domain={[0, 80]}
              label={t.stepLabel}
              onScrub={setStepScrub}
              formatValue={fmtIls}
            />
          </div>
          <div className="rounded-control border border-line/60 p-2">
            <StepLine
              records={[{ at: 10, value: 12_000, label: format.date('2026-12-01') }]}
              label={t.emptyStep}
              height={96}
            />
          </div>
        </div>
      </div>

      {/* 3. Sparkline, ShareBar, BudgetBar */}
      <div className="grid gap-5">
        <h3 className="text-title text-ink">{t.barsHeading}</h3>
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-3">
          {/* Sparklines */}
          <div className="grid content-start gap-3">
            <div className="flex items-center justify-between gap-3">
              <span className="text-small text-muted">{t.sparkRise}</span>
              <Sparkline values={[12, 14, 13, 18, 21, 24, 29]} label={t.sparkRise} />
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="text-small text-muted">{t.sparkGap}</span>
              <Sparkline
                values={[22, 19, null, 16, 20, 25]}
                color={categoryPalette[0]}
                label={t.sparkGap}
              />
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="text-small text-muted">{t.sparkFlat}</span>
              <Sparkline values={[100, 100, 100, 100]} label={t.sparkFlat} />
            </div>
          </div>

          {/* Diverging ShareBars */}
          <div className="grid content-start gap-2.5">
            <span className="text-small font-medium text-muted">{t.whatMovedIt}</span>
            {drivers.map((row) => (
              <div key={row.name} className="grid grid-cols-[120px_1fr_84px] items-center gap-3">
                <span className="truncate text-small text-ink">
                  <bdi>{row.name}</bdi>
                </span>
                <ShareBar
                  value={row.value}
                  min={-20_000}
                  max={65_000}
                  color={row.color}
                  height={9}
                />
                <span
                  dir="ltr"
                  className={`text-end text-small font-medium tabular-nums ${
                    row.value > 0 ? 'text-positive' : 'text-ink'
                  }`}
                >
                  {fmtSignedIls(row.value)}
                </span>
              </div>
            ))}
          </div>

          {/* BudgetBars */}
          <div className="grid content-start gap-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-small text-ink">{t.budgetNormal}</span>
              <div className="flex items-center gap-1.5">
                <Button
                  variant="quiet"
                  className="h-6 px-2 text-micro tabular-nums"
                  onClick={() => setGroceriesSpent((v) => v + 200)}
                >
                  <span dir="ltr">{t.bumpBudget}</span>
                </Button>
                <Button
                  variant="quiet"
                  className="h-6 px-2 text-micro"
                  onClick={() => setGroceriesSpent(1342)}
                >
                  {t.resetBudget}
                </Button>
              </div>
            </div>
            <BudgetBar
              spent={groceriesSpent}
              limit={2700}
              color={categoryPalette[0]}
              todayRatio={17 / 31}
              label={t.budgetNormal}
              ariaValueText={`${fmtIls(groceriesSpent)} / ${fmtIls(2700)}`}
            />

            <span className="text-small text-warning">{t.budgetWarning}</span>
            <BudgetBar
              spent={1445}
              limit={1700}
              color={categoryPalette[9]}
              todayRatio={17 / 31}
              label={t.budgetWarning}
              ariaValueText={`${fmtIls(1445)} / ${fmtIls(1700)}`}
            />

            <span className="text-small text-critical">{t.budgetOver}</span>
            <BudgetBar
              spent={1180}
              limit={900}
              color={categoryPalette[7]}
              todayRatio={17 / 31}
              label={t.budgetOver}
              ariaValueText={`${fmtIls(1180)} / ${fmtIls(900)}`}
            />
          </div>
        </div>
      </div>

      {/* 4. ColumnChart */}
      <div className="grid gap-3">
        <div className="flex items-baseline justify-between gap-4">
          <h3 className="text-title text-ink">{t.columnHeading}</h3>
          <span className="text-small text-muted tabular-nums" dir="ltr">
            {colScrub !== null
              ? `${plainColumns[colScrub]?.label ?? ''} · ${fmtIls(plainColumns[colScrub]?.value ?? 0)}`
              : `${plainColumns[selectedPlainCol]?.label ?? ''} · ${fmtIls(plainColumns[selectedPlainCol]?.value ?? 0)}`}
          </span>
        </div>
        <div className="grid grid-cols-1 gap-8 md:grid-cols-2">
          <div data-chart-columns="">
            <ColumnChart
              chartKey="gallery-col-plain"
              data={plainColumns}
              label={t.columnPlain}
              selectedIndex={selectedPlainCol}
              onSelect={setSelectedPlainCol}
              onScrub={setColScrub}
              formatValue={fmtIls}
            />
          </div>
          <div>
            <ColumnChart
              chartKey="gallery-col-colored"
              data={coloredColumns}
              label={t.columnColored}
              color={categoryPalette[0]}
              selectedIndex={selectedColorCol}
              onSelect={setSelectedColorCol}
              formatValue={fmtIls}
            />
          </div>
        </div>
      </div>

      {/* 5. StackedColumns */}
      <div className="grid gap-4">
        <div className="flex items-baseline justify-between gap-4">
          <h3 className="text-title text-ink">{t.stackedHeading}</h3>
          <span className="text-small text-muted">{t.monthsShort[stackedMonth]}</span>
        </div>
        <div data-chart-stacked="">
          <StackedColumns
            chartKey="gallery-stacked"
            labels={t.monthsShort}
            series={stackedSeries}
            label={t.stackedLabel}
            selectedIndex={stackedMonth}
            onSelect={setStackedMonth}
            highlightedSeriesId={highlightedCat}
            formatColumnValueText={(_, total, monthLabel) => `${monthLabel}, ${fmtIls(total)}`}
          />
        </div>
        <div className="grid gap-1">
          {stackedSeries.map((item) => {
            const monthVal = item.values[stackedMonth] ?? 0;
            return (
              <div
                key={item.id}
                onPointerEnter={() => setHighlightedCat(item.id)}
                onPointerLeave={() => setHighlightedCat(null)}
                className="grid grid-cols-[120px_1fr_92px] items-center gap-3 rounded-control px-2 py-1.5 hover:bg-hover"
              >
                <span className="truncate text-body font-medium text-ink">
                  <bdi>{item.label}</bdi>
                </span>
                <ShareBar value={monthVal} max={5400} color={item.color} height={7} />
                <span dir="ltr" className="text-end text-body font-medium text-ink tabular-nums">
                  {fmtIls(monthVal)}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      {/* 6. FlowColumns */}
      <div className="grid gap-3">
        <div className="flex items-baseline justify-between gap-4">
          <h3 className="text-title text-ink">{t.flowColsHeading}</h3>
          <div className="flex items-center gap-5 text-small tabular-nums">
            <span dir="ltr" className="text-positive">
              +{fmtIls(shownFlow.income)}
            </span>
            <span dir="ltr" className="text-ink">
              −{fmtIls(shownFlow.spending)}
            </span>
          </div>
        </div>
        <div data-chart-flow-cols="">
          <FlowColumns
            chartKey="gallery-flow-cols"
            data={flowColumnsData}
            label={t.flowColsLabel}
            selectedIndex={flowMonth}
            onSelect={setFlowMonth}
            onScrub={setFlowScrub}
            formatItemValueText={(item) =>
              `${item.label}, +${fmtIls(item.income)}, −${fmtIls(item.spending)}`
            }
          />
        </div>
      </div>

      {/* 7. FlowDiagram */}
      <div className="grid gap-4">
        <h3 className="text-title text-ink">{t.flowDiagramHeading}</h3>
        <div className="rounded-object bg-raised p-4 shadow-object" data-chart-flow-diagram="">
          <FlowDiagram
            chartKey="gallery-sankey"
            sources={flowSources}
            uses={flowUses}
            label={t.flowDiagramHeading}
            hubLabel={t.flowHub}
            formatValue={fmtIls}
          />
        </div>
        <span className="text-small text-muted">{t.flowDiagramInteractive}</span>
        <div className="rounded-object bg-raised p-4 shadow-object">
          <FlowDiagram
            chartKey="gallery-sankey-interactive"
            sources={flowSources}
            uses={[
              ...flowUses,
              { id: 'long', label: t.longCategory, value: 0.01, color: categoryPalette[4] },
            ]}
            label={t.flowDiagramInteractive}
            hubLabel={t.flowHub}
            formatValue={fmtIls}
            height={320}
            interactive
          />
        </div>
      </div>

      {/* 8. Edge cases */}
      <div className="grid gap-4">
        <h3 className="text-title text-ink">{t.worstHeading}</h3>
        <div className="grid gap-2">
          <div className="grid grid-cols-[minmax(0,220px)_1fr_132px] items-center gap-3">
            <span className="truncate text-small text-ink">
              <bdi>{t.longCategory}</bdi>
            </span>
            <ShareBar value={1_234_567.89} max={1_234_567.89} color={categoryPalette[3]} />
            <span dir="ltr" className="text-end text-small font-medium tabular-nums">
              {fmtIls(1_234_567.89)}
            </span>
          </div>
          <div className="grid grid-cols-[minmax(0,220px)_1fr_132px] items-center gap-3">
            <span className="truncate text-small text-ink">₪0.01</span>
            <ShareBar value={0.01} max={1_234_567.89} color={categoryPalette[8]} />
            <span dir="ltr" className="text-end text-small font-medium tabular-nums">
              {fmtIls(0.01)}
            </span>
          </div>
        </div>
        <AreaChart
          chartKey="gallery-dense-200"
          data={DENSE_200}
          label="200 points"
          height={160}
          formatValue={fmtIls}
        />
      </div>
    </div>
  );
}
