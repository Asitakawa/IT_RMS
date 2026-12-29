import { useRef, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { batchCcDemands } from '@client/src/api/demands';
import { UserSelect } from '@/components/business-ui/user-select';
import { Button } from '@/components/ui/button';
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { extractApiErrorMessage } from '@client/src/utils/api-error';
import type { DemandSummary } from '@shared/api.interface';
import { MAX_BATCH_CC_DEMANDS, MAX_BATCH_CC_RECIPIENTS } from '@shared/api.interface';

interface BatchCcDialogProps {
  demands: DemandSummary[];
  onClose: () => void;
  onComplete: () => void;
}

export const BatchCcDialog = ({ demands, onClose, onComplete }: BatchCcDialogProps) => {
  const queryClient = useQueryClient();
  const [recipients, setRecipients] = useState<string[]>([]);
  const [note, setNote] = useState('');
  const requestId = useRef<string | undefined>(undefined);
  const configuredOrigin = import.meta.env.VITE_APP_PUBLIC_ORIGIN?.replace(/\/+$/u, '');
  const isPreview = configuredOrigin ? window.location.origin !== configuredOrigin : import.meta.env.DEV;
  const batch = useMutation({
    mutationFn: () => {
      requestId.current ??= crypto.randomUUID();
      return batchCcDemands({
        requestId: requestId.current,
        demandIds: demands.map(demand => demand.id),
        ccUserIds: recipients,
        note: note.trim() || undefined,
      });
    },
    onSuccess: result => {
      if (result.mode === 'preview') {
        toast.success(`已验证 ${result.demandCount} 条需求，未发出消息`);
      } else {
        toast.success(`${result.demandCount} 条需求已加入收件人的「抄送我」`);
        if (result.notification?.status === 'skipped_disabled') {
          toast.info('「需求抄送」通知已关闭，本次仅写入站内收件箱');
        } else if (result.notification?.status === 'failed') {
          toast.warning(`飞书未确认全部送达，已确认 ${result.notification.receiverCount} 人`);
        }
        void queryClient.invalidateQueries({ queryKey: ['cc-inbox'] });
      }
      onComplete();
    },
    onError: error => toast.error(extractApiErrorMessage(error, '批量抄送失败，请重试')),
  });

  const canSend = demands.length > 0 && demands.length <= MAX_BATCH_CC_DEMANDS &&
    recipients.length > 0 && recipients.length <= MAX_BATCH_CC_RECIPIENTS;

  return (
    <Dialog open onOpenChange={open => { if (!open && !batch.isPending) onClose(); }}>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>批量抄送需求</DialogTitle>
          <DialogDescription>已选择 {demands.length} 条需求，收件人可查看这些需求的详情。</DialogDescription>
        </DialogHeader>
        <ul className="max-h-40 min-w-0 divide-y divide-border overflow-y-auto overscroll-contain rounded-md border border-border px-3 text-sm">
          {demands.map(demand => (
            <li key={demand.id} className="py-2 [overflow-wrap:anywhere]">
              <span className="mr-2 text-xs text-muted-foreground">{demand.demandNo}</span>
              {demand.title}
            </li>
          ))}
        </ul>
        {demands.length > MAX_BATCH_CC_DEMANDS && (
          <p role="alert" className="text-sm text-destructive">每次最多抄送 {MAX_BATCH_CC_DEMANDS} 条需求，请减少勾选。</p>
        )}
        <div className="space-y-2">
          <p className="text-sm font-medium">抄送给 · {recipients.length} / {MAX_BATCH_CC_RECIPIENTS}</p>
          <UserSelect
            multiple
            value={recipients}
            disabled={batch.isPending}
            placeholder="搜索飞书同事，可多选"
            onChange={(ids: string[]) => {
              requestId.current = undefined;
              setRecipients([...new Set(ids)]);
            }}
          />
          {recipients.length > MAX_BATCH_CC_RECIPIENTS && (
            <p role="alert" className="text-sm text-destructive">每次最多选择 {MAX_BATCH_CC_RECIPIENTS} 人。</p>
          )}
        </div>
        <div className="space-y-2">
          <Label htmlFor="batch-cc-note">抄送说明（选填）</Label>
          <Textarea
            id="batch-cc-note" value={note} maxLength={1000} rows={3}
            disabled={batch.isPending}
            placeholder="说明这批需求需要对方了解的事项"
            onChange={event => {
              requestId.current = undefined;
              setNote(event.target.value);
            }}
          />
        </div>
        {isPreview && (
          <p className="rounded-md bg-muted px-3 py-2 text-sm text-muted-foreground">
            开发预览仅校验本次选择，不会写入收件箱或发送飞书消息。
          </p>
        )}
        <DialogFooter>
          <Button type="button" variant="outline" disabled={batch.isPending} onClick={onClose}>取消</Button>
          <Button type="button" disabled={!canSend || batch.isPending} onClick={() => batch.mutate()}>
            {batch.isPending ? '处理中…' : isPreview ? '验证批量抄送' : '发送批量抄送'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
