import dayjs from 'dayjs';

const ONE_DAY_MS = 24 * 60 * 60 * 1000;

export interface AdaptiveTimeAxis {
  /** 刻度粒度：按天 / 按周 / 按月 */
  mode: 'day' | 'week' | 'month';
  /** ECharts time 轴最小刻度间隔（毫秒） */
  minInterval: number;
  /** ECharts time 轴最大刻度间隔（毫秒），不限制时为 undefined */
  maxInterval: number | undefined;
  /** 刻度文字格式：短跨度显示「月-日」，长跨度按月显示「年-月」 */
  formatter: (value: number) => string;
}

/**
 * 按数据整体跨度自适应 x 轴时间刻度：
 * - 跨度 ≤ 31 天：按天刻度（短跨度密）
 * - 31 < 跨度 ≤ 90 天：按周刻度
 * - 跨度 > 90 天：按月刻度（交给 ECharts 的月级别刻度，标签为「YYYY-MM」）
 */
export const buildAdaptiveTimeAxis = (
  min: number,
  max: number,
): AdaptiveTimeAxis => {
  const spanDays = Math.max(1, Math.ceil((max - min) / ONE_DAY_MS));

  if (spanDays > 90) {
    return {
      mode: 'month',
      minInterval: 28 * ONE_DAY_MS,
      maxInterval: undefined,
      formatter: (value: number) => dayjs(value).format('YYYY-MM'),
    };
  }

  if (spanDays > 31) {
    return {
      mode: 'week',
      minInterval: 6 * ONE_DAY_MS,
      maxInterval: 14 * ONE_DAY_MS,
      formatter: (value: number) => dayjs(value).format('MM-DD'),
    };
  }

  return {
    mode: 'day',
    minInterval: ONE_DAY_MS,
    maxInterval: 7 * ONE_DAY_MS,
    formatter: (value: number) => dayjs(value).format('MM-DD'),
  };
};
