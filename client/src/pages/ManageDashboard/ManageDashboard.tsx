import dayjs from 'dayjs';
import { useId } from 'react';
import { TODO_STAGES, usePersonalTodos } from '@client/src/hooks/use-personal-todos';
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

/** 仅从接口已有的分月值生成走势。两个流程池没有历史快照，保留实时计数。 */
const MonthlyLine = ({ points, field }: {
  points: AnalyticsMonthlyPoint[];
  field: 'created' | 'closed';
}) => {
  const id = useId();
  if (points.length < 2) return null;
  const peak = Math.max(1, ...points.map(point => point[field]));
  const coords = points.map((point, index) =>
    [3 + index * 94 / (points.length - 1), 31 - 26 * point[field] / peak],
  );
  const line = coords.map(pair => pair.join(',')).join(' ');
  const label = field === 'closed' ? '完结' : '新增';
  return (
    <svg viewBox="0 0 100 36" className="gate-metric-trend text-primary" role="img"
      aria-label={`近 90 天按月${label}`}>
      <title>{points.map(p => `${p.month} ${label} ${p[field]}`).join(' · ')}</title>
      <defs>
        <linearGradient id={id} x2="0" y2="1">
          <stop stopColor="currentColor" stopOpacity=".2" />
          <stop offset="1" stopColor="currentColor" stopOpacity="0" />
        </linearGradient>
      </defs>
      <polygon points={`3,36 ${line} 97,36`} fill={`url(#${id})`} />
      <polyline points={line} fill="none" stroke="currentColor" strokeOpacity=".75" strokeWidth="1.8" strokeLinejoin="round" />
      <circle cx="97" cy={coords[coords.length - 1][1]} r="2.5" fill="currentColor" />
    </svg>
  );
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
    <section className="space-y-3">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold leading-6">全局指标</h2>
        <Link to="/manage/analytics" className="text-[13px] font-medium text-violet hover:underline">数据分析</Link>
      </div>
      <div data-ai-section-type="card-stat" className="gate-metrics">
        {items.map((item) =>
          isLoading ? (
            <Card key={item.key} className="gate-metric bg-card">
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
              <Card className="gate-metric h-full bg-card">
                <div className="flex items-start justify-between gap-3">
                  <p className="text-[13px] leading-4 text-muted-foreground">
                    {item.label}
                  </p>
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-sm bg-primary/10 text-violet">
                    <item.icon className="size-5" aria-hidden="true" />
                  </span>
                </div>
                <div className="mt-2 flex items-center justify-between gap-1">
                  <p className="gate-metric-value tnum text-foreground">{item.value}</p>
                  {(item.key === 'totalDemands' || item.key === 'monthClosed') && (
                    <MonthlyLine points={result?.monthlyTrend ?? []} field={item.key === 'totalDemands' ? 'created' : 'closed'} />
                  )}
                </div>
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
    <li className="px-4 py-3 transition-colors hover:bg-muted sm:px-5">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className="tnum shrink-0 text-[12px] text-muted-foreground">
          {item.demandNo}
        </span>
        <Link
          to={`/manage/demands/${item.demandId}`}
          className="min-w-0 basis-full break-words text-sm font-medium text-foreground @min-[25rem]:flex-1 @min-[25rem]:truncate transition-colors hover:text-violet hover:underline"
        >
          {item.title}
        </Link>
        <StatusTag status={item.status} />
      </div>
      <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-muted-foreground">
        <span className="truncate">{item.department}</span>
        <time className="tnum ml-auto shrink-0" dateTime={item.createdAt}>{dayjs(item.createdAt).format('YYYY-MM-DD')}</time>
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
    <Card className="@container flex h-full flex-col overflow-hidden">
      <CardHeader className="flex-row flex-wrap items-center justify-between gap-2 space-y-0 border-b border-border/80 px-4 py-3.5 sm:px-5">
        <div className="flex items-center gap-2">
          <span className="flex size-7 shrink-0 items-center justify-center text-violet">
            <Icon className="size-5" aria-hidden="true" />
          </span>
          <div>
            <h3 className="text-lg font-semibold leading-6">{title}</h3>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-3">
          {list.length > 0 ? (
            <span className="tnum rounded-sm bg-primary/10 px-2 py-0.5 text-xs text-violet">
              {list.length} 项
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
      <CardContent className="flex-1 p-0">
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
          <Empty className="border-none px-4 py-6">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <Icon className="size-5" aria-hidden="true" />
              </EmptyMedia>
              <EmptyTitle>{emptyText}</EmptyTitle>
              <EmptyDescription>{emptyDescription}</EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : (
          <ul className="gate-focus-list">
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
  const todos = usePersonalTodos();

  return (
    <div className="gate-page rise">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="gate-page-title">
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
              </>
            )}
          </div>
        </div>
        <time className="tnum text-[13px] text-muted-foreground" dateTime={today.format('YYYY-MM-DD')}>
          {formatCnDate(today)}
        </time>
      </header>

      <div className="gate-body gate-stack">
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

        <section className="space-y-3">
          <div>
            <h2 className="text-lg font-semibold leading-6">例会焦点</h2>
          </div>
          <div className="gate-focus">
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

        <section className="space-y-3">
          <div>
            <h2 className="text-lg font-semibold leading-6">我的待办</h2>
          </div>
          <Card className="gate-todos">
            {TODO_STAGES.map((stage, index) => {
              const count = index === 0 ? dashboard.data?.stats.pendingMyApprovalCount
                : todos.data?.filter(item => item.stage === stage).length;
              return (
                <Link key={stage} to={index === 0 ? '/approvals' : '/todos?stage=' + encodeURIComponent(stage)}>
                  {index === 0 && <Inbox className="size-5 shrink-0 text-violet" aria-hidden="true" />}
                  <span>{['待我审批', '待我评估', '待我执行', '待我验收'][index]}</span>
                  <strong className="tnum">{count ?? '—'}</strong>
                  {index === 3 && <BadgeCheck className="size-5 shrink-0 text-muted-foreground" aria-hidden="true" />}
                </Link>
              );
            })}
          </Card>
          {todos.isError && (
            <button className="text-sm text-violet" onClick={() => void todos.refetch()}>待办加载失败，点击重试</button>
          )}
        </section>
      </div>
    </div>
  );
};

export default ManageDashboard;
