import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import dayjs from 'dayjs';
import { ArrowLeft, Lock, TriangleAlert } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { getViewerRole } from '@client/src/api/admin-config';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/components/ui/empty';
import { Skeleton } from '@/components/ui/skeleton';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import DateFilterButton from '@client/src/components/date-filter-button';
import {
  ANALYTICS_SCOPES,
  ANALYTICS_SCOPE_LABELS,
  DEMAND_PRIORITIES,
  DEMAND_PRIORITY_LABELS,
  DEMAND_STATUS_LABELS,
} from '@shared/api.interface';
import type {
  AnalyticsCategoryCount,
  AnalyticsDashboardQuery,
  AnalyticsDepartmentStat,
  AnalyticsMonthlyPoint,
  AnalyticsPriorityCount,
  AnalyticsRatingCount,
  AnalyticsScope,
  AnalyticsStatusCount,
  DemandPriority,
} from '@shared/api.interface';
import { useAnalyticsDashboard } from '@client/src/hooks/use-analytics';
import { extractApiErrorMessage } from '@client/src/utils/api-error';
import ChartCard from './ChartCard';
import DepartmentChart from './DepartmentChart';
import MonthlyTrendChart from './MonthlyTrendChart';
import RatingDistributionChart from './RatingDistributionChart';
import CategoryChart from './CategoryChart';
import RingPieChart from './RingPieChart';
import type { RingSlice } from './RingPieChart';
import { buildRankRamp, getAnalyticsPalette } from './analytics-colors';
import type { AnalyticsPalette } from './analytics-colors';

import { DispatchLab } from './DispatchPanel';
import { EffortBoard } from './EffortBoard';

const PageSkeleton = () => (
  <div className="mx-auto grid w-full max-w-[1300px] gap-5 py-8 md:grid-cols-2">
    <Skeleton className="h-16 md:col-span-2" />
    <Skeleton className="h-80" />
    <Skeleton className="h-80" />
  </div>
);

type RangePreset = '30d' | '90d' | 'ytd' | 'custom';

const RANGE_OPTIONS: { value: RangePreset; label: string }[] = [
  { value: '30d', label: '近30天' },
  { value: '90d', label: '近90天' },
  { value: 'ytd', label: '今年' },
  { value: 'custom', label: '自定义' },
];

const AnalyticsContent = () => {
  const [range, setRange] = useState<RangePreset>('90d');
  const [scope, setScope] = useState<AnalyticsScope>('all');
  const [tab, setTab] = useState('工时与负荷');
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState('');

  const query = useMemo<AnalyticsDashboardQuery>(() => {
    const today = dayjs(new Date(Date.now() + 8 * 3600_000).toISOString().slice(0, 10));
    const base: AnalyticsDashboardQuery = { scope };
    if (range === '30d') {
      return {
        ...base,
        from: today.subtract(29, 'day').format('YYYY-MM-DD'),
        to: today.format('YYYY-MM-DD'),
      };
    }
    if (range === 'ytd') {
      return {
        ...base,
        from: today.startOf('year').format('YYYY-MM-DD'),
        to: today.format('YYYY-MM-DD'),
      };
    }
    if (range === 'custom') {
      return {
        ...base,
        from: customFrom || undefined,
        to: customTo || undefined,
      };
    }
    return {
      ...base,
      from: today.subtract(89, 'day').format('YYYY-MM-DD'),
      to: today.format('YYYY-MM-DD'),
    };
  }, [range, customFrom, customTo, scope]);

  const { data, isLoading, isError, error, refetch } = useAnalyticsDashboard(query);
  const [palette] = useState<AnalyticsPalette>(() => getAnalyticsPalette());

  const departmentStats: AnalyticsDepartmentStat[] = data?.departmentStats ?? [];
  const monthlyPoints: AnalyticsMonthlyPoint[] = data?.monthlyTrend ?? [];
  const ratingDistribution: AnalyticsRatingCount[] = data?.ratingDistribution ?? [];
  const categoryStats: AnalyticsCategoryCount[] = data?.categoryStats ?? [];

  const statusSlices = useMemo<RingSlice[]>(() => {
    const sorted = [...(data?.statusStats ?? [])].sort(
      (a: AnalyticsStatusCount, b: AnalyticsStatusCount) => b.count - a.count,
    );
    const ramp = buildRankRamp(palette, sorted.length);
    return sorted.map((item: AnalyticsStatusCount, index: number) => ({
      name: DEMAND_STATUS_LABELS[item.status],
      value: item.count,
      color: ramp[index],
    }));
  }, [data?.statusStats, palette]);

  const prioritySlices = useMemo<RingSlice[]>(() => {
    const counts = new Map<DemandPriority, number>();
    (data?.priorityStats ?? []).forEach((item: AnalyticsPriorityCount) => {
      counts.set(item.priority, item.count);
    });
    const colors: Record<DemandPriority, string> = {
      urgent: palette.destructive,
      medium: palette.primary,
      low: palette.gray2,
    };
    return DEMAND_PRIORITIES.map((priority: DemandPriority) => ({
      name: DEMAND_PRIORITY_LABELS[priority],
      value: counts.get(priority) ?? 0,
      color: colors[priority],
    }));
  }, [data?.priorityStats, palette]);

  const isSlicesEmpty = (slices: RingSlice[]): boolean =>
    slices.every((slice: RingSlice) => slice.value === 0);

  return (
    <div className="rise mx-auto w-full min-w-0 max-w-[1300px] space-y-5 px-4 py-6 md:px-6 md:py-10">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-5xl font-bold tracking-tight md:text-6xl">数据分析</h1>
        <div
          className="flex max-w-full flex-wrap gap-1 rounded-lg border border-border bg-card p-1 shadow-xs"
          role="group"
          aria-label="分析视图"
        >
          {['工时与负荷', '派单试算', '需求分布'].map((label) => (
            <Button
              key={label}
              size="sm"
              variant={tab === label ? 'default' : 'ghost'}
              aria-pressed={tab === label}
              className="px-2 text-xs sm:px-3 sm:text-sm"
              onClick={() => setTab(label)}
            >
              {label}
            </Button>
          ))}
        </div>
      </header>
      {tab === '派单试算' ? (
        <DispatchLab />
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <ToggleGroup
              type="single"
              spacing={1}
              className="max-w-full flex-wrap rounded-lg border bg-card p-1"
              value={scope}
              onValueChange={(value: string) => {
                if (value) setScope(value as AnalyticsScope);
              }}
              aria-label="数据范围"
            >
              {ANALYTICS_SCOPES.map((option: AnalyticsScope) => (
                <ToggleGroupItem
                  key={option}
                  value={option}
                  className="h-7 rounded-md px-2 text-[13px] text-muted-foreground data-[state=on]:bg-primary/10 data-[state=on]:font-semibold data-[state=on]:text-violet sm:px-3"
                >
                  {ANALYTICS_SCOPE_LABELS[option]}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
            <ToggleGroup
              type="single"
              spacing={1}
              className="max-w-full flex-wrap rounded-lg border bg-card p-1"
              value={range}
              onValueChange={(value: string) => {
                if (value) setRange(value as RangePreset);
              }}
              aria-label="统计时间范围"
            >
              {RANGE_OPTIONS.map((option) => (
                <ToggleGroupItem
                  key={option.value}
                  value={option.value}
                  className="h-7 rounded-md px-2 text-[13px] text-muted-foreground data-[state=on]:bg-primary/10 data-[state=on]:font-semibold data-[state=on]:text-violet sm:px-3"
                >
                  {option.label}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
            {range === 'custom' ? (
              <>
                <DateFilterButton
                  label="统计起始日"
                  value={customFrom}
                  placeholder="起始日期"
                  onChange={setCustomFrom}
                />
                <DateFilterButton
                  label="统计截止日"
                  value={customTo}
                  placeholder="截止日期"
                  onChange={setCustomTo}
                />
              </>
            ) : null}
          </div>
          {isError ? (
            <Alert variant="destructive">
              <TriangleAlert aria-hidden="true" />
              <AlertTitle>看板数据加载失败</AlertTitle>
              <AlertDescription>
                <p>{extractApiErrorMessage(error, '无法获取统计数据，请稍后重新加载')}</p>
                <Button
                  variant="outline"
                  size="sm"
                  className="mt-1"
                  onClick={() => {
                    void refetch();
                  }}
                >
                  重新加载
                </Button>
              </AlertDescription>
            </Alert>
          ) : null}

          {isLoading ? (
            <PageSkeleton />
          ) : data && !isError ? (
            tab === '工时与负荷' ? (
              <EffortBoard
                key={scope + data.effort.from + data.effort.to}
                data={data.effort}
                mine={scope === 'mine'}
                onTrial={() => setTab('派单试算')}
              />
            ) : (
              <div className="space-y-5">
                <Card className="flex flex-col gap-3 p-5">
                  <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
                    {[
                      ['区间新增', data.kpi.totalDemands],
                      ['区间验收', data.kpi.closedDemands],
                      ['新增中已评分', data.kpi.ratedCount],
                      ['平均满意度', data.kpi.averageRating ?? '—'],
                    ].map(([label, value]) => (
                      <div key={label}>
                        <p className="text-sm text-muted-foreground">{label}</p>
                        <p className="tnum mt-1 text-2xl font-semibold">{value}</p>
                      </div>
                    ))}
                  </div>
                  <p className="text-xs text-muted-foreground">
                    验收按最终验收日统计。部门、分类、状态、优先级和评分以区间内新增的需求为准。
                  </p>
                </Card>
                <div className="grid gap-5 xl:grid-cols-2">
                  <ChartCard
                    title="部门需求数量"
                    isEmpty={departmentStats.length === 0}
                    emptyText="暂无部门需求数据"
                  >
                    <DepartmentChart stats={departmentStats} />
                  </ChartCard>

                  <ChartCard
                    title="月度新增与验收"
                    isEmpty={monthlyPoints.length === 0}
                    emptyText="暂无月度趋势数据"
                  >
                    <MonthlyTrendChart points={monthlyPoints} />
                  </ChartCard>

                  <ChartCard
                    title="满意度分布"
                    isEmpty={!data.kpi.ratedCount}
                    emptyText="暂无评分数据"
                    className="xl:col-span-2"
                  >
                    <RatingDistributionChart distribution={ratingDistribution} />
                  </ChartCard>

                  <ChartCard
                    title="状态分布"
                    isEmpty={isSlicesEmpty(statusSlices)}
                    emptyText="暂无状态分布数据"
                  >
                    <RingPieChart slices={statusSlices} />
                  </ChartCard>

                  <ChartCard
                    title="优先级分布"
                    isEmpty={isSlicesEmpty(prioritySlices)}
                    emptyText="暂无优先级分布数据"
                  >
                    <RingPieChart slices={prioritySlices} />
                  </ChartCard>

                  <ChartCard
                    title="分类分布"
                    isEmpty={categoryStats.length === 0}
                    emptyText="暂无分类分布数据"
                    className="xl:col-span-2"
                  >
                    <CategoryChart stats={categoryStats} />
                  </ChartCard>
                </div>
              </div>
            )
          ) : null}
        </>
      )}
    </div>
  );
};

/** 数据分析：仅管理员与超级管理员可见（门禁由服务端下发，与后台管理页同源） */
const Analytics = () => {
  const { data: viewerRole, isLoading } = useQuery({
    queryKey: ['admin-viewer-role'],
    queryFn: getViewerRole,
  });

  if (isLoading) {
    return <PageSkeleton />;
  }

  const canView: boolean = viewerRole?.isAdmin ?? false;

  if (!canView) {
    return (
      <div className="mx-auto w-full max-w-[1300px] px-6 py-10 rise">
        <header className="flex flex-wrap items-end justify-between gap-4 border-b border-border/60 pb-6">
          <div>
            <h1 className="text-5xl font-bold tracking-tight md:text-6xl">数据分析</h1>
          </div>
        </header>
        <Card className="mt-8">
          <Empty className="py-16">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <Lock className="size-6" aria-hidden="true" />
              </EmptyMedia>
              <EmptyTitle>无访问权限</EmptyTitle>
              <EmptyDescription>需要管理员角色，请在角色面板申请</EmptyDescription>
            </EmptyHeader>
            <EmptyContent>
              <Button asChild variant="outline">
                <Link to="/">
                  <ArrowLeft className="size-4" aria-hidden="true" />
                  返回工作台
                </Link>
              </Button>
            </EmptyContent>
          </Empty>
        </Card>
      </div>
    );
  }

  return <AnalyticsContent />;
};

export default Analytics;
