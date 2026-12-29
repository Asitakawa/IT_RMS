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
import { UserSelect } from '@client/src/components/business-ui/user-select';
import { useTransferApprovalTask } from '@client/src/hooks/use-approvals';
import { extractApiErrorMessage } from '@client/src/utils/api-error';
import type { MyApprovalTask } from '@shared/api.interface';

interface TransferDialogProps {
  /** 最小字段集：审批页传 MyApprovalTask，详情页用 ApprovalTaskItem 补齐 demandNo/demandTitle 构造 */
  task: Pick<MyApprovalTask, 'id' | 'demandNo' | 'demandTitle' | 'nodeName'> | null;
  onClose: () => void;
}

const TransferDialog = ({ task, onClose }: TransferDialogProps) => {
  const transferMutation = useTransferApprovalTask();
  const [toUserId, setToUserId] = useState<string | null>(null);
  const [comment, setComment] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    setToUserId(null);
    setComment('');
    setFormError(null);
  }, [task]);

  const isPending = transferMutation.isPending;

  const handleSubmit = () => {
    if (!task || isPending) {
      return;
    }
    if (!toUserId) {
      setFormError('请选择转交接收人');
      return;
    }
    const trimmed = comment.trim();
    setFormError(null);
    transferMutation.mutate(
      {
        taskId: task.id,
        body: {
          toUserId,
          comment: trimmed.length > 0 ? trimmed : undefined,
        },
      },
      {
        onSuccess: () => {
          toast.success('已转交，审批任务已移交给所选审批人');
          onClose();
        },
        onError: (error: unknown) => {
          const message = extractApiErrorMessage(error, '转交失败，请稍后重试');
          setFormError(message);
          toast.error(message);
        },
      },
    );
  };

  return (
    <Dialog
      open={Boolean(task)}
      onOpenChange={(open: boolean) => {
        if (!open && !isPending) {
          onClose();
        }
      }}
    >
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>转交审批</DialogTitle>
          <DialogDescription>
            {task
              ? `${task.demandNo} · ${task.demandTitle}（节点：${task.nodeName}）`
              : ''}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="space-y-2">
            <Label>转交给（必选）</Label>
            <UserSelect
              value={toUserId}
              onChange={setToUserId}
              disabled={isPending}
              placeholder="搜索并选择接收审批的用户"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="transfer-comment">转交备注（选填）</Label>
            <Textarea
              id="transfer-comment"
              value={comment}
              disabled={isPending}
              rows={3}
              placeholder="说明转交原因或需要对方关注的事项"
              onChange={(event) => setComment(event.target.value)}
            />
          </div>
          {formError ? (
            <p className="text-[12px] text-destructive" role="alert">
              {formError}
            </p>
          ) : (
            <p className="text-[11px] leading-4 text-muted-foreground">
              转交后该审批任务从你的待办中移除，由所选审批人继续处理。
            </p>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={isPending}>
            取消
          </Button>
          <Button onClick={handleSubmit} disabled={isPending || !toUserId}>
            {isPending ? (
              <Loader2 className="size-4 animate-spin" aria-hidden="true" />
            ) : null}
            {isPending ? '转交中…' : '确认转交'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export default TransferDialog;
