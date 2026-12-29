import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import dayjs from 'dayjs';
import { ClipboardList, History, Stamp, TriangleAlert } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/components/ui/empty';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { listDemands } from '@client/src/api/demands';
import { useMyApprovals } from '@client/src/hooks/use-approvals';
import { PriorityTag, StatusTag } from '@client/src/components/demand-tags';
import { extractApiErrorMessage } from '@client/src/utils/api-error';
import type {
  DemandListQuery,
  DemandListResult,
  DemandSummary,
  MyApprovalTask,
} from '@shared/api.interface';
import ApprovalCard from './ApprovalCard';
import ActDialog, { type ActTarget } from './ActDialog';
import TransferDialog from './TransferDialog';
import AssignExecutionDialog from './AssignExecutionDialog';

type ApprovalTab = 'pending' | 'done' | 'assign';

/** 待分派列表：尚无执行任务的需求（scheduled 与执行中无任务，管理视角，取前 50 条足够当日处理） */
const ASSIGNABLE_DEMAND_QUERY: DemandListQuery = {
  awaitingAssignment: true,
  page: 1,
  pageSize: 50,
};

interface AssignableDemandRowProps {
  demand: DemandSummary;
  onAssign: (demand: DemandSummary) => void;
}

const AssignableDemandRow = ({ demand, onAssign }: AssignableDemandRowProps) => (
  <Card>
    <div className="flex flex-col gap-3 p-4 md:flex-row md:items-center md:justify-between md:p-5">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <span className="tnum text-[12px] text-muted-foreground">
            {demand.demandNo}
          </span>
          <StatusTag status={demand.status} />
          <PriorityTag priority={demand.priority} />
          {demand.categoryName ? (
            <span className="text-[12px] text-muted-foreground">
              {demand.categoryName}
            </span>
          ) : null}
        </div>
        <Link
          to={`/demands/${demand.id}`}
          className="mt-1.5 line-clamp-2 [overflow-wrap:anywhere] text-[15px] font-semibold text-foreground transition-colors hover:text-violet hover:underline"
        >
          {demand.title}
        </Link>
        <p className="mt-1.5 text-[12px] text-muted-foreground">
          部门 <span className="text-foreground">{demand.department || '—'}</span>
          <span className="mx-2">·</span>
          提交时间{' '}
          <span className="tnum">
            {dayjs(demand.createdAt).format('YYYY-MM-DD HH:mm')}
          </span>
        </p>
      </div>
      <Button size="sm" className="shrink-0" onClick={() => onAssign(demand)}>
        创建执行任务
      </Button>
    </div>
  </Card>
);

/** tab 选中态：白底 + 1px 边 + 浅阴影，文字转可读绿 */
const TAB_TRIGGER_CLASS =
  'shrink-0 gap-1 rounded-sm px-2 text-[13px] sm:px-4 sm:text-sm data-[state=active]:bg-card data-[state=active]:font-semibold data-[state=active]:text-violet data-[state=active]:shadow-sm';

const formatTabBadge = (value: number): string => (value > 99 ? '99+' : String(value));

/** tab 待办数量徽标：红字浅底小胶囊 */
const TAB_BADGE_CLASS =
  'tnum rounded-full bg-destructive/10 px-1.5 py-0.5 text-[11px] font-semibold leading-none text-destructive';

const ApprovalListSkeleton = () => (
  <div className="space-y-3">
    {[0, 1, 2].map((index) => (
      <Card key={index}>
        <div className="space-y-3 p-4 md:p-5">
          <Skeleton className="h-4 w-40" />
          <Skeleton className="h-5 w-2/3" />
          <Skeleton className="h-4 w-1/2" />
        </div>
      </Card>
    ))}
  </div>
);

const Approvals = () => {
  const { data, isLoading, isError, error, refetch } = useMyApprovals();
  /** 待分派 tab 仅 admin + super_admin 可见（服务端下发，与后端 @CanRole 一致） */
  const canAssign: boolean = Boolean(data?.viewerIsAdmin);
  /** 非管理员不请求待分派列表（接口 403），按角色下发结果门控 */
  const assignableQuery = useQuery<DemandListResult>({
    queryKey: ['demands', ASSIGNABLE_DEMAND_QUERY],
    queryFn: () => listDemands(ASSIGNABLE_DEMAND_QUERY),
    enabled: canAssign,
  });
  const [tab, setTab] = useState<ApprovalTab>('pending');
  const [assignTarget, setAssignTarget] = useState<DemandSummary | null>(null);
  const [actTarget, setActTarget] = useState<ActTarget | null>(null);
  const [transferTarget, setTransferTarget] = useState<MyApprovalTask | null>(
    null,
  );

  const pending: MyApprovalTask[] = data?.pending ?? [];
  const done: MyApprovalTask[] = data?.done ?? [];
  const assignableDemands: DemandSummary[] = assignableQuery.data?.items ?? [];

  return (
    <div className="mx-auto w-full max-w-[1300px] px-6 py-10 rise">
      <header className="flex flex-wrap items-end justify-between gap-4 border-b border-border/60 pb-6">
        <div>
          <h1 className="text-5xl md:text-6xl font-bold tracking-tight">
            我的审批
          </h1>
        </div>
        <div />
      </header>

      <div className="mt-8 space-y-8">
        {isError ? (
          <Alert variant="destructive">
            <TriangleAlert aria-hidden="true" />
            <AlertTitle>审批数据加载失败</AlertTitle>
            <AlertDescription>
              <p>
                {extractApiErrorMessage(error, '无法获取审批列表，请稍后重新加载')}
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

        <Tabs
          value={tab}
          onValueChange={(value: string) => {
            if (value === 'assign' && canAssign) {
              setTab('assign');
              return;
            }
            setTab(value === 'done' ? 'done' : 'pending');
          }}
        >
          <TabsList className="h-10 max-w-full justify-start gap-1 overflow-x-auto rounded-sm border border-border bg-secondary p-1">
            <TabsTrigger value="pending" className={TAB_TRIGGER_CLASS}>
              待我审批
              {!isLoading && pending.length > 0 ? (
                <span className={TAB_BADGE_CLASS}>
                  {formatTabBadge(pending.length)}
                </span>
              ) : null}
            </TabsTrigger>
            <TabsTrigger value="done" className={TAB_TRIGGER_CLASS}>
              已处理
            </TabsTrigger>
            {canAssign ? (
              <TabsTrigger value="assign" className={TAB_TRIGGER_CLASS}>
                待分派
                {!assignableQuery.isLoading &&
                (assignableQuery.data?.total ?? 0) > 0 ? (
                  <span className={TAB_BADGE_CLASS}>
                    {formatTabBadge(assignableQuery.data?.total ?? 0)}
                  </span>
                ) : null}
              </TabsTrigger>
            ) : null}
          </TabsList>

          <TabsContent
            value="pending"
            className="mt-4 space-y-3 data-[state=active]:animate-in data-[state=active]:fade-in-0 data-[state=active]:duration-200 motion-reduce:animate-none"
          >
            {isLoading ? (
              <ApprovalListSkeleton />
            ) : pending.length === 0 ? (
              <Card>
                <Empty className="border-0 py-12">
                  <EmptyHeader>
                    <EmptyMedia variant="icon">
                      <Stamp className="size-5" aria-hidden="true" />
                    </EmptyMedia>
                    <EmptyTitle>没有待您审批的需求</EmptyTitle>
                    <EmptyDescription>
                      当需求流转到你负责的审批节点时，会出现在这里
                    </EmptyDescription>
                  </EmptyHeader>
                </Empty>
              </Card>
            ) : (
              pending.map((task) => (
                <ApprovalCard
                  key={task.id}
                  task={task}
                  mode="pending"
                  onApprove={(target: MyApprovalTask) =>
                    setActTarget({ task: target, action: 'approve' })
                  }
                  onReject={(target: MyApprovalTask) =>
                    setActTarget({ task: target, action: 'reject' })
                  }
                  onTransfer={(target: MyApprovalTask) =>
                    setTransferTarget(target)
                  }
                />
              ))
            )}
          </TabsContent>

          <TabsContent
            value="done"
            className="mt-4 space-y-3 data-[state=active]:animate-in data-[state=active]:fade-in-0 data-[state=active]:duration-200 motion-reduce:animate-none"
          >
            {isLoading ? (
              <ApprovalListSkeleton />
            ) : done.length === 0 ? (
              <Card>
                <Empty className="border-0 py-12">
                  <EmptyHeader>
                    <EmptyMedia variant="icon">
                      <History className="size-5" aria-hidden="true" />
                    </EmptyMedia>
                    <EmptyTitle>暂无处理记录</EmptyTitle>
                    <EmptyDescription>
                      你通过、驳回或转交过的审批任务会记录在这里
                    </EmptyDescription>
                  </EmptyHeader>
                </Empty>
              </Card>
            ) : (
              done.map((task) => (
                <ApprovalCard key={task.id} task={task} mode="done" />
              ))
            )}
          </TabsContent>

          {canAssign ? (
            <TabsContent
              value="assign"
              className="mt-4 space-y-3 data-[state=active]:animate-in data-[state=active]:fade-in-0 data-[state=active]:duration-200 motion-reduce:animate-none"
            >
              {assignableQuery.isLoading ? (
                <ApprovalListSkeleton />
              ) : assignableQuery.isError ? (
                <Alert variant="destructive">
                  <TriangleAlert aria-hidden="true" />
                  <AlertTitle>待分派需求加载失败</AlertTitle>
                  <AlertDescription>
                    <p>
                      {extractApiErrorMessage(
                        assignableQuery.error,
                        '无法获取待分派需求，请稍后重新加载',
                      )}
                    </p>
                    <Button
                      variant="outline"
                      size="sm"
                      className="mt-1"
                      onClick={() => {
                        void assignableQuery.refetch();
                      }}
                    >
                      重新加载
                    </Button>
                  </AlertDescription>
                </Alert>
              ) : assignableDemands.length === 0 ? (
                <Card>
                  <Empty className="border-0 py-12">
                    <EmptyHeader>
                      <EmptyMedia variant="icon">
                        <ClipboardList className="size-5" aria-hidden="true" />
                      </EmptyMedia>
                      <EmptyTitle>暂无待分派的需求</EmptyTitle>
                      <EmptyDescription>
                        评估通过但未指定执行人的需求（含干预改状态后无执行任务的需求）会出现在这里，创建执行任务后进入执行中
                      </EmptyDescription>
                    </EmptyHeader>
                  </Empty>
                </Card>
              ) : (
                assignableDemands.map((demand: DemandSummary) => (
                  <AssignableDemandRow
                    key={demand.id}
                    demand={demand}
                    onAssign={setAssignTarget}
                  />
                ))
              )}
            </TabsContent>
          ) : null}
        </Tabs>

        <ActDialog target={actTarget} onClose={() => setActTarget(null)} />
        <TransferDialog
          task={transferTarget}
          onClose={() => setTransferTarget(null)}
        />
        <AssignExecutionDialog
          demand={assignTarget}
          onClose={() => setAssignTarget(null)}
        />
      </div>
    </div>
  );
};

export default Approvals;
