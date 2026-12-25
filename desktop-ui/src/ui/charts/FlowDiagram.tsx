import type { EChartsCoreOption } from 'echarts/core';
import { Minus, Plus, RotateCcw } from 'lucide-react';
import { useState } from 'react';
import { useText } from '@/i18n/text';
import { cn } from '@/lib/cn';
import { IconButton } from '../IconButton';
import { categorySolid, useChartTheme } from './chart-theme';
import { buildFlowGraph, escapeHtml, type FlowBranch } from './flow-layout';
import { chartTexts } from './texts';
import { useChart } from './useChart';

export type { FlowBranch };

export interface FlowDiagramProps {
  /** Flows entering the centre node (left side). */
  sources: readonly FlowBranch[];
  /** Flows leaving the centre node (right side). */
  uses: readonly FlowBranch[];
  /** Accessible name for the diagram. */
  label: string;
  /** Label shown in tooltips for the centre hub node. */
  hubLabel: string;
  formatValue: (value: number) => string;
  height?: number;
  /** Enable node dragging and canvas pan/zoom. */
  interactive?: boolean;
  /** Stable key so the first-draw animation plays once per window life. */
  chartKey?: string;
  className?: string;
}

interface SankeyTooltipParam {
  readonly dataType?: 'node' | 'edge';
  readonly name?: string;
  readonly data?: {
    readonly realValue?: number;
    readonly sourceLabel?: string;
    readonly targetLabel?: string;
    readonly displayLabel?: string;
  };
}

const MIN_ZOOM = 0.65;
const MAX_ZOOM = 2.6;
const ZOOM_STEP = 0.25;

/**
 * Cash-flow Sankey diagram (ECharts).
 * Uses square-root ribbon widths, category colours at 35% (60% on hover),
 * optional node dragging & zoom, and a tooltip styled with our tokens.
 */
export function FlowDiagram(props: FlowDiagramProps) {
  const {
    sources,
    uses,
    label,
    hubLabel,
    formatValue,
    height = 380,
    interactive = false,
    chartKey,
    className,
  } = props;

  const theme = useChartTheme();
  const texts = useText(chartTexts);
  const [zoom, setZoom] = useState(1);
  const [resetCount, setResetCount] = useState(0);

  const graph = buildFlowGraph(sources, uses, hubLabel, theme.ink, categorySolid);

  const option: EChartsCoreOption | null = graph
    ? {
        backgroundColor: 'transparent',
        animationDuration: 520,
        animationEasing: 'cubicOut',
        animationDurationUpdate: 220,
        animationEasingUpdate: 'cubicInOut',
        aria: { enabled: true, label: { description: label } },
        tooltip: {
          trigger: 'item',
          triggerOn: 'mousemove',
          confine: true,
          backgroundColor: theme.raised,
          borderColor: theme.line,
          borderWidth: 1,
          textStyle: {
            color: theme.ink,
            fontFamily: theme.fontText,
            fontSize: 12,
          },
          extraCssText: `border-radius:12px;box-shadow:${theme.shadowPopup};padding:8px 12px;`,
          formatter: (raw: unknown) => {
            const param = raw as SankeyTooltipParam;
            const amount =
              typeof param.data?.realValue === 'number'
                ? escapeHtml(formatValue(param.data.realValue))
                : '—';

            if (param.dataType === 'edge') {
              const from = escapeHtml(param.data?.sourceLabel ?? '');
              const to = escapeHtml(param.data?.targetLabel ?? '');
              return `<div style="display:grid;gap:2px"><span style="color:${theme.muted}">${from} → ${to}</span><span dir="ltr" style="font-variant-numeric:tabular-nums;font-weight:600;color:${theme.ink}">${amount}</span></div>`;
            }

            const title = escapeHtml(param.data?.displayLabel ?? param.name ?? '');
            return `<div style="display:grid;gap:2px"><span style="color:${theme.muted}">${title}</span><span dir="ltr" style="font-variant-numeric:tabular-nums;font-weight:600;color:${theme.ink}">${amount}</span></div>`;
          },
        },
        series: [
          {
            id: 'flow-sankey',
            type: 'sankey',
            layoutIterations: 0,
            nodeWidth: 7,
            nodeGap: 14,
            left: 144,
            right: 144,
            top: interactive ? 44 : 20,
            bottom: 24,
            draggable: interactive,
            roam: interactive,
            zoom: interactive ? zoom : 1,
            scaleLimit: { min: MIN_ZOOM, max: MAX_ZOOM },
            emphasis: {
              focus: 'adjacency',
              lineStyle: { opacity: 0.6 },
            },
            label: {
              color: theme.ink,
              fontFamily: theme.fontText,
              fontSize: 12,
              fontWeight: 500,
              distance: 10,
              width: 128,
              overflow: 'truncate',
              // The mark at the end keeps the dots on the left of a shortened Hebrew name.
              ellipsis: '…\u200f',
            },
            lineStyle: {
              curveness: 0.48,
              opacity: 0.35,
            },
            data: graph.nodes.map((node) => ({
              name: node.key,
              displayLabel: node.label,
              realValue: node.realValue,
              depth: node.side === 'source' ? 0 : node.side === 'hub' ? 1 : 2,
              itemStyle: {
                color: node.color,
                borderWidth: 0,
                borderRadius: 4,
              },
              label:
                node.side === 'hub'
                  ? { show: false }
                  : {
                      show: true,
                      position: node.side === 'source' ? 'left' : 'right',
                      formatter: () => node.label,
                    },
            })),
            links: graph.links.map((link) => ({
              source: link.source,
              target: link.target,
              value: link.value,
              realValue: link.realValue,
              sourceLabel: link.sourceLabel,
              targetLabel: link.targetLabel,
              lineStyle: {
                color: link.color,
                opacity: 0.35,
              },
              emphasis: {
                lineStyle: {
                  color: link.color,
                  opacity: 0.6,
                },
              },
            })),
          },
        ],
      }
    : null;

  const optionKey = JSON.stringify({
    dark: theme.dark,
    font: theme.fontText,
    interactive,
    zoom,
    resetCount,
    hubLabel,
    sources: sources.map((s) => [s.id, s.label, s.value, s.color]),
    uses: uses.map((u) => [u.id, u.label, u.value, u.color]),
  });

  const { containerRef } = useChart({
    chartKey,
    option,
    optionKey,
    notMerge: true,
  });

  return (
    <div
      dir="ltr"
      className={cn('relative w-full select-none', className)}
      style={{ height: `${height}px` }}
    >
      <div ref={containerRef} className="size-full" />
      {interactive && graph && (
        <div className="absolute top-2 end-2 flex items-center gap-0.5 rounded-control border border-line bg-raised/90 p-0.5 shadow-panel backdrop-blur-xs">
          <IconButton
            label={texts.zoomIn}
            className="size-7"
            onClick={() => setZoom((z) => Math.min(MAX_ZOOM, Number((z + ZOOM_STEP).toFixed(2))))}
          >
            <Plus size={14} />
          </IconButton>
          <IconButton
            label={texts.zoomOut}
            className="size-7"
            onClick={() => setZoom((z) => Math.max(MIN_ZOOM, Number((z - ZOOM_STEP).toFixed(2))))}
          >
            <Minus size={14} />
          </IconButton>
          <IconButton
            label={texts.resetView}
            className="size-7"
            onClick={() => {
              setZoom(1);
              setResetCount((c) => c + 1);
            }}
          >
            <RotateCcw size={13} />
          </IconButton>
        </div>
      )}
    </div>
  );
}
