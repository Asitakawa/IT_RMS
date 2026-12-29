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
import {
  ToggleGroup,
  ToggleGroupItem,
} from '@/components/ui/toggle-group';
import DateFilterButton from '@client/src/components/date-filter-button';
import {
  ANALYTICS_SCOPES,
  ANALYTICS_SCOPE_LABELS,
  DEMAND_PRIORITIES,
  DEMAND_PRIORITY_LABELS,
  DEMAND_STATUS_LABELS,
} from '@shared/api.interface';
import type {
  AnalyticsAssigneeStat,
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
import KpiCards from './KpiCards';
import ChartCard from './ChartCard';
import AssigneeChart from './AssigneeChart';
import DepartmentChart from './DepartmentChart';
import MonthlyTrendChart from './MonthlyTrendChart';
import RatingDistributionChart from './RatingDistributionChart';
import CategoryChart from './CategoryChart';
import RingPieChart from './RingPieChart';
import type { RingSlice } from './RingPieChart';
import AssigneeTable from './AssigneeTable';
import { buildRankRamp, getAnalyticsPalette } from './analytics-colors';
import type { AnalyticsPalette } from './analytics-colors';

/** 页面骨架：标题区 + KPI 卡（含累计工时宽卡）+ 图表卡，与最终布局同构 */
const PageSkeleton = () => (
  <div className="mx-auto w-full max-w-[1300px] px-6 py-10">
    <Skeleton className="h-14 w-64" />
    <Skeleton className="mt-4 h-5 w-full max-w-md" />
    <div className="mt-8 grid grid-cols-2 gap-6 lg:grid-cols-3 xl:grid-cols-6">
      {Array.from({ length: 6 }).map((_, index: number) => (
        <Card
          key={index}
          className={
            index === 3
              ? 'bg-card col-span-2 p-5 md:p-6'
              : 'bg-card p-5 md:p-6'
          }
        >
          <Skeleton className="h-4 w-24" />
          <Skeleton className="mt-4 h-9 w-16" />
          <Skeleton className="mt-3 h-3 w-28" />
        </Card>
      ))}
    </div>
    <div className="mt-8 grid gap-6 lg:grid-cols-2">
      {Array.from({ length: 3 }).map((_, index: number) => (
        <Card key={index} className="p-5 md:p-6">
          <Skeleton className="h-5 w-32" />
          <Skeleton className="mt-4 h-[320px] w-full rounded-sm" />
        </Card>
      ))}
    </div>
  </div>
);

const ChartsSkeleton = () => (
  <div className="grid gap-6 lg:grid-cols-2">
    {Array.from({ length: 7 }).map((_, index: number) => (
      <Card
        key={index}
        className={
          index === 0 || index === 3 || index === 6
            ? 'p-5 md:p-6 lg:col-span-2'
            : 'p-5 md:p-6'
        }
      >
        <Skeleton className="h-5 w-32" />
        <Skeleton className="mt-4 h-[320px] w-full rounded-sm" />
      </Card>
    ))}
  </div>
);

const TableSkeleton = () => (
  <Card className="p-5 md:p-6">
    <Skeleton className="h-5 w-32" />
    <div className="mt-4 space-y-3">
      {Array.from({ length: 5 }).map((_, index: number) => (
        <Skeleton key={index} className="h-10 w-full rounded-sm" />
      ))}
    </div>
  </Card>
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
  const [scope, setScope] = useState<AnalyticsScope>('mine');
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState('');

  const query = useMemo<AnalyticsDashboardQuery>(() => {
    const today = dayjs();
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

  const assigneeStats: AnalyticsAssigneeStat[] = data?.assigneeStats ?? [];
  const departmentStats: AnalyticsDepartmentStat[] = data?.departmentStats ?? [];
  const monthlyPoints: AnalyticsMonthlyPoint[] = data?.monthlyTrend ?? [];
  const ratingDistribution: AnalyticsRatingCount[] =
    data?.ratingDistribution ?? [];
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

  const assigneeHeight = Math.max(320, assigneeStats.length * 34 + 96);

  return (
    <div className="mx-auto w-full max-w-[1300px] px-6 py-10 rise">
      <header className="flex flex-wrap items-end justify-between gap-4 border-b border-border/60 pb-6">
        <div>
          <h1 className="text-5xl font-bold tracking-tight md:text-6xl">
            数据分析
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <ToggleGroup
            type="single"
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
                className="text-[13px]"
              >
                {ANALYTICS_SCOPE_LABELS[option]}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
          <ToggleGroup
            type="single"
            value={range}
            onValueChange={(value: string) => {
              if (value) setRange(value as RangePreset);
            }}
            aria-label="统计时间范围"
          >
            {RANGE_OPTIONS.map((option) => (
              <ToggleGroupItem key={option.value} value={option.value} className="text-[13px]">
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
      </header>

      <div className="mt-8 space-y-8">
        {isError ? (
          <Alert variant="destructive">
            <TriangleAlert aria-hidden="true" />
            <AlertTitle>看板数据加载失败</AlertTitle>
            <AlertDescription>
              <p>
                {extractApiErrorMessage(
                  error,
                  '无法获取统计数据，请稍后重新加载',
                )}
              </p>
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

        <KpiCards kpi={data?.kpi} isLoading={isLoading} />

        {isLoading ? (
          <ChartsSkeleton />
        ) : (
          <div className="grid gap-6 lg:grid-cols-2">
            <ChartCard
              title="执行人任务量化"
              isEmpty={assigneeStats.length === 0}
              emptyText="暂无执行任务数据"
              height={assigneeHeight}
              className="lg:col-span-2"
            >
              <AssigneeChart stats={assigneeStats} />
            </ChartCard>

            <ChartCard
              title="部门需求数量"
              isEmpty={departmentStats.length === 0}
              emptyText="暂无部门需求数据"
            >
              <DepartmentChart stats={departmentStats} />
            </ChartCard>

            <ChartCard
              title="月度趋势"
              isEmpty={monthlyPoints.length === 0}
              emptyText="暂无月度趋势数据"
            >
              <MonthlyTrendChart points={monthlyPoints} />
            </ChartCard>

            <ChartCard
              title="满意度分布"
              isEmpty={ratingDistribution.length === 0}
              emptyText="暂无评分数据"
              className="lg:col-span-2"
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
              className="lg:col-span-2"
            >
              <CategoryChart stats={categoryStats} />
            </ChartCard>
          </div>
        )}

        {isLoading ? (
          <TableSkeleton />
        ) : (
          <AssigneeTable stats={assigneeStats} isLoading={false} />
        )}
      </div>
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
            <h1 className="text-5xl font-bold tracking-tight md:text-6xl">
              数据分析
            </h1>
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
