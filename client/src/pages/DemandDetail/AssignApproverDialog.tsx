import { useEffect, useState } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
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
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form';
import { UserSelect } from '@/components/business-ui/user-select';
import { useAssignFirstApprover } from '@client/src/hooks/use-demands';
import { extractApiErrorMessage } from '@client/src/utils/api-error';
import type { AssignFirstApproverRequest } from '@shared/api.interface';

interface AssignApproverDialogProps {
  demandId: string;
  demandNo: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

const approverSchema = z.object({
  approverId: z.string().min(1, '请选择一级审批人'),
});

type ApproverFormData = z.infer<typeof approverSchema>;

/** 待指派审批需求：指定一级审批人后立即开始审批流程 */
const AssignApproverDialog = ({
  demandId,
  demandNo,
  open,
  onOpenChange,
}: AssignApproverDialogProps) => {
  const [head, setHead] = useState<string | null>(null);
  const assign = useAssignFirstApprover();
  const isPending = assign.isPending;
  const [submitError, setSubmitError] = useState<string | null>(null);

  const form = useForm<ApproverFormData>({
    resolver: zodResolver(approverSchema),
    defaultValues: { approverId: '' },
  });

  useEffect(() => {
    if (!open) return;
    setSubmitError(null);
    setHead(null);
    form.reset({ approverId: '' });
  }, [open, form]);

  const onSubmit = form.handleSubmit(async (data: ApproverFormData) => {
    if (isPending) return;
    const body: AssignFirstApproverRequest = { approverId: data.approverId, headId: head ?? undefined };
    try {
      await assign.mutateAsync({ id: demandId, body });
      toast.success('已指定审批人，需求进入审批');
      onOpenChange(false);
    } catch (error) {
      const message = extractApiErrorMessage(
        error,
        '指定审批人失败，请稍后重试',
      );
      setSubmitError(message);
      toast.error(message);
    }
  });

  return (
    <Dialog
      open={open}
      onOpenChange={(next: boolean) => {
        if (!isPending) onOpenChange(next);
      }}
    >
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>指定审批人</DialogTitle>
          <DialogDescription>
            {demandNo ? `${demandNo} · ` : ''}
            请补齐缺失人员。已从飞书匹配的人员不会被覆盖。
          </DialogDescription>
        </DialogHeader>

        <Form {...form}>
          <form onSubmit={onSubmit} className="space-y-4">
            <FormLabel>一级部门负责人（备用）</FormLabel>
            <UserSelect value={head} onChange={setHead} placeholder="选择一级部门负责人" />
            <FormField
              control={form.control}
              name="approverId"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>
                    直属上级（备用）{' '}
                    <span aria-hidden="true" className="text-destructive">
                      *
                    </span>
                  </FormLabel>
                  <FormControl>
                    <UserSelect
                      value={field.value.length > 0 ? field.value : null}
                      onChange={(value: string | null) =>
                        field.onChange(value ?? '')
                      }
                      placeholder="选择直属上级"
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            {submitError ? (
              <p className="text-[12px] text-destructive" role="alert">
                {submitError}
              </p>
            ) : (
              <p className="text-[11px] leading-4 text-muted-foreground">
                指定后需求进入「审批中」，审批人处理后继续流转。
              </p>
            )}

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => onOpenChange(false)}
                disabled={isPending}
              >
                取消
              </Button>
              <Button type="submit" disabled={isPending}>
                {isPending ? (
                  <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                ) : null}
                {isPending ? '提交中…' : '确认指定'}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
};

export default AssignApproverDialog;
