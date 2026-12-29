import { useMemo, useState } from 'react';
import ReactECharts from 'echarts-for-react';
import type { EChartsOption } from 'echarts';
import type { AnalyticsCategoryCount } from '@shared/api.interface';
import { getAnalyticsPalette } from './analytics-colors';
import type { AnalyticsPalette } from './analytics-colors';

interface CategoryChartProps {
  stats: AnalyticsCategoryCount[];
}

/** 分类分布：按需求数量降序的柱状图，分类名过长时倾斜截断 */
const CategoryChart = ({ stats }: CategoryChartProps) => {
  const [palette] = useState<AnalyticsPalette>(() => getAnalyticsPalette());

  const rows = useMemo<AnalyticsCategoryCount[]>(
    () =>
      [...stats].sort(
        (a: AnalyticsCategoryCount, b: AnalyticsCategoryCount) => b.count - a.count,
      ),
    [stats],
  );

  const option = useMemo<EChartsOption>(() => {
    const names = rows.map((row: AnalyticsCategoryCount) => row.name);
    return {
      backgroundColor: 'transparent',
      tooltip: {
        trigger: 'axis',
        confine: true,
        axisPointer: { type: 'shadow' },
        textStyle: { color: palette.textMuted },
      },
      grid: { left: 8, right: 24, top: 16, bottom: '24%', containLabel: true },
      xAxis: {
        type: 'category',
        data: names,
        boundaryGap: true,
        axisLine: { lineStyle: { color: palette.grid } },
        axisTick: { show: false },
        axisLabel: {
          color: palette.textMuted,
          interval: 'auto',
          hideOverlap: true,
          rotate: names.length > 4 ? 30 : 0,
          width: 80,
          overflow: 'truncate',
        },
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
          name: '需求数量',
          type: 'bar',
          barMaxWidth: 36,
          itemStyle: { color: palette.primary, borderRadius: [3, 3, 0, 0] },
          data: rows.map((row: AnalyticsCategoryCount) => row.count),
        },
      ],
    };
  }, [rows, palette]);

  return (
    <ReactECharts
      option={option}
      theme="ud"
      notMerge
      style={{ height: '100%', width: '100%' }}
    />
  );
};

export default CategoryChart;
