import { useMemo, useState } from 'react';
import { CheckCircle2, Forward, UserPlus, XCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import type {
  ApprovalTaskItem,
  DemandDetail,
  DemandStatus,
} from '@shared/api.interface';
import { ExecutionSection } from './ExecutionPanel';
import { DetailCard } from './DetailCard';
import { AdjustPlanDialog } from './AdjustPlanDialog';
import { ResubmitDialog } from './ResubmitDialog';
import { CancelDemandDialog } from './CancelDemandDialog';
import { EvaluateCard, EvaluationStatusRow } from './EvaluateCard';
import { currentEvaluations } from '@client/src/utils/evaluation-policy';
import { AcceptanceCard } from './AcceptanceCard';
import AssignApproverDialog from './AssignApproverDialog';
import { PriorityReleaseDialog } from './PriorityReleaseDialog';
import ActDialog, { type ActTarget } from '@client/src/pages/Approvals/ActDialog';
import TransferDialog from '@client/src/pages/Approvals/TransferDialog';

interface ActionPanelProps {
  demand: DemandDetail;
  isSubmitter: boolean;
  /** 当前登录用户 ID（本地验证入口下为空，评估人判定退化为 admin 兑底） */
  currentUserId?: string;
  /** 归档相关文案仅管理区详情（/manage/demands/:id）显示，用户区不暴露归档状态 */
  isManageZone: boolean;
}

/** 提交人可撤销的状态（与后端 CANCELLABLE_STATUSES 一致） */
const CANCELLABLE_STATUSES: DemandStatus[] = [
  'new',
  'evaluating',
  'on_hold',
  'scheduled',
  'in_progress',
  'pending_acceptance',
];

const getGuidance = (demand: DemandDetail, isManageZone: boolean): string => {
  if (demand.archived && isManageZone) {
    return '该需求已归档，仅可查看；如需变更或推进，请先取消归档。';
  }
  switch (demand.status) {
    case 'new':
      return demand.currentApprovalNodeName
        ? `等待「${demand.currentApprovalNodeName}」审批人处理，通过后进入 IT 评估。`
        : '等待部门负责人审批，通过后进入 IT 评估。';
    case 'pending_assignment':
      return '所属部门暂未配置审批人，等待管理员指定审批人后开始审批。';
    case 'rejected':
      return '需求已被驳回，等待需求提交人修改后重新提交。';
    case 'queued':
      return '需求在排队中，IT 评估通道名额空出后自动进入评估。';
    case 'evaluating':
      return '等待评估人提交 IT 评估结论。';
    case 'on_hold':
      return '需求暂定挂起，评估人可重新评估决定后续去向。';
    case 'scheduled':
      return '评估结论为进入执行，等待 IT 分派执行任务。';
    case 'in_progress':
      return '执行任务进行中，等待执行人更新进度。';
    case 'pending_acceptance':
      return '执行已完成，等待需求提交人验收。';
    case 'closed':
      return '需求已验收结束，无需继续操作。';
    case 'declined':
      return '评估结论为不予执行，需求已结束。';
    case 'cancelled':
      return '需求已取消，不再继续流转。';
    default:
      return '当前无可执行操作。';
  }
};

export const ActionPanel = ({
  demand,
  isSubmitter,
  currentUserId,
  isManageZone,
}: ActionPanelProps) => {
  /** 指定审批人仅 admin + super_admin 可用（服务端下发，与后端 @CanRole 一致） */
  const isManager: boolean = demand.viewerIsAdmin;
  const [assignOpen, setAssignOpen] = useState<boolean>(false);
  /** 归档后所有操作都关闭（后端同步拒绝） */
  const isArchived: boolean = demand.archived;
  const showResubmit: boolean =
    !isArchived && isSubmitter && demand.status === 'rejected';
  const showCancel: boolean =
    !isArchived && isSubmitter && CANCELLABLE_STATUSES.includes(demand.status);
  /**
   * 评估人判定（评估节点化后评估表单仅评估人可见，admin 不再直接评估）：
   * ① 当前用户持有本轮待评估任务；
   * ② 暂定挂起重议：最终方案的评估人（evaluatedById）仍可重新评估；
   * ③ 无 pending 评估任务（干预改状态的存量数据）时由 admin 兜底。
   */
  const evaluations = currentEvaluations(demand.approvalTasks);
  const pendingEvaluationTasks = evaluations.filter(task => task.status === 'pending');
  const viewerId: string | null = currentUserId ?? null;
  const myPendingEvaluation = pendingEvaluationTasks.find(task => task.approverId === viewerId);
  const isEvaluator: boolean = demand.status === 'on_hold'
    ? demand.viewerIsAdmin || (viewerId !== null && demand.evaluatedById === viewerId)
    : Boolean(myPendingEvaluation) || (pendingEvaluationTasks.length === 0 && demand.viewerIsAdmin);
  const showEvaluate: boolean =
    !isArchived &&
    isEvaluator &&
    (demand.status === 'evaluating' || demand.status === 'on_hold');
  const showEvaluationProgress = !isArchived && demand.status === 'evaluating' && !showEvaluate &&
    pendingEvaluationTasks.length > 0 &&
    (demand.viewerIsAdmin || evaluations.some(task => task.approverId === viewerId));
  const showAccept: boolean =
    !isArchived && isSubmitter && demand.status === 'pending_acceptance';
  /** 已验收完成的需求：提交人可查看并补评/修改评分 */
  const showRating: boolean =
    isSubmitter && demand.status === 'closed';
  const showAssignApprover: boolean =
    !isArchived && isManager && demand.status === 'pending_assignment';
  /** 排队中需求：管理员可优先放行（跳过排队直接进入 IT 评估） */
  const showPriorityRelease: boolean =
    !isArchived && isManager && demand.status === 'queued';
  const showAdjustPlan =
    !isArchived &&
    demand.status === 'in_progress' &&
    demand.executions.some(
      (task) =>
        (task.status === 'pending' || task.status === 'in_progress') &&
        (isManager || (Boolean(currentUserId) && task.assigneeId === currentUserId)),
    );
  /** 当前用户是当前审批节点的审批人（审批任务按串行流转，只允许处理最小 nodeOrder 的 pending 节点） */
  const currentApprovalTask = useMemo(() => {
    const pendingTasks: ApprovalTaskItem[] = demand.approvalTasks
      .filter(
        (task: ApprovalTaskItem) =>
          task.approverType !== 'evaluation' && task.status === 'pending',
      )
      .sort((a: ApprovalTaskItem, b: ApprovalTaskItem) => a.nodeOrder - b.nodeOrder);
    const firstNodeOrder: number | undefined = pendingTasks[0]?.nodeOrder;
    if (firstNodeOrder === undefined) return null;
    return (
      pendingTasks.find(
        (task: ApprovalTaskItem) =>
          task.nodeOrder === firstNodeOrder && task.approverId === viewerId,
      ) ?? null
    );
  }, [demand.approvalTasks, viewerId]);
  const showApproveAction: boolean =
    !isArchived && demand.status === 'new' && currentApprovalTask !== null;
  const [actTarget, setActTarget] = useState<ActTarget | null>(null);
  const [transferOpen, setTransferOpen] = useState<boolean>(false);
  const openAct = (action: 'approve' | 'reject'): void => {
    if (!currentApprovalTask) return;
    setActTarget({
      task: {
        id: currentApprovalTask.id,
        demandNo: demand.demandNo,
        demandTitle: demand.title,
        nodeName: currentApprovalTask.nodeName,
      },
      action,
    });
  };
  const hasButtons: boolean =
    showResubmit || showAssignApprover || showApproveAction || showPriorityRelease || showAdjustPlan;
  const hasAction: boolean = hasButtons || showEvaluate || showEvaluationProgress || showAccept || showRating;

  return (
    <>
      <DetailCard
        title="可执行操作"
        description={
          isArchived && isManageZone
            ? '该需求已归档'
            : isSubmitter
              ? '你是该需求的提交人'
              : '按当前状态与你的身份显示'
        }
      >
      {hasAction ? (
        <div className="space-y-4">
          {hasButtons ? (
            <div className="space-y-2">
              {showApproveAction ? (
                <div className="space-y-2">
                  <div className="grid grid-cols-2 gap-2">
                    <Button
                      onClick={() => openAct('approve')}
                      aria-label="通过当前审批节点"
                    >
                      <CheckCircle2 className="size-4" aria-hidden="true" />
                      通过
                    </Button>
                    <Button
                      variant="destructive"
                      onClick={() => openAct('reject')}
                      aria-label="驳回当前审批节点"
                    >
                      <XCircle className="size-4" aria-hidden="true" />
                      驳回
                    </Button>
                  </div>
                  <Button
                    variant="outline"
                    className="w-full"
                    onClick={() => setTransferOpen(true)}
                    aria-label="转交当前审批节点"
                  >
                    <Forward className="size-4" aria-hidden="true" />
                    转交
                  </Button>
                </div>
              ) : null}
              {showPriorityRelease ? <PriorityReleaseDialog demand={demand} /> : null}
              {showAdjustPlan ? <AdjustPlanDialog key={demand.id} demand={demand} /> : null}
              {showAssignApprover ? (
                <Button
                  className="w-full"
                  onClick={() => setAssignOpen(true)}
                >
                  <UserPlus className="size-4" aria-hidden="true" />
                  指定审批人
                </Button>
              ) : null}
              {showResubmit ? <ResubmitDialog demand={demand} /> : null}
            </div>
          ) : null}

          {showEvaluate ? (
            <div className={cn(hasButtons && 'border-t border-dashed border-border pt-4')}>
              <EvaluateCard key={`${demand.id}-${demand.status}-${myPendingEvaluation?.id}-${demand.evaluatedAt}`}
                demand={demand} currentUserId={currentUserId} />
            </div>
          ) : null}
          {showEvaluationProgress && <EvaluationStatusRow demand={demand} currentUserId={currentUserId} />}

          {showAccept || showRating ? (
            <div className={cn(hasButtons && 'border-t border-dashed border-border pt-4')}>
              <AcceptanceCard demand={demand} isSubmitter={isSubmitter} />
            </div>
          ) : null}
        </div>
      ) : (
        <p className="text-[13px] leading-relaxed text-muted-foreground">
          {getGuidance(demand, isManageZone)}
        </p>
      )}

      <div className="border-t border-dashed border-border pt-4">
        <ExecutionSection
          executions={demand.executions}
          currentUserId={currentUserId}
          viewerIsAdmin={demand.viewerIsAdmin}
          estimatedWorkload={demand.estimatedWorkload ?? null}
          demandStatus={demand.status}
          demandArchived={demand.archived}
        />
      </div>

      {showCancel ? (
        <div className="mt-4 border-t border-dashed border-border pt-4">
          <CancelDemandDialog demand={demand} />
        </div>
      ) : null}
      </DetailCard>
      <AssignApproverDialog
        demandId={demand.id}
        demandNo={demand.demandNo}
        open={assignOpen}
        onOpenChange={setAssignOpen}
      />
      {showApproveAction ? (
        <ActDialog target={actTarget} onClose={() => setActTarget(null)} />
      ) : null}
      {showApproveAction && currentApprovalTask && transferOpen ? (
        <TransferDialog
          task={{
            id: currentApprovalTask.id,
            demandNo: demand.demandNo,
            demandTitle: demand.title,
            nodeName: currentApprovalTask.nodeName,
          }}
          onClose={() => setTransferOpen(false)}
        />
      ) : null}
    </>
  );
};
