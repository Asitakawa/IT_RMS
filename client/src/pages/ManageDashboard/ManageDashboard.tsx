import dayjs from 'dayjs';
import {
  ArrowRight,
  BadgeCheck,
  CheckCircle2,
  ClipboardCheck,
  ClipboardList,
  CirclePause,
  Hammer,
  Inbox,
  Link2,
  TriangleAlert,
  type LucideIcon,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { UserDisplay } from '@client/src/components/business-ui/user-display/user-display';
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/components/ui/empty';
import { Skeleton } from '@/components/ui/skeleton';
import { StatusTag } from '@client/src/components/demand-tags';
import { useAnalyticsDashboard } from '@client/src/hooks/use-analytics';
import {
  useDashboard,
  usePoolCounts,
  useCommitteeFocus,
} from '@client/src/hooks/use-demands';
import { extractApiErrorMessage } from '@client/src/utils/api-error';
import { buildGreeting, formatCnDate } from '@client/src/utils/greeting';
import type {
  AnalyticsDashboardResult,
  AnalyticsMonthlyPoint,
  CommitteeFocusItem,
  PoolCountsResult,
} from '@shared/api.interface';

interface KpiItem {
  key: string;
  label: string;
  to: string;
  icon: LucideIcon;
  value: string;
  /** 卡底动态小字（真实数据，非解释性文案） */
  hint: string;
}

const businessToday = () => dayjs(new Date(Date.now() + 8 * 3600_000).toISOString().slice(0, 10));

const buildKpiItems = (
  result: AnalyticsDashboardResult | undefined,
  pools: PoolCountsResult | undefined,
  focusEvaluating: CommitteeFocusItem[] | undefined,
): KpiItem[] => {
  const currentMonth: string = businessToday().format('YYYY-MM');
  const lastMonth: string = businessToday().subtract(1, 'month').format('YYYY-MM');
  const monthlyTrend: AnalyticsMonthlyPoint[] = result?.monthlyTrend ?? [];
  const monthClosed: number =
    monthlyTrend.find((point: AnalyticsMonthlyPoint) => point.month === currentMonth)?.closed ?? 0;
  const lastMonthClosed: number =
    monthlyTrend.find((point: AnalyticsMonthlyPoint) => point.month === lastMonth)?.closed ?? 0;

  const evaluatingList: CommitteeFocusItem[] = focusEvaluating ?? [];
  let evaluatingHint = '暂无评估中需求';
  if (evaluatingList.length > 0) {
    const earliest: string = [...evaluatingList]
      .map((item: CommitteeFocusItem) => item.createdAt)
      .sort()[0];
    const days: number = dayjs().diff(dayjs(earliest), 'day');
    evaluatingHint = days <= 0 ? '最早今天提交' : `最早提交 ${days} 天前`;
  }

  return [
    {
      key: 'totalDemands',
      label: '近 90 天新增',
      to: '/manage/demands',
      icon: ClipboardList,
      value: String(monthlyTrend.reduce((total, point) => total + point.created, 0)),
      hint: `本月新增 ${monthlyTrend.find(point => point.month === currentMonth)?.created ?? 0}`,
    },
    {
      key: 'evaluatingPool',
      label: '评估池',
      to: '/manage/evaluating',
      icon: ClipboardCheck,
      value: pools ? String(pools.evaluating) : '—',
      hint: evaluatingHint,
    },
    {
      key: 'executingPool',
      label: '执行池',
      to: '/manage/executing',
      icon: Hammer,
      value: pools ? String(pools.executing + pools.pendingAcceptance) : '—',
      hint: pools ? `执行中 ${pools.executing} · 待验收 ${pools.pendingAcceptance}` : '暂未获取池数据',
    },
    {
      key: 'monthClosed',
      label: '本月完结',
      to: '/manage/demands?status=closed',
      icon: CheckCircle2,
      value: String(monthClosed),
      hint: `上月完结 ${lastMonthClosed}`,
    },
  ];
};

const KpiCards = ({
  result,
  pools,
  focusEvaluating,
  isLoading,
}: {
  result: AnalyticsDashboardResult | undefined;
  pools: PoolCountsResult | undefined;
  focusEvaluating: CommitteeFocusItem[] | undefined;
  isLoading: boolean;
}) => {
  const items: KpiItem[] = buildKpiItems(result, pools, focusEvaluating);

  return (
    <section className="space-y-4">
      <div>
        <h2 className="text-lg font-semibold leading-6">全局指标</h2>
      </div>
      <div data-ai-section-type="card-stat" className="grid grid-cols-2 gap-6 xl:grid-cols-4">
        {items.map((item) =>
          isLoading ? (
            <Card key={item.key} className="bg-card p-5">
              <div className="space-y-2.5">
                <Skeleton className="h-4 w-20" />
                <Skeleton className="h-9 w-16" />
                <Skeleton className="h-3.5 w-24" />
              </div>
            </Card>
          ) : (
            <Link
              key={item.key}
              to={item.to}
              aria-label={`查看${item.label}明细列表`}
              className="block rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-violet"
            >
              <Card className="h-full bg-card p-5">
                <div className="flex items-start justify-between gap-3">
                  <p className="text-[13px] leading-4 text-muted-foreground">
                    {item.label}
                  </p>
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-sm bg-primary/10 text-violet">
                    <item.icon className="size-5" aria-hidden="true" />
                  </span>
                </div>
                <p className="mt-2 text-3xl font-bold leading-9 tnum text-foreground">
                  {item.value}
                </p>
                <p className="mt-1.5 text-[12px] leading-4 text-muted-foreground">
                  {item.hint}
                </p>
              </Card>
            </Link>
          ),
        )}
      </div>
    </section>
  );
};

interface FocusCardProps {
  title: string;
  icon: LucideIcon;
  items: CommitteeFocusItem[] | undefined;
  isLoading: boolean;
  showHoldDetail: boolean;
  emptyText: string;
  /** 空态引导文案 */
  emptyDescription: string;
  to: string;
}

const FocusRow = ({
  item,
  showHoldDetail,
}: {
  item: CommitteeFocusItem;
  showHoldDetail: boolean;
}) => {
  const hasContact: boolean = Boolean(item.onHoldContactId);

  return (
    <li className="rounded-sm px-3 py-2.5 transition-colors hover:bg-muted">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className="tnum shrink-0 text-[12px] text-muted-foreground">
          {item.demandNo}
        </span>
        <Link
          to={`/manage/demands/${item.demandId}`}
          className="min-w-0 flex-1 truncate text-[13px] font-medium text-foreground transition-colors hover:text-violet hover:underline"
        >
          {item.title}
        </Link>
        <StatusTag status={item.status} />
        <span className="tnum text-[12px] text-muted-foreground">
          {dayjs(item.createdAt).format('YYYY-MM-DD')}
        </span>
      </div>
      <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-muted-foreground">
        <span className="truncate">{item.department}</span>
        {showHoldDetail ? (
          <>
            <span className="inline-flex min-w-0 items-center gap-1">
              <Link2 className="size-3.5 shrink-0" aria-hidden="true" />
              <span className="truncate">
                挂起原因：{item.onHoldReason ?? '未填写'}
              </span>
            </span>
            <span className="inline-flex items-center gap-1">
              对接人：
              {hasContact ? (
                <UserDisplay userId={item.onHoldContactId as string} size="small" />
              ) : (
                <span>未指定</span>
              )}
            </span>
          </>
        ) : null}
      </div>
    </li>
  );
};

const FocusCard = ({
  title,
  icon: Icon,
  items,
  isLoading,
  showHoldDetail,
  emptyText,
  emptyDescription,
  to,
}: FocusCardProps) => {
  const list: CommitteeFocusItem[] = items ?? [];

  return (
    <Card className="flex h-full flex-col">
      <CardHeader className="flex-row items-start justify-between space-y-0 p-6 pb-4">
        <div className="flex items-start gap-3">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-sm bg-primary/10 text-violet">
            <Icon className="size-5" aria-hidden="true" />
          </span>
          <div>
            <h3 className="text-lg font-semibold leading-6">{title}</h3>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-3">
          {list.length > 0 ? (
            <span className="tnum text-[12px] text-muted-foreground">
              共 {list.length} 项
            </span>
          ) : null}
          <Link
            to={to}
            className="inline-flex items-center gap-1 text-[13px] font-medium text-violet transition-colors hover:underline"
          >
            查看全部
            <ArrowRight className="size-3.5" aria-hidden="true" />
          </Link>
        </div>
      </CardHeader>
      <CardContent className="flex-1 p-6 pt-0">
        {isLoading ? (
          <div className="space-y-2">
            {[0, 1, 2, 3].map((index) => (
              <div key={index} className="space-y-2 rounded-sm px-3 py-2.5">
                <div className="flex items-center gap-2">
                  <Skeleton className="h-3 w-24" />
                  <Skeleton className="h-4 flex-1" />
                  <Skeleton className="h-4 w-14" />
                </div>
                <Skeleton className="h-3 w-2/3" />
              </div>
            ))}
          </div>
        ) : list.length === 0 ? (
          <Empty className="rounded-lg border border-dashed border-border/60 py-6">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <Icon className="size-5" aria-hidden="true" />
              </EmptyMedia>
              <EmptyTitle>{emptyText}</EmptyTitle>
              <EmptyDescription>{emptyDescription}</EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : (
          <ul className="space-y-1">
            {list.map((item) => (
              <FocusRow
                key={item.demandId}
                item={item}
                showHoldDetail={showHoldDetail}
              />
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
};

const ManageDashboard = () => {
  const today = businessToday();
  const pools = usePoolCounts();
  // 保留概览的近 90 天及上月对比，流程池总量独立于所选工时窗口。
  const analytics = useAnalyticsDashboard({
    from: today.subtract(89, 'day').format('YYYY-MM-DD'),
    to: today.format('YYYY-MM-DD'),
    scope: 'all',
  });
  const focus = useCommitteeFocus();
  const dashboard = useDashboard();

  return (
    <div className="mx-auto w-full max-w-[1300px] px-6 py-10 rise">
      <header className="flex flex-wrap items-end justify-between gap-4 border-b border-border/60 pb-6">
        <div>
          <h1 className="text-5xl md:text-6xl font-bold tracking-tight">
            管理概览
          </h1>
          <div className="mt-2 text-[13px] leading-5 text-muted-foreground">
            {dashboard.isLoading ? (
              <Skeleton className="h-4 w-64" />
            ) : (
              <>
                {buildGreeting(dashboard.data?.viewerName)}
                {dashboard.data ? (
                  <span className="tnum">
                    {' '}·{' '}
                    <Link
                      to="/approvals"
                      className="text-violet hover:underline"
                      aria-label="查看待我审批的列表"
                    >
                      待我审批 {dashboard.data.stats.pendingMyApprovalCount} 项
                    </Link>
                  </span>
                ) : null}
                <span className="tnum"> · {formatCnDate(dayjs())}</span>
              </>
            )}
          </div>
        </div>
      </header>

      <div className="mt-8 space-y-8">
        {analytics.isError || focus.isError || pools.isError ? (
          <Alert variant="destructive">
            <TriangleAlert aria-hidden="true" />
            <AlertTitle>管理概览数据加载失败</AlertTitle>
            <AlertDescription>
              <p>
                {extractApiErrorMessage(
                  analytics.error ?? focus.error ?? pools.error,
                  '无法获取全局指标或例会焦点，请稍后重新加载',
                )}
              </p>
              <Button
                variant="outline"
                size="sm"
                className="mt-1"
                onClick={() => {
                  void analytics.refetch();
                  void pools.refetch();
                  void focus.refetch();
                }}
              >
                重新加载
              </Button>
            </AlertDescription>
          </Alert>
        ) : null}

        <KpiCards
          result={analytics.data}
          pools={pools.data}
          focusEvaluating={focus.data?.evaluating}
          isLoading={analytics.isLoading || pools.isLoading}
        />

        <section className="space-y-4">
          <div>
            <h2 className="text-lg font-semibold leading-6">例会焦点</h2>
          </div>
          <div className="grid gap-6 lg:grid-cols-2">
            <FocusCard
              title="IT 评估中"
              icon={ClipboardCheck}
              items={focus.data?.evaluating}
              isLoading={focus.isLoading}
              showHoldDetail={false}
              emptyText="暂无待评估需求"
              emptyDescription="IT 审批通过的需求将进入评估"
              to="/manage/evaluating"
            />
            <FocusCard
              title="暂定挂起"
              icon={CirclePause}
              items={focus.data?.onHold}
              isLoading={focus.isLoading}
              showHoldDetail
              emptyText="暂无挂起需求"
              emptyDescription="暂定挂起的需求会在这里跟进"
              to="/manage/demands?status=on_hold"
            />
          </div>
        </section>

        <section className="space-y-4">
          <div>
            <h2 className="text-lg font-semibold leading-6">我的待办</h2>
          </div>
          <Link
            to="/approvals"
            className="block rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-violet"
          >
            <Card className="bg-card p-5 md:p-6">
              {dashboard.isLoading ? (
                <div className="space-y-3">
                  <Skeleton className="h-4 w-24" />
                  <Skeleton className="h-9 w-16" />
                </div>
              ) : (
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div className="flex items-start gap-3">
                    <span className="flex size-10 shrink-0 items-center justify-center rounded-sm bg-primary/10 text-violet">
                      <Inbox className="size-5" aria-hidden="true" />
                    </span>
                    <div>
                      <p className="text-[13px] font-medium">待我审批</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <p className="text-3xl font-bold leading-9 tnum text-foreground">
                      {dashboard.data ? dashboard.data.stats.pendingMyApprovalCount : '—'}
                    </p>
                    <BadgeCheck
                      className="size-5 text-muted-foreground"
                      aria-hidden="true"
                    />
                  </div>
                </div>
              )}
            </Card>
          </Link>
        </section>
      </div>
    </div>
  );
};

export default ManageDashboard;
