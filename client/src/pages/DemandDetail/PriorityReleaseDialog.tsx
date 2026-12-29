import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ChevronsUp } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { queuePriorityRelease } from '@client/src/api/demands';
import { extractApiErrorMessage } from '@client/src/utils/api-error';
import type { DemandDetail, DemandSummary } from '@shared/api.interface';

interface PriorityReleaseDialogProps {
  demand: DemandDetail;
}

/** 排队需求插队放行（admin+super_admin）：跳过排队直接进入 IT 评估 */
export const PriorityReleaseDialog = ({ demand }: PriorityReleaseDialogProps) => {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState<boolean>(false);
  const [comment, setComment] = useState<string>('');

  const release = useMutation<
    DemandSummary,
    unknown,
    { id: string; comment?: string }
  >({
    mutationFn: (params: { id: string; comment?: string }) =>
      queuePriorityRelease(params.id, params.comment),
    retry: false,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['demand', demand.id] });
      void queryClient.invalidateQueries({ queryKey: ['demands'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      void queryClient.invalidateQueries({ queryKey: ['myApprovals'] });
      void queryClient.invalidateQueries({ queryKey: ['gantt'] });
      void queryClient.invalidateQueries({ queryKey: ['demandTimeline'] });
    },
  });

  const handleConfirm = async (): Promise<void> => {
    try {
      await release.mutateAsync({
        id: demand.id,
        comment: comment.trim() ? comment.trim() : undefined,
      });
      toast.success('已优先放行，需求进入 IT 评估');
      setOpen(false);
      setComment('');
    } catch (error) {
      toast.error(extractApiErrorMessage(error, '优先放行失败，请稍后重试'));
    }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button className="w-full" aria-label="优先放行排队中的需求">
          <ChevronsUp className="size-4" aria-hidden="true" />
          优先放行
        </Button>
      </DialogTrigger>

      <DialogContent>
        <DialogHeader>
          <DialogTitle>优先放行该需求？</DialogTitle>
          <DialogDescription>
            该需求正在排队中，优先放行会跳过排队，直接进入 IT 评估。排在后面的需求顺序不受影响。
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-2">
          <Label htmlFor="priority-release-comment">放行说明</Label>
          <Textarea
            id="priority-release-comment"
            rows={3}
            maxLength={500}
            value={comment}
            placeholder="填写放行原因（可选），会记录在状态动态里"
            onChange={(event) => setComment(event.target.value)}
          />
        </div>

        <DialogFooter>
          <Button
            variant="outline"
            onClick={() => setOpen(false)}
            disabled={release.isPending}
          >
            取消
          </Button>
          <Button
            onClick={() => {
              void handleConfirm();
            }}
            disabled={release.isPending}
          >
            {release.isPending ? '放行中…' : '确认放行'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
