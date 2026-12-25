import { BarChart, LineChart, SankeyChart } from 'echarts/charts';
import {
  AriaComponent,
  GridComponent,
  TooltipComponent,
  VisualMapPiecewiseComponent,
} from 'echarts/components';
import { init, use as registerECharts } from 'echarts/core';
import { CanvasRenderer } from 'echarts/renderers';

registerECharts([
  CanvasRenderer,
  BarChart,
  LineChart,
  SankeyChart,
  GridComponent,
  TooltipComponent,
  AriaComponent,
  VisualMapPiecewiseComponent,
]);

export { init };
