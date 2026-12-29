import { useMemo, useState } from 'react';
import ReactECharts from 'echarts-for-react';
import type { EChartsOption } from 'echarts';
import type { AnalyticsDepartmentStat } from '@shared/api.interface';
import { getAnalyticsPalette } from './analytics-colors';
import type { AnalyticsPalette } from './analytics-colors';

interface DepartmentChartProps {
  stats: AnalyticsDepartmentStat[];
}

/** 部门需求数量：堆叠柱状图，流转中 / 驳回 / 已取消 / 已完结 */
const DepartmentChart = ({ stats }: DepartmentChartProps) => {
  const [palette] = useState<AnalyticsPalette>(() => getAnalyticsPalette());

  const rows = useMemo<AnalyticsDepartmentStat[]>(
    () =>
      [...stats].sort(
        (a: AnalyticsDepartmentStat, b: AnalyticsDepartmentStat) =>
          b.total - a.total,
      ),
    [stats],
  );

  const option = useMemo<EChartsOption>(() => {
    const departments = rows.map(
      (row: AnalyticsDepartmentStat) => row.department,
    );
    return {
      backgroundColor: 'transparent',
      tooltip: {
        trigger: 'axis',
        confine: true,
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
      grid: { left: 8, right: 24, top: 16, bottom: '22%', containLabel: true },
      xAxis: {
        type: 'category',
        data: departments,
        boundaryGap: true,
        axisLine: { lineStyle: { color: palette.grid } },
        axisTick: { show: false },
        axisLabel: {
          color: palette.textMuted,
          interval: 'auto',
          hideOverlap: true,
          rotate: departments.length > 5 ? 30 : 0,
          width: 88,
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
          name: '流转中',
          type: 'bar',
          stack: 'dept',
          barMaxWidth: 32,
          itemStyle: { color: palette.primary },
          data: rows.map((row: AnalyticsDepartmentStat) => row.active),
        },
        {
          name: '驳回',
          type: 'bar',
          stack: 'dept',
          barMaxWidth: 32,
          itemStyle: { color: palette.destructive },
          data: rows.map((row: AnalyticsDepartmentStat) => row.rejected),
        },
        {
          name: '已取消',
          type: 'bar',
          stack: 'dept',
          barMaxWidth: 32,
          itemStyle: { color: palette.gray2 },
          data: rows.map((row: AnalyticsDepartmentStat) => row.cancelled),
        },
        {
          name: '已完结',
          type: 'bar',
          stack: 'dept',
          barMaxWidth: 32,
          itemStyle: { color: palette.gray1, borderRadius: [3, 3, 0, 0] },
          data: rows.map((row: AnalyticsDepartmentStat) => row.closed),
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

export default DepartmentChart;
