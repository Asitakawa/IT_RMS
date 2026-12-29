import { useMemo, useState } from 'react';
import ReactECharts from 'echarts-for-react';
import type { EChartsOption } from 'echarts';
import type { AnalyticsMonthlyPoint } from '@shared/api.interface';
import { getAnalyticsPalette } from './analytics-colors';
import type { AnalyticsPalette } from './analytics-colors';

interface MonthlyTrendChartProps {
  points: AnalyticsMonthlyPoint[];
}

/** 单月用柱状图对比新增与完结，多月保留折线趋势。 */
const MonthlyTrendChart = ({ points }: MonthlyTrendChartProps) => {
  const [palette] = useState<AnalyticsPalette>(() => getAnalyticsPalette());

  const option = useMemo<EChartsOption>(
    () => ({
      backgroundColor: 'transparent',
      tooltip: {
        trigger: 'axis',
        textStyle: { color: palette.textMuted },
      },
      legend: {
        bottom: 0,
        icon: 'roundRect',
        itemWidth: 10,
        itemHeight: 10,
        textStyle: { color: palette.textMuted, fontSize: 12 },
      },
      grid: { left: 8, right: 24, top: 16, bottom: '20%', containLabel: true },
      xAxis: {
        type: 'category',
        data: points.map((point: AnalyticsMonthlyPoint) => point.month),
        boundaryGap: points.length === 1,
        axisLine: { lineStyle: { color: palette.grid } },
        axisTick: { show: false },
        axisLabel: { color: palette.textMuted },
      },
      yAxis: {
        type: 'value',
        minInterval: 1,
        axisLine: { show: false },
        axisTick: { show: false },
        axisLabel: { color: palette.textMuted },
        splitLine: { lineStyle: { color: palette.grid, type: 'dashed' } },
      },
      series: [
        {
          name: '新增需求',
          type: points.length === 1 ? 'bar' : 'line',
          barMaxWidth: 48,
          symbol: 'circle',
          symbolSize: 6,
          lineStyle: { width: 2, color: palette.primary },
          itemStyle: { color: palette.primary },
          data: points.map((point: AnalyticsMonthlyPoint) => point.created),
        },
        {
          name: '完结需求',
          type: points.length === 1 ? 'bar' : 'line',
          barMaxWidth: 48,
          symbol: 'circle',
          symbolSize: 6,
          lineStyle: { width: 2, color: palette.gray1 },
          itemStyle: { color: palette.gray1 },
          data: points.map((point: AnalyticsMonthlyPoint) => point.closed),
        },
      ],
    }),
    [points, palette],
  );

  return (
    <ReactECharts
      option={option}
      theme="ud"
      notMerge
      style={{ height: '100%', width: '100%' }}
    />
  );
};

export default MonthlyTrendChart;
