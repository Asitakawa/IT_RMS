import { useMemo, useState } from 'react';
import ReactECharts from 'echarts-for-react';
import type { EChartsOption } from 'echarts';
import type { AnalyticsRatingCount } from '@shared/api.interface';
import { getAnalyticsPalette } from './analytics-colors';
import type { AnalyticsPalette } from './analytics-colors';

interface RatingDistributionChartProps {
  distribution: AnalyticsRatingCount[];
}

const RATING_SCORES: number[] = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];

/** 满意度分布：1-10 固定档位柱状图，无评分的档位按 0 渲染 */
const RatingDistributionChart = ({
  distribution,
}: RatingDistributionChartProps) => {
  const [palette] = useState<AnalyticsPalette>(() => getAnalyticsPalette());

  const option = useMemo<EChartsOption>(() => {
    const counts = new Map<number, number>();
    distribution.forEach((item: AnalyticsRatingCount) => {
      counts.set(item.score, item.count);
    });
    return {
      backgroundColor: 'transparent',
      tooltip: {
        trigger: 'axis',
        axisPointer: { type: 'shadow' },
        textStyle: { color: palette.textMuted },
      },
      grid: { left: 8, right: 24, top: 16, bottom: '18%', containLabel: true },
      xAxis: {
        type: 'category',
        data: RATING_SCORES.map((score: number) => `${score} 分`),
        boundaryGap: true,
        axisLine: { lineStyle: { color: palette.grid } },
        axisTick: { show: false },
        axisLabel: { color: palette.textMuted, interval: 0 },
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
          name: '评分数',
          type: 'bar',
          barMaxWidth: 36,
          itemStyle: { color: palette.primary, borderRadius: [3, 3, 0, 0] },
          data: RATING_SCORES.map(
            (score: number) => counts.get(score) ?? 0,
          ),
        },
      ],
    };
  }, [distribution, palette]);

  return (
    <ReactECharts
      option={option}
      theme="ud"
      notMerge
      style={{ height: '100%', width: '100%' }}
    />
  );
};

export default RatingDistributionChart;
