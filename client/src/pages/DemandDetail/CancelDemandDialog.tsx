import { useState } from 'react';
import { Ban } from 'lucide-react';
import { toast } from 'sonner';
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { useCancelDemand } from '@client/src/hooks/use-demands';
import { extractApiErrorMessage } from '@client/src/utils/api-error';
import type { DemandDetail } from '@shared/api.interface';

interface CancelDemandDialogProps {
  demand: DemandDetail;
}

export const CancelDemandDialog = ({ demand }: CancelDemandDialogProps) => {
  const [open, setOpen] = useState<boolean>(false);
  const [comment, setComment] = useState<string>('');
  const cancelDemand = useCancelDemand();

  const handleConfirm = async () => {
    try {
      await cancelDemand.mutateAsync({
        id: demand.id,
        comment: comment.trim() ? comment.trim() : undefined,
      });
      toast.success('需求已撤销，不再继续流转');
      setOpen(false);
      setComment('');
    } catch (error) {
      toast.error(extractApiErrorMessage(error, '撤销失败，请稍后重试'));
    }
  };

  return (
    <AlertDialog open={open} onOpenChange={setOpen}>
      <AlertDialogTrigger asChild>
        <Button variant="outline" className="w-full text-destructive">
          <Ban aria-hidden="true" />
          撤销需求
        </Button>
      </AlertDialogTrigger>

      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>确认撤销该需求？</AlertDialogTitle>
          <AlertDialogDescription>
            撤销后需求不再继续流转，审批与执行任务同时停止。该操作不可恢复。
          </AlertDialogDescription>
        </AlertDialogHeader>

        <div className="space-y-2">
          <Label htmlFor="cancel-comment">撤销原因</Label>
          <Textarea
            id="cancel-comment"
            rows={3}
            maxLength={500}
            value={comment}
            placeholder="填写撤销原因（可选），方便 IT 团队了解背景"
            onChange={(event) => setComment(event.target.value)}
          />
        </div>

        <AlertDialogFooter>
          <AlertDialogCancel disabled={cancelDemand.isPending}>再想想</AlertDialogCancel>
          <Button
            variant="destructive"
            onClick={handleConfirm}
            disabled={cancelDemand.isPending}
          >
            {cancelDemand.isPending ? '撤销中…' : '确认撤销'}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
};
