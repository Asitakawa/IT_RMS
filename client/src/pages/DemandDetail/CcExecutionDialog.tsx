import { useState } from 'react';
import { Plus } from 'lucide-react';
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
import { UserSelect } from '@/components/business-ui/user-select';
import { useCcExecution } from '@client/src/hooks/use-executions';
import { extractApiErrorMessage } from '@client/src/utils/api-error';
import type { ExecutionItem, ExecutionMutationResult } from '@shared/api.interface';
import { EXECUTION_STATUS_LABELS } from '@shared/api.interface';
import { MentionInput, type MentionedUser } from './MentionInput';
import { showNotificationWarning } from './notify-feedback';

interface CcExecutionDialogProps {
  execution: ExecutionItem;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/** 完结后抄送：任务已完成或需求已完结/已归档时，把执行结果补抄送给指定人员 */
export const CcExecutionDialog = ({
  execution,
  open,
  onOpenChange,
}: CcExecutionDialogProps) => {
  const [note, setNote] = useState('');
  const [mentionedUsers, setMentionedUsers] = useState<MentionedUser[]>([]);
  const [ccUserIds, setCcUserIds] = useState<string[]>([]);
  const ccExecution = useCcExecution();

  const handleSubmit = async (): Promise<void> => {
    const trimmedNote: string = note.trim();
    const mentionedIds: string[] = mentionedUsers.map(
      (item: MentionedUser) => item.id,
    );
    if (ccUserIds.length === 0 && mentionedIds.length === 0) {
      toast.error('请选择抄送或@提及至少一位人员');
      return;
    }
    try {
      const result: ExecutionMutationResult = await ccExecution.mutateAsync({
        id: execution.id,
        body: {
          note: trimmedNote || undefined,
          mentionedUserIds: mentionedIds.length > 0 ? mentionedIds : undefined,
          ccUserIds,
        },
      });
      toast.success('已发送抄送');
      showNotificationWarning(result);
      onOpenChange(false);
    } catch (error) {
      toast.error(extractApiErrorMessage(error, '抄送失败，请稍后重试'));
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] max-w-md overflow-y-auto">
        <DialogHeader>
          <DialogTitle>抄送执行结果</DialogTitle>
          <DialogDescription>
            {execution.taskTitle} · 当前状态 {EXECUTION_STATUS_LABELS[execution.status]}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="space-y-1.5">
            <MentionInput
              ariaLabel="抄送说明，输入 @ 选择要一并通知的人员"
              multiline
              rows={3}
              maxLength={1000}
              placeholder="补充说明（选填），说明抄送内容或背景"
              value={note}
              onChange={(next: string) => setNote(next)}
              mentioned={mentionedUsers}
              onMentionedChange={setMentionedUsers}
            />
          </div>

          <UserSelect
            multiple
            value={ccUserIds}
            onChange={setCcUserIds}
            triggerType="custom"
            renderTrigger={({ selectedValue, open: pickerOpen }) => (
              <div className="flex flex-wrap items-center gap-1.5">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  aria-expanded={pickerOpen}
                >
                  <Plus className="size-3.5" aria-hidden="true" />
                  抄送给
                </Button>
                {Array.isArray(selectedValue) && selectedValue.length > 0
                  ? selectedValue.map((item) => (
                      <span
                        key={item.id}
                        className="rounded-sm bg-muted px-2 py-1 text-[12px] text-muted-foreground"
                      >
                        {item.name}
                      </span>
                    ))
                  : null}
              </div>
            )}
          />

          <p className="rounded-sm bg-muted/50 px-2.5 py-1.5 text-[12px] leading-relaxed text-muted-foreground">
            提交后仅通知被抄送与@提及的人员，需要知会需求提交人时请将其加入抄送
          </p>
        </div>

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={ccExecution.isPending}
          >
            取消
          </Button>
          <Button
            type="button"
            disabled={ccExecution.isPending}
            onClick={() => {
              void handleSubmit();
            }}
          >
            {ccExecution.isPending ? '发送中…' : '发送抄送'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
