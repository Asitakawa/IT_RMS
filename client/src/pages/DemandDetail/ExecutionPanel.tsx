import { useMemo, useState } from 'react';
import { History, LogOut, Send, UserPlus, Users } from 'lucide-react';
import { toast } from 'sonner';
import { UserDisplay } from '@/components/business-ui/user-display';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Progress } from '@/components/ui/progress';
import { ExecutionStatusTag } from '@client/src/components/demand-tags';
import { useExitExecutionCollaborator } from '@client/src/hooks/use-executions';
import { extractApiErrorMessage } from '@client/src/utils/api-error';
import type { DemandStatus, ExecutionItem, ExecutionMutationResult } from '@shared/api.interface';
import { ARCHIVABLE_STATUSES } from '@shared/api.interface';
import { allocateTaskHours } from '@shared/task-hours';
import { UpdateProgressDialog } from './UpdateProgressDialog';
import { CcExecutionDialog } from './CcExecutionDialog';
import { TransferExecutionDialog } from './TransferExecutionDialog';
import { AddAssigneeDialog } from './AddAssigneeDialog';
import { AddCollaboratorDialog } from './AddCollaboratorDialog';
import { ExecutionLogList } from './ExecutionLogList';
import { showNotificationWarning } from './notify-feedback';
import { formatDate, formatDateRange } from './utils';

interface ExecutionPanelProps {
  executions: ExecutionItem[];
  currentUserId?: string;
  /** 服务端下发的 admin+super_admin 标识（详情响应 viewerIsAdmin） */
  viewerIsAdmin?: boolean;
  /** 需求级预期工时（小时，评估阶段填写），进度弹窗参照行显示 */
  estimatedWorkload?: number | null;
  /** 需求当前状态：已完结/已归档时开放抄送入口 */
  demandStatus: DemandStatus;
  /** 需求是否已归档：归档后仍可抄送 */
  demandArchived: boolean;
}

interface ExecutionTaskItemProps {
  plannedHours?: number;
  execution: ExecutionItem;
  /** 任务执行人本人∨admin+super_admin：可转交、增加执行人 / 协助人 */
  canManageTask: boolean;
  currentUserId?: string;
  roundLabel?: string;
  muted?: boolean;
  demandStatus: DemandStatus;
  demandArchived: boolean;
  onUpdateProgress: (execution: ExecutionItem) => void;
  onTransfer: (execution: ExecutionItem) => void;
  onAddAssignee: (execution: ExecutionItem) => void;
  onAddCollaborator: (execution: ExecutionItem) => void;
  onExitCollaboration: (execution: ExecutionItem) => void;
  onCc: (execution: ExecutionItem) => void;
}

const clampProgress = (value: number): number => {
  if (!Number.isFinite(value)) return 0;
  return Math.min(100, Math.max(0, Math.round(value)));
};

const ExecutionTaskItem = ({
  execution,
  plannedHours,
  canManageTask,
  currentUserId,
  roundLabel,
  muted,
  demandStatus,
  demandArchived,
  onUpdateProgress,
  onTransfer,
  onAddAssignee,
  onAddCollaborator,
  onExitCollaboration,
  onCc,
}: ExecutionTaskItemProps) => {
  const isDone: boolean = execution.status === 'done';
  const canUpdate: boolean =
    Boolean(currentUserId) &&
    execution.assigneeId === currentUserId &&
    !isDone;
  /** 任务已完成或需求已完结/已归档时，执行人∨管理员可补抄送 */
  const canCc: boolean =
    canManageTask &&
    (isDone ||
      (ARCHIVABLE_STATUSES as readonly DemandStatus[]).includes(demandStatus) ||
      demandArchived);
  const isCollaborator: boolean =
    currentUserId !== undefined &&
    execution.collaboratorIds.includes(currentUserId) &&
    !isDone;
  const progress: number = clampProgress(execution.progress);

  return (
    <li
      className={`space-y-2.5 rounded-sm border border-border bg-card p-3.5 transition-colors hover:bg-muted/40 ${
        muted ? 'opacity-80' : ''
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <span className="text-[14px] font-semibold break-words">
            {execution.taskTitle}
          </span>
          {roundLabel ? (
            <span className="tnum rounded-sm bg-muted px-1.5 py-0.5 text-[12px] text-muted-foreground">
              {roundLabel}
            </span>
          ) : null}
          <ExecutionStatusTag status={execution.status} />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {canManageTask && !isDone ? (
            <>
              <Button
                size="sm"
                variant="ghost"
                className="gap-1 text-violet hover:bg-primary/10 hover:text-violet"
                onClick={() => onAddAssignee(execution)}
              >
                <UserPlus className="size-4" aria-hidden="true" />
                增加执行人
              </Button>
              <Button
                size="sm"
                variant="ghost"
                className="gap-1 text-violet hover:bg-primary/10 hover:text-violet"
                onClick={() => onAddCollaborator(execution)}
              >
                <Users className="size-4" aria-hidden="true" />
                增加协助人
              </Button>
            </>
          ) : null}
          {canManageTask && !isDone ? (
            <Button size="sm" variant="ghost" onClick={() => onTransfer(execution)}>
              转交
            </Button>
          ) : null}
          {canUpdate ? (
            <Button
              size="sm"
              variant="outline"
              onClick={() => onUpdateProgress(execution)}
            >
              更新进度
            </Button>
          ) : null}
          {canCc ? (
            <Button
              size="sm"
              variant="ghost"
              className="gap-1 text-violet hover:bg-primary/10 hover:text-violet"
              onClick={() => onCc(execution)}
            >
              <Send className="size-4" aria-hidden="true" />
              抄送
            </Button>
          ) : null}
          {isCollaborator ? (
            <Button
              size="sm"
              variant="ghost"
              className="gap-1 text-muted-foreground hover:bg-muted"
              onClick={() => onExitCollaboration(execution)}
            >
              <LogOut className="size-4" aria-hidden="true" />
              退出协作
            </Button>
          ) : null}
        </div>
      </div>

      <div className="space-y-1">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[12px] text-muted-foreground">完成进度</span>
          <span className="tnum text-[12px] font-semibold text-foreground">
            {progress}%
          </span>
        </div>
        <Progress
          value={progress}
          className="h-1.5"
          aria-label={`完成进度 ${progress}%`}
        />
      </div>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
        <div className="flex items-center gap-1.5">
          <span className="text-[12px] text-muted-foreground">执行人</span>
          <UserDisplay value={[execution.assigneeId]} size="small" />
        </div>
        <div className="flex items-center gap-1.5">
          <span className="text-[12px] text-muted-foreground">计划周期</span>
          <span className="tnum text-[13px]">
            {formatDateRange(execution.planStart, execution.planEnd)}
          </span>
        </div>
        {plannedHours !== undefined && (
          <div className="flex items-center gap-1.5">
            <span className="text-[12px] text-muted-foreground">
              个人预期{execution.estimatedHours == null ? '（自动）' : ''}
            </span>
            <span className="tnum text-[13px]">{plannedHours} 小时</span>
          </div>
        )}
        {typeof execution.estimatedWorkdays === 'number' && (
          <div className="flex items-center gap-1.5">
            <span className="text-[12px] text-muted-foreground">任务预计工作日</span>
            <span className="tnum text-[13px]">{execution.estimatedWorkdays} 天</span>
          </div>
        )}
        {typeof execution.actualWorkdays === 'number' ? (
          <div className="flex items-center gap-1.5">
            <span className="text-[12px] text-muted-foreground">实际工时</span>
            <span className="tnum text-[13px] text-muted-foreground">
              {execution.actualWorkdays} 小时
            </span>
          </div>
        ) : null}
        <div className="flex items-center gap-1.5">
          <span className="text-[12px] text-muted-foreground">实际完成</span>
          <span className="tnum text-[13px]">{formatDate(execution.actualEnd)}</span>
        </div>
      </div>

      {execution.collaboratorIds.length > 0 ? (
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="flex items-center gap-1 text-[12px] text-muted-foreground">
            <Users className="size-3.5" aria-hidden="true" />
            协助人
          </span>
          <UserDisplay value={execution.collaboratorIds} size="small" />
        </div>
      ) : null}

      {execution.progressNote ? (
        <p className="whitespace-pre-wrap rounded-sm border border-border bg-muted/50 px-2.5 py-1.5 text-[13px] leading-relaxed break-words">
          {execution.progressNote}
        </p>
      ) : null}

      <ExecutionLogList logs={execution.executionLogs} />
    </li>
  );
};

/** 退出协作二次确认（协作者本人） */
const ExitCollaborationDialog = ({
  execution,
  onClose,
}: {
  execution: ExecutionItem;
  onClose: () => void;
}) => {
  const exitCollaboration = useExitExecutionCollaborator();

  const handleConfirm = async (): Promise<void> => {
    try {
      const result: ExecutionMutationResult = await exitCollaboration.mutateAsync(
        execution.id,
      );
      toast.success('已退出协作');
      showNotificationWarning(result);
      onClose();
    } catch (error) {
      toast.error(extractApiErrorMessage(error, '退出协作失败，请稍后重试'));
    }
  };

  return (
    <Dialog
      open
      onOpenChange={(next: boolean) => {
        if (!next) onClose();
      }}
    >
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle>退出这条任务的协作？</DialogTitle>
          <DialogDescription>
            {execution.taskTitle} · 退出后将不再接收该任务的更新通知，
            如需重新参与可联系 IT 负责人再次添加。
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            onClick={onClose}
            disabled={exitCollaboration.isPending}
          >
            继续协作
          </Button>
          <Button
            type="button"
            variant="destructive"
            aria-label="确认退出协作"
            onClick={() => {
              void handleConfirm();
            }}
            disabled={exitCollaboration.isPending}
          >
            {exitCollaboration.isPending ? '退出中…' : '确认退出'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

/** 执行任务分区：嵌入详情页右栏「可执行操作」卡片内部，与评估/验收分区同级的内嵌区块 */
export const ExecutionSection = ({
  executions,
  currentUserId,
  viewerIsAdmin = false,
  estimatedWorkload = null,
  demandStatus,
  demandArchived,
}: ExecutionPanelProps) => {
  /** 任务执行人本人∨管理员可转交、增派人员；任务逐条判定（各任务执行人不同） */
  const canManageBy = (execution: ExecutionItem): boolean =>
    viewerIsAdmin ||
    (currentUserId !== undefined && execution.assigneeId === currentUserId);

  /** 未完成任务的执行人集合：增加执行人防呆（已完成任务执行人可复用） */
  const existingAssigneeIds: string[] = useMemo(
    () =>
      executions
        .filter((execution: ExecutionItem) => execution.status !== 'done')
        .map((execution: ExecutionItem) => execution.assigneeId),
    [executions],
  );

  const [showHistory, setShowHistory] = useState(false);
  const [activeExecution, setActiveExecution] = useState<ExecutionItem | null>(null);
  const [transferTarget, setTransferTarget] = useState<ExecutionItem | null>(null);
  const [assigneeTarget, setAssigneeTarget] = useState<ExecutionItem | null>(null);
  const [collaboratorTarget, setCollaboratorTarget] = useState<ExecutionItem | null>(
    null,
  );
  const [exitTarget, setExitTarget] = useState<ExecutionItem | null>(null);
  const [ccTarget, setCcTarget] = useState<ExecutionItem | null>(null);

  /** 按服务端 round 分组：当前轮（最大轮次，含已完成任务）常显，历史轮折叠 */
  const rounds: number[] = Array.from(
    new Set(executions.map((execution: ExecutionItem) => execution.round)),
  ).sort((a: number, b: number) => a - b);
  const currentRound: number = rounds.length > 0 ? rounds[rounds.length - 1] : 0;
  const shares = estimatedWorkload == null ? null : allocateTaskHours(estimatedWorkload, executions).shares;
  const currentExecutions: ExecutionItem[] = executions.filter(
    (execution: ExecutionItem) => execution.round === currentRound,
  );
  const historyRounds: Array<{ round: number; items: ExecutionItem[] }> = rounds
    .filter((round: number) => round < currentRound)
    .map((round: number) => ({
      round,
      items: executions.filter((execution: ExecutionItem) => execution.round === round),
    }));
  const hasHistory: boolean = historyRounds.length > 0;

  return (
    <section className="space-y-3">
      <div className="space-y-1">
        <h3 className="text-[14px] font-semibold">执行任务</h3>
        <p className="text-[12px] leading-relaxed text-muted-foreground">
          执行人更新进度并可转交、增派人员，管理员亦可，全部任务完成后提交人验收
        </p>
      </div>
      {executions.length === 0 ? (
        <p className="rounded-sm border border-dashed border-border bg-muted/40 px-3 py-4 text-[13px] text-muted-foreground">
          尚未创建执行任务
        </p>
      ) : (
        <div className="space-y-4">
          {currentExecutions.length > 0 ? (
            <ul className="space-y-3">
              {currentExecutions.map((execution: ExecutionItem) => (
                <ExecutionTaskItem
                  key={execution.id}
                  execution={execution}
                  canManageTask={canManageBy(execution)}
                  currentUserId={currentUserId}
                  roundLabel={currentRound > 1 ? `第 ${currentRound} 轮` : undefined}
                  plannedHours={shares?.get(execution.id)}
                  demandStatus={demandStatus}
                  demandArchived={demandArchived}
                  onUpdateProgress={setActiveExecution}
                  onTransfer={setTransferTarget}
                  onAddAssignee={setAssigneeTarget}
                  onAddCollaborator={setCollaboratorTarget}
                  onExitCollaboration={setExitTarget}
                  onCc={setCcTarget}
                />
              ))}
            </ul>
          ) : null}

          {hasHistory ? (
            <div className="space-y-3">
              <Button
                size="sm"
                variant="ghost"
                className="text-muted-foreground"
                aria-expanded={showHistory}
                onClick={() => setShowHistory((next: boolean) => !next)}
              >
                <History className="size-4" aria-hidden="true" />
                历史轮次（{historyRounds.length} 轮已完成）
                {showHistory ? '收起' : '展开'}
              </Button>
              {showHistory
                ? historyRounds.map(
                    ({
                      round,
                      items,
                    }: {
                      round: number;
                      items: ExecutionItem[];
                    }) => (
                      <div key={round} className="space-y-3">
                        <p className="tnum text-[13px] font-medium text-muted-foreground">
                          第 {round} 轮
                        </p>
                        <ul className="space-y-3">
                          {items.map((execution: ExecutionItem) => (
                            <ExecutionTaskItem
                              key={execution.id}
                              execution={execution}
                              canManageTask={canManageBy(execution)}
                              currentUserId={currentUserId}
                              muted
                              demandStatus={demandStatus}
                              demandArchived={demandArchived}
                              onUpdateProgress={setActiveExecution}
                              onTransfer={setTransferTarget}
                              onAddAssignee={setAssigneeTarget}
                              onAddCollaborator={setCollaboratorTarget}
                              onExitCollaboration={setExitTarget}
                              onCc={setCcTarget}
                            />
                          ))}
                        </ul>
                      </div>
                    ),
                  )
                : null}
            </div>
          ) : null}
        </div>
      )}

      {activeExecution ? (
        <UpdateProgressDialog
          execution={activeExecution}
          estimatedWorkload={shares?.get(activeExecution.id) ?? null}
          open
          onOpenChange={(next: boolean) => {
            if (!next) setActiveExecution(null);
          }}
        />
      ) : null}

      {transferTarget ? (
        <TransferExecutionDialog
          execution={transferTarget}
          open
          onOpenChange={(next: boolean) => {
            if (!next) setTransferTarget(null);
          }}
        />
      ) : null}

      {assigneeTarget ? (
        <AddAssigneeDialog
          execution={assigneeTarget}
          existingAssigneeIds={existingAssigneeIds}
          open
          onOpenChange={(next: boolean) => {
            if (!next) setAssigneeTarget(null);
          }}
        />
      ) : null}

      {collaboratorTarget ? (
        <AddCollaboratorDialog
          execution={collaboratorTarget}
          open
          onOpenChange={(next: boolean) => {
            if (!next) setCollaboratorTarget(null);
          }}
        />
      ) : null}

      {exitTarget ? (
        <ExitCollaborationDialog
          execution={exitTarget}
          onClose={() => setExitTarget(null)}
        />
      ) : null}

      {ccTarget ? (
        <CcExecutionDialog
          execution={ccTarget}
          open
          onOpenChange={(next: boolean) => {
            if (!next) setCcTarget(null);
          }}
        />
      ) : null}
    </section>
  );
};
