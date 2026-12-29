import { useQuery } from '@tanstack/react-query';
import { getAnalyticsDashboard } from '@client/src/api/analytics';
import type {
  AnalyticsDashboardQuery,
  AnalyticsDashboardResult,
} from '@shared/api.interface';

/** 数据分析看板：KPI、执行人 / 部门 / 状态 / 优先级 / 趋势 / 分类统计（按 from/to 时间窗 + scope 数据范围） */
export function useAnalyticsDashboard(query: AnalyticsDashboardQuery) {
  return useQuery<AnalyticsDashboardResult>({
    queryKey: ['analytics-dashboard', query],
    queryFn: () => getAnalyticsDashboard(query),
    refetchOnWindowFocus: 'always',
    refetchOnMount: 'always',
    refetchInterval: 60_000,
    retry: 1,
  });
}
