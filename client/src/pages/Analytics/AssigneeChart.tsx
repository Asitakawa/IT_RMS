import { useMemo, useState } from 'react';
import ReactECharts from 'echarts-for-react';
import type { EChartsOption } from 'echarts';
import type { AnalyticsAssigneeStat } from '@shared/api.interface';
import { getAnalyticsPalette } from './analytics-colors';
import type { AnalyticsPalette } from './analytics-colors';

interface AssigneeChartProps {
  stats: AnalyticsAssigneeStat[];
}

/** 执行人任务量化：横向堆叠条形图，按任务总数降序，最大者置顶 */
const AssigneeChart = ({ stats }: AssigneeChartProps) => {
  const [palette] = useState<AnalyticsPalette>(() => getAnalyticsPalette());

  const rows = useMemo<AnalyticsAssigneeStat[]>(
    () =>
      [...stats].sort(
        (a: AnalyticsAssigneeStat, b: AnalyticsAssigneeStat) => b.total - a.total,
      ),
    [stats],
  );

  const option = useMemo<EChartsOption>(
    () => ({
      backgroundColor: 'transparent',
      tooltip: {
        trigger: 'axis',
        axisPointer: { type: 'shadow' },
        textStyle: { color: palette.textMuted },
      },
      legend: {
        bottom: 0,
        icon: 'roundRect',
        itemWidth: 10,
        itemHeight: 10,
        textStyle: { color: palette.textMuted, fontSize: 12 },
      },
      grid: { left: 8, right: 24, top: 16, bottom: '18%', containLabel: true },
      xAxis: {
        type: 'value',
        minInterval: 1,
        axisLine: { show: false },
        axisTick: { show: false },
        axisLabel: { color: palette.textMuted },
        splitLine: { lineStyle: { color: palette.grid, type: 'dashed' } },
      },
      yAxis: {
        type: 'category',
        inverse: true,
        data: rows.map((row: AnalyticsAssigneeStat) => row.assigneeName),
        axisTick: { show: false },
        axisLine: { show: false },
        axisLabel: {
          color: palette.textMuted,
          width: 120,
          overflow: 'truncate',
        },
      },
      series: [
        {
          name: '待开始',
          type: 'bar',
          stack: 'total',
          barMaxWidth: 18,
          itemStyle: { color: palette.gray3 },
          data: rows.map((row: AnalyticsAssigneeStat) => row.pending),
        },
        {
          name: '进行中',
          type: 'bar',
          stack: 'total',
          barMaxWidth: 18,
          itemStyle: { color: palette.gray1 },
          data: rows.map((row: AnalyticsAssigneeStat) => row.inProgress),
        },
        {
          name: '已完成',
          type: 'bar',
          stack: 'total',
          barMaxWidth: 18,
          itemStyle: { color: palette.primary, borderRadius: [3, 3, 0, 0] },
          data: rows.map((row: AnalyticsAssigneeStat) => row.done),
        },
      ],
    }),
    [rows, palette],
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

export default AssigneeChart;
