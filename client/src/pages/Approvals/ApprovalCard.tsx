import dayjs from 'dayjs';
import { Building2, CalendarDays, Clock, Paperclip, Stamp } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { UserDisplay } from '@client/src/components/business-ui/user-display';
import { SIGN_MODE_NAME } from '@client/src/utils/evaluation-policy';
import {
  ApprovalTaskStatusTag,
  PriorityTag,
} from '@client/src/components/demand-tags';
import type {
  EvaluationConclusion,
  MyApprovalTask,
} from '@shared/api.interface';
import { EVALUATION_CONCLUSION_LABELS } from '@shared/api.interface';

interface ApprovalCardProps {
  task: MyApprovalTask;
  mode: 'pending' | 'done';
  onApprove?: (task: MyApprovalTask) => void;
  onReject?: (task: MyApprovalTask) => void;
  onTransfer?: (task: MyApprovalTask) => void;
}

const ApprovalCard = ({
  task,
  mode,
  onApprove,
  onReject,
  onTransfer,
}: ApprovalCardProps) => {
  const isEvaluation: boolean = task.approverType === 'evaluation';
  const evaluationConclusion: EvaluationConclusion | null =
    task.evaluationConclusion;

  return (
    <Card className={mode === 'done' ? 'bg-muted/50' : undefined}>
      <div className="flex flex-col gap-3 p-4 md:p-5">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="tnum text-[12px] text-muted-foreground">
              {task.demandNo}
            </span>
            <PriorityTag priority={task.demandPriority} />
            {mode === 'done' && (isEvaluation && task.status === 'approved'
              ? <Badge variant="outline">已提交</Badge>
              : <ApprovalTaskStatusTag status={task.status} />)}
          </div>

          <Link
            to={`/demands/${task.demandId}`}
            className="mt-1.5 block truncate text-[15px] font-semibold text-foreground transition-colors hover:text-violet hover:underline"
          >
            {task.demandTitle}
          </Link>

          <p className="mt-1.5 line-clamp-2 text-[13px] leading-5 break-words text-muted-foreground">
            {task.demandDescription}
          </p>

          <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[12px] text-muted-foreground">
            <span className="inline-flex items-center gap-1.5">
              <Building2 className="size-3.5" aria-hidden="true" />
              {task.demandDepartment}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span>提交人</span>
              <UserDisplay value={[task.demandSubmitterId]} size="small" />
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Clock className="size-3.5" aria-hidden="true" />
              <span>提交时间</span>
              <span className="tnum">
                {dayjs(task.createdAt).format('YYYY-MM-DD HH:mm')}
              </span>
            </span>
            {task.demandExpectedDate ? (
              <span className="inline-flex items-center gap-1.5">
                <CalendarDays className="size-3.5" aria-hidden="true" />
                <span>期望上线</span>
                <span className="tnum">
                  {dayjs(task.demandExpectedDate).format('YYYY-MM-DD')}
                </span>
              </span>
            ) : null}
            {task.demandAttachmentCount > 0 ? (
              <span className="inline-flex items-center gap-1.5">
                <Paperclip className="size-3.5" aria-hidden="true" />
                <span className="tnum">附件 {task.demandAttachmentCount}</span>
              </span>
            ) : null}
            <span className="inline-flex items-center gap-1.5">
              <Stamp className="size-3.5" aria-hidden="true" />
              <span>节点</span>
              <span className="text-foreground">{task.nodeName}</span>
              {isEvaluation ? (
                <Badge className="bg-primary/10 text-[11px] font-normal text-violet">
                  {SIGN_MODE_NAME[task.signMode]}
                </Badge>
              ) : null}
            </span>
          </div>
        </div>

        {mode === 'done' ? (
          <div className="space-y-1.5">
            {isEvaluation && evaluationConclusion ? (
              <div className="inline-flex items-center gap-1.5 rounded-sm bg-primary/10 px-2 py-1 text-[12px] text-violet">
                <span>我的意见</span>
                <span className="font-medium">
                  {EVALUATION_CONCLUSION_LABELS[evaluationConclusion]}
                </span>
              </div>
            ) : null}
            {isEvaluation && evaluationConclusion && (
              <Link to={`/demands/${task.demandId}`} className="block text-xs text-violet hover:underline">
                {task.demandStatus === 'evaluating' ? '查看当前评估进度' : '查看最终评估结果'}
              </Link>
            )}
            <div className="rounded-sm border border-border bg-secondary/60 px-3 py-2 text-[13px] leading-5">
              <span className="text-muted-foreground">
                {isEvaluation ? '评估意见：' : '审批意见：'}
              </span>
              <span className="break-words text-foreground">
                {task.comment && task.comment.trim().length > 0
                  ? task.comment
                  : '未填写意见'}
              </span>
            </div>
            <p className="text-[12px] text-muted-foreground">
              处理时间{' '}
              <span className="tnum">
                {task.actedAt
                  ? dayjs(task.actedAt).format('YYYY-MM-DD HH:mm')
                  : '—'}
              </span>
            </p>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-2 border-t border-border pt-3">
            {isEvaluation ? (
              <Button size="sm" asChild>
                <Link to={`/demands/${task.demandId}`}>去评估</Link>
              </Button>
            ) : (
              <>
                <Button size="sm" onClick={() => onApprove?.(task)}>
                  通过
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  className="border-input text-destructive hover:bg-destructive/10 hover:text-destructive"
                  onClick={() => onReject?.(task)}
                >
                  驳回
                </Button>
              </>
            )}
            <Button
              size="sm"
              variant="ghost"
              className="text-muted-foreground hover:text-violet"
              onClick={() => onTransfer?.(task)}
            >
              转交
            </Button>
            <span className="ml-auto hidden text-[11px] text-muted-foreground sm:inline">
              {isEvaluation ? '评估结论在详情页提交' : '处理后将通知需求人与下一节点审批人'}
            </span>
          </div>
        )}
      </div>
    </Card>
  );
};

export default ApprovalCard;
