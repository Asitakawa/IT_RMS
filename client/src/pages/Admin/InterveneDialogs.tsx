import { useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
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
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { UserSelect } from '@client/src/components/business-ui/user-select';
import { useInterveneDemand } from '@client/src/hooks/use-approvals';
import { extractApiErrorMessage } from '@client/src/utils/api-error';
import { DEMAND_STATUSES, DEMAND_STATUS_LABELS } from '@shared/api.interface';
import type {
  DemandStatus,
  DemandSummary,
  InterveneRequest,
} from '@shared/api.interface';

const useInterveneRunner = () => {
  const mutation = useInterveneDemand();
  const run = (demandId: string, body: InterveneRequest, onDone: () => void) => {
    mutation.mutate(
      { demandId, body },
      {
        onSuccess: () => {
          toast.success('已执行，已记录操作日志');
          onDone();
        },
        onError: (error: unknown) => toast.error(extractApiErrorMessage(error)),
      },
    );
  };
  return { isPending: mutation.isPending, run };
};

const transferSchema = z.object({
  toUserId: z.string().min(1, '请选择新的审批人'),
  comment: z.string().max(200, '备注最多 200 个字符'),
});

const statusSchema = z.object({
  toStatus: z.enum(DEMAND_STATUSES),
  comment: z.string().max(200, '备注最多 200 个字符'),
});

interface TransferDialogProps {
  open: boolean;
  demand: DemandSummary | null;
  onOpenChange: (open: boolean) => void;
}

export const TransferDialog = ({ open, demand, onOpenChange }: TransferDialogProps) => {
  const { isPending, run } = useInterveneRunner();
  const form = useForm<z.infer<typeof transferSchema>>({
    resolver: zodResolver(transferSchema),
    defaultValues: { toUserId: '', comment: '' },
  });

  useEffect(() => {
    if (open) form.reset({ toUserId: '', comment: '' });
  }, [open, form]);

  const handleSubmit = form.handleSubmit((values: z.infer<typeof transferSchema>) => {
    if (!demand) return;
    run(
      demand.id,
      {
        action: 'transfer_current',
        toUserId: values.toUserId,
        comment: values.comment.trim() ? values.comment.trim() : undefined,
      },
      () => onOpenChange(false),
    );
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>改审批人</DialogTitle>
          <DialogDescription>
            {demand ? `${demand.demandNo} · ${demand.title}` : ''}
            ，当前待审批任务将转交给新的审批人处理。
          </DialogDescription>
        </DialogHeader>
        <Form {...form}>
          <form onSubmit={handleSubmit} className="space-y-4">
            <FormField
              control={form.control}
              name="toUserId"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>
                    新的审批人{' '}
                    <span aria-hidden="true" className="text-destructive">
                      *
                    </span>
                  </FormLabel>
                  <UserSelect
                    value={field.value ? field.value : null}
                    onChange={(value: string | null) => field.onChange(value ?? '')}
                    placeholder="请选择审批人"
                  />
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="comment"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>备注</FormLabel>
                  <FormControl>
                    <Textarea
                      rows={3}
                      placeholder="说明转交原因（可选，会记入状态日志）"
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
                disabled={isPending}
              >
                取消
              </Button>
              <Button type="submit" disabled={isPending}>
                {isPending ? '提交中…' : '确认转交'}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
};

interface SkipDialogProps {
  open: boolean;
  demand: DemandSummary | null;
  onOpenChange: (open: boolean) => void;
}

export const SkipDialog = ({ open, demand, onOpenChange }: SkipDialogProps) => {
  const { isPending, run } = useInterveneRunner();
  const [comment, setComment] = useState('');

  useEffect(() => {
    if (open) setComment('');
  }, [open]);

  const handleConfirm = () => {
    if (!demand) return;
    run(
      demand.id,
      {
        action: 'skip_current',
        comment: comment.trim() ? comment.trim() : undefined,
      },
      () => onOpenChange(false),
    );
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>跳过当前审批节点</DialogTitle>
          <DialogDescription>
            {demand ? `${demand.demandNo} · ${demand.title}` : ''}
            ，跳过后直接进入下一节点；已是最后一个节点时需求进入评估阶段。
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-1.5">
          <Label htmlFor="skip-comment">备注</Label>
          <Textarea
            id="skip-comment"
            rows={3}
            value={comment}
            onChange={(event) => setComment(event.target.value)}
            placeholder="说明跳过原因（可选，会记入状态日志）"
          />
        </div>
        <DialogFooter>
          <Button
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={isPending}
          >
            取消
          </Button>
          <Button onClick={handleConfirm} disabled={isPending}>
            {isPending ? '处理中…' : '确认跳过'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

interface StatusDialogProps {
  open: boolean;
  demand: DemandSummary | null;
  onOpenChange: (open: boolean) => void;
}

export const StatusDialog = ({ open, demand, onOpenChange }: StatusDialogProps) => {
  const { isPending, run } = useInterveneRunner();
  /** 可改目标状态：去掉当前状态与已废弃的分派阶段（scheduled） */
  const statusOptions = useMemo<DemandStatus[]>(() => {
    const currentId = demand?.status;
    return DEMAND_STATUSES.filter(
      (status: DemandStatus) => status !== currentId && status !== 'scheduled',
    );
  }, [demand?.status]);
  const defaultStatus: DemandStatus = statusOptions[0] ?? 'evaluating';
  const form = useForm<z.infer<typeof statusSchema>>({
    resolver: zodResolver(statusSchema),
    defaultValues: { toStatus: defaultStatus, comment: '' },
  });

  useEffect(() => {
    if (open) {
      form.reset({ toStatus: defaultStatus, comment: '' });
    }
  }, [open, defaultStatus, form]);

  const handleSubmit = form.handleSubmit((values: z.infer<typeof statusSchema>) => {
    if (!demand) return;
    run(
      demand.id,
      {
        action: 'change_status',
        toStatus: values.toStatus,
        comment: values.comment.trim() ? values.comment.trim() : undefined,
      },
      () => onOpenChange(false),
    );
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>修改需求状态</DialogTitle>
          <DialogDescription>
            {demand ? `${demand.demandNo} · ${demand.title}` : ''}
            ，手动改状态会写入状态日志，请确认与实际情况一致。
          </DialogDescription>
        </DialogHeader>
        <Form {...form}>
          <form onSubmit={handleSubmit} className="space-y-4">
            <FormField
              control={form.control}
              name="toStatus"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>
                    目标状态{' '}
                    <span aria-hidden="true" className="text-destructive">
                      *
                    </span>
                  </FormLabel>
                  <Select value={field.value} onValueChange={field.onChange}>
                    <FormControl>
                      <SelectTrigger>
                        <SelectValue placeholder="请选择状态" />
                      </SelectTrigger>
                    </FormControl>
                    <SelectContent>
                      {statusOptions.map((status: DemandStatus) => (
                        <SelectItem key={status} value={status}>
                          {DEMAND_STATUS_LABELS[status]}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {field.value === 'new' && (
                    <p className="text-xs text-violet">
                      改回审批中将按当前审批流重新生成全部审批任务，原待处理任务作废
                    </p>
                  )}
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="comment"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>备注</FormLabel>
                  <FormControl>
                    <Textarea
                      rows={3}
                      placeholder="说明改状态原因（可选，会记入状态日志）"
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
                disabled={isPending}
              >
                取消
              </Button>
              <Button type="submit" disabled={isPending}>
                {isPending ? '提交中…' : '确认修改'}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
};

interface TerminateDialogProps {
  demand: DemandSummary | null;
  onOpenChange: (open: boolean) => void;
}

export const TerminateDialog = ({ demand, onOpenChange }: TerminateDialogProps) => {
  const { isPending, run } = useInterveneRunner();
  const [reason, setReason] = useState('');
  const [showError, setShowError] = useState(false);

  useEffect(() => {
    setReason('');
    setShowError(false);
  }, [demand]);

  const trimmedReason = reason.trim();
  const canSubmit = trimmedReason.length >= 2 && !isPending;

  const handleConfirm = () => {
    if (!demand) return;
    if (trimmedReason.length < 2) {
      setShowError(true);
      return;
    }
    run(
      demand.id,
      { action: 'terminate', comment: trimmedReason },
      () => onOpenChange(false),
    );
  };

  return (
    <AlertDialog open={Boolean(demand)} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>终止需求</AlertDialogTitle>
          <AlertDialogDescription>
            {demand ? `${demand.demandNo} · ${demand.title}` : ''}
            ，终止后需求进入「已取消」，无法继续审批与执行。
          </AlertDialogDescription>
        </AlertDialogHeader>
        <div className="space-y-1.5">
          <Label htmlFor="terminate-reason">
            终止原因{' '}
            <span aria-hidden="true" className="text-destructive">
              *
            </span>
          </Label>
          <Textarea
            id="terminate-reason"
            rows={3}
            value={reason}
            onChange={(event) => {
              setReason(event.target.value);
              if (event.target.value.trim().length >= 2) setShowError(false);
            }}
            placeholder="请填写终止原因，至少 2 个字符"
          />
          {showError ? (
            <p className="text-[12px] text-destructive">
              请填写至少 2 个字符的终止原因
            </p>
          ) : null}
        </div>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={isPending}>取消</AlertDialogCancel>
          <AlertDialogAction
            className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            disabled={!canSubmit}
            onClick={(event) => {
              event.preventDefault();
              handleConfirm();
            }}
          >
            {isPending ? '终止中…' : '确认终止'}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
};
