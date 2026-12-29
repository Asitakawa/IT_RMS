import { useMemo, useState } from 'react';
import ReactECharts from 'echarts-for-react';
import type { EChartsOption } from 'echarts';
import type { TopLevelFormatterParams } from 'echarts/types/dist/shared';
import { getAnalyticsPalette } from './analytics-colors';
import type { AnalyticsPalette } from './analytics-colors';

export interface RingSlice {
  name: string;
  value: number;
  color: string;
}

interface RingPieChartProps {
  slices: RingSlice[];
  /** tooltip 数值单位 */
  unit?: string;
}

/** 环形分布图：标签关闭（用 legend + tooltip 表达），数值单位为「个」 */
const RingPieChart = ({ slices, unit = '个' }: RingPieChartProps) => {
  const [palette] = useState<AnalyticsPalette>(() => getAnalyticsPalette());

  const option = useMemo<EChartsOption>(
    () => ({
      backgroundColor: 'transparent',
      color: slices.map((slice: RingSlice) => slice.color),
      tooltip: {
        trigger: 'item',
        textStyle: { color: palette.textMuted },
        formatter: (params: TopLevelFormatterParams): string => {
          const list = Array.isArray(params) ? params : [params];
          const first = list[0];
          if (!first) return '';
          const value = Number(first.value);
          const total = slices.reduce(
            (sum: number, slice: RingSlice) => sum + slice.value,
            0,
          );
          const percentText =
            total > 0 ? `（${((value / total) * 100).toFixed(1)}%）` : '';
          return `${first.name}<br/>${value} ${unit}${percentText}`;
        },
      },
      legend: {
        type: 'scroll',
        bottom: 0,
        icon: 'circle',
        itemWidth: 8,
        itemHeight: 8,
        textStyle: { color: palette.textMuted, fontSize: 12 },
      },
      series: [
        {
          type: 'pie',
          radius: ['44%', '66%'],
          center: ['50%', '42%'],
          avoidLabelOverlap: true,
          label: { show: false },
          emphasis: { label: { show: false } },
          data: slices.map((slice: RingSlice) => ({
            name: slice.name,
            value: slice.value,
          })),
        },
      ],
    }),
    [slices, palette, unit],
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

export default RingPieChart;
