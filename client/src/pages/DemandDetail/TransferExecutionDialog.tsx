import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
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
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form';
import { Textarea } from '@/components/ui/textarea';
import { UserSelect } from '@/components/business-ui/user-select';
import { useTransferExecution } from '@client/src/hooks/use-executions';
import { extractApiErrorMessage } from '@client/src/utils/api-error';
import type { ExecutionItem, TransferExecutionRequest } from '@shared/api.interface';

interface TransferExecutionDialogProps {
  execution: ExecutionItem;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

const transferSchema = z.object({
  toUserId: z.string().min(1, '请选择新执行人'),
  comment: z.string().trim().max(500, '转交说明不超过 500 字'),
});

type TransferFormData = z.infer<typeof transferSchema>;

export const TransferExecutionDialog = ({
  execution,
  open,
  onOpenChange,
}: TransferExecutionDialogProps) => {
  const transfer = useTransferExecution();

  const form = useForm<TransferFormData>({
    resolver: zodResolver(transferSchema),
    defaultValues: { toUserId: '', comment: '' },
  });

  const onSubmit = form.handleSubmit(async (data: TransferFormData) => {
    if (data.toUserId === execution.assigneeId) {
      form.setError('toUserId', { message: '转交对象不能是当前执行人' });
      return;
    }
    const body: TransferExecutionRequest = { toUserId: data.toUserId };
    if (data.comment.trim()) {
      body.comment = data.comment.trim();
    }
    try {
      await transfer.mutateAsync({ id: execution.id, body });
      toast.success('执行任务已转交');
      form.reset({ toUserId: '', comment: '' });
      onOpenChange(false);
    } catch (error) {
      toast.error(extractApiErrorMessage(error, '转交失败，请稍后重试'));
    }
  });

  return (
    <Dialog
      open={open}
      onOpenChange={(next: boolean) => {
        if (!next) form.reset({ toUserId: '', comment: '' });
        onOpenChange(next);
      }}
    >
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>转交执行任务</DialogTitle>
          <DialogDescription>
            {execution.taskTitle} · 当前执行人转交后将收到通知
          </DialogDescription>
        </DialogHeader>

        <Form {...form}>
          <form onSubmit={onSubmit} className="space-y-4">
            <FormField
              control={form.control}
              name="toUserId"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>
                    新执行人 <span aria-hidden="true" className="text-destructive">*</span>
                  </FormLabel>
                  <FormControl>
                    <UserSelect
                      value={field.value ? field.value : null}
                      onChange={(value: string | null) => field.onChange(value ?? '')}
                      placeholder="请选择新执行人"
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="comment"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>转交说明</FormLabel>
                  <FormControl>
                    <Textarea
                      rows={3}
                      maxLength={500}
                      placeholder="说明为什么转交、需要接手人注意什么"
                      {...field}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => onOpenChange(false)}
                disabled={transfer.isPending}
              >
                取消
              </Button>
              <Button type="submit" disabled={transfer.isPending}>
                {transfer.isPending ? '转交中…' : '确认转交'}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
};
