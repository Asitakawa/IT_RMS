import { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { useActApprovalTask } from '@client/src/hooks/use-approvals';
import { extractApiErrorMessage } from '@client/src/utils/api-error';
import type { MyApprovalTask } from '@shared/api.interface';

export interface ActTarget {
  /** 最小字段集：审批页传 MyApprovalTask，详情页用 ApprovalTaskItem 补齐 demandNo/demandTitle 构造 */
  task: Pick<MyApprovalTask, 'id' | 'demandNo' | 'demandTitle' | 'nodeName'>;
  action: 'approve' | 'reject';
}

interface ActDialogProps {
  target: ActTarget | null;
  onClose: () => void;
}

const ActDialog = ({ target, onClose }: ActDialogProps) => {
  const actMutation = useActApprovalTask();
  const [comment, setComment] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    setComment('');
    setFormError(null);
  }, [target]);

  const action = target?.action ?? 'approve';
  const requiresComment = action === 'reject';
  const isPending = actMutation.isPending;

  const handleSubmit = () => {
    if (!target || isPending) {
      return;
    }
    const trimmed = comment.trim();
    if (requiresComment && trimmed.length === 0) {
      setFormError('驳回时必须填写驳回意见，说明需要修改的内容');
      return;
    }
    setFormError(null);
    actMutation.mutate(
      {
        taskId: target.task.id,
        body: {
          action: target.action,
          comment: trimmed.length > 0 ? trimmed : undefined,
        },
      },
      {
        onSuccess: () => {
          toast.success(
            target.action === 'approve'
              ? '已通过，已通知需求人'
              : '已驳回，已通知需求人',
          );
          onClose();
        },
        onError: (error: unknown) => {
          const message = extractApiErrorMessage(error, '审批操作失败，请稍后重试');
          setFormError(message);
          toast.error(message);
        },
      },
    );
  };

  return (
    <Dialog
      open={Boolean(target)}
      onOpenChange={(open: boolean) => {
        if (!open && !isPending) {
          onClose();
        }
      }}
    >
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{requiresComment ? '驳回需求' : '通过审批'}</DialogTitle>
          <DialogDescription>
            {target
              ? `${target.task.demandNo} · ${target.task.demandTitle}（节点：${target.task.nodeName}）`
              : ''}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-2">
          <Label htmlFor="approval-comment">
            {requiresComment ? '驳回意见（必填）' : '审批意见（选填）'}
          </Label>
          <Textarea
            id="approval-comment"
            value={comment}
            disabled={isPending}
            rows={4}
            aria-invalid={Boolean(formError)}
            placeholder={
              requiresComment
                ? '说明需要修改或补充的内容，需求人会看到这条意见'
                : '可补充评估要点或注意事项，需求人会看到这条意见'
            }
            onChange={(event) => setComment(event.target.value)}
          />
          {formError ? (
            <p className="text-[12px] text-destructive" role="alert">
              {formError}
            </p>
          ) : (
            <p className="text-[11px] leading-4 text-muted-foreground">
              {requiresComment
                ? '驳回后需求进入「已驳回」，需求人修改后需重新提交。'
                : '通过后需求进入 IT 部门评估，部门负责人审批只有这一级。'}
            </p>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={isPending}>
            取消
          </Button>
          <Button
            variant={requiresComment ? 'destructive' : 'default'}
            onClick={handleSubmit}
            disabled={isPending}
          >
            {isPending ? (
              <Loader2 className="size-4 animate-spin" aria-hidden="true" />
            ) : null}
            {isPending
              ? '提交中…'
              : requiresComment
                ? '确认驳回'
                : '确认通过'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export default ActDialog;
