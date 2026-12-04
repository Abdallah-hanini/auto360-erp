/**
 * The parts of ECharts the product draws with. Loaded with `await import('@/lib/echarts')`; the
 * static named imports here let the bundler leave out every other chart type (a dynamic import of
 * `echarts/charts` itself keeps them all).
 */
import { BarChart, LineChart } from 'echarts/charts';
import { GridComponent, LegendComponent, TooltipComponent } from 'echarts/components';
import * as echarts from 'echarts/core';
import { SVGRenderer } from 'echarts/renderers';

echarts.use([BarChart, LineChart, GridComponent, TooltipComponent, LegendComponent, SVGRenderer]);

export { echarts };
