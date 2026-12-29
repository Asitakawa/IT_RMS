import dayjs from 'dayjs';
import { HelpCircle, Plus, TriangleAlert } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { useDashboard } from '@client/src/hooks/use-demands';
import { useOnboardingTour } from '@client/src/hooks/use-onboarding-tour';
import { extractApiErrorMessage } from '@client/src/utils/api-error';
import { buildGreeting, formatCnDate } from '@client/src/utils/greeting';
import type { DashboardStats } from '@shared/api.interface';
import InProgressPanel from './InProgressPanel';
import StatCards from './StatCards';
import TodoList from './TodoList';
import RecentDemandList from './RecentDemandList';

/** 摘要只拼计数 >0 的动态项，全 0 给空态文案；stats 未到时返回 null */
const buildSummary = (stats: DashboardStats | undefined): string | null => {
  if (!stats) return null;
  const parts: string[] = [];
  if (stats.pendingMyApprovalCount > 0)
    parts.push(`${stats.pendingMyApprovalCount} 条待我审批`);
  if (stats.pendingMyAcceptanceCount > 0)
    parts.push(`${stats.pendingMyAcceptanceCount} 条待我验收`);
  if (stats.rejectedCount > 0)
    parts.push(`${stats.rejectedCount} 条被驳回需求待修改`);
  return parts.length > 0 ? `今天有 ${parts.join('、')}` : '今天没有需要你处理的事项';
};

const Dashboard = () => {
  const { data, isLoading, isError, error, refetch } = useDashboard();
  const { startTour } = useOnboardingTour();
  const summaryText: string | null = buildSummary(data?.stats);

  return (
    <div className="mx-auto w-full max-w-[1300px] px-6 py-10 rise">
      <header className="flex flex-wrap items-end justify-between gap-4 border-b border-border/60 pb-6">
        <div>
          <h1 className="text-5xl md:text-6xl font-bold tracking-tight">
            概览工作台
          </h1>
          <p className="mt-2 text-[13px] leading-5 text-muted-foreground">
            {isLoading ? (
              <Skeleton className="h-4 w-72 max-w-full" />
            ) : (
              <>
                {buildGreeting(data?.viewerName)}
                {summaryText !== null ? ' · ' : ''}
                {summaryText}
                <span className="tnum block whitespace-nowrap sm:inline">
                  <span className="hidden sm:inline"> · </span>{formatCnDate(dayjs())}
                </span>
              </>
            )}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="ghost"
            size="sm"
            onClick={startTour}
            aria-label="打开新手指引"
          >
            <HelpCircle className="size-4" aria-hidden="true" />
            新手指引
          </Button>
          <Button asChild className="hidden md:inline-flex">
            <Link to="/demands/new">
              <Plus className="size-4" aria-hidden="true" />
              提交需求
            </Link>
          </Button>
        </div>
      </header>

      <div className="mt-8 space-y-8">
        {isError ? (
          <Alert variant="destructive">
            <TriangleAlert aria-hidden="true" />
            <AlertTitle>概览数据加载失败</AlertTitle>
            <AlertDescription>
              <p>
                {extractApiErrorMessage(
                  error,
                  '无法获取统计数据与待办，请稍后重新加载',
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

        <div data-tour="in-progress">
          <InProgressPanel
            items={data?.inProgressDemands}
            total={data?.stats?.inProgressCount}
            isLoading={isLoading}
          />
        </div>

        <div data-tour="overview-stats">
          <StatCards stats={data?.stats} isLoading={isLoading} />
        </div>

        <div data-tour="my-todos">
          <TodoList todos={data?.todos} isLoading={isLoading} />
        </div>

        <div data-tour="recent-demands">
          <RecentDemandList
            demands={data?.recentDemands}
            isLoading={isLoading}
            isError={isError}
            onRetry={() => {
              void refetch();
            }}
          />
        </div>
      </div>
    </div>
  );
};

export default Dashboard;
