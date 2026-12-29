import { useState } from 'react';
import { Send } from 'lucide-react';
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
import { useCcDemand } from '@client/src/hooks/use-demands';
import { extractApiErrorMessage } from '@client/src/utils/api-error';
import type { DemandDetail, DemandCcResponse } from '@shared/api.interface';
import { MentionInput, type MentionedUser } from './MentionInput';
import { showNotificationWarning } from './notify-feedback';

interface CcDemandDialogProps {
  demand: DemandDetail;
}

/** 需求级抄送：全程可用（含已归档），把需求信息抄送给指定人员并写状态动态 */
export const CcDemandDialog = ({ demand }: CcDemandDialogProps) => {
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState('');
  const [mentionedUsers, setMentionedUsers] = useState<MentionedUser[]>([]);
  const [ccUserIds, setCcUserIds] = useState<string[]>([]);
  const ccDemand = useCcDemand();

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
      const result: DemandCcResponse = await ccDemand.mutateAsync({
        id: demand.id,
        body: {
          note: trimmedNote || undefined,
          mentionedUserIds: mentionedIds.length > 0 ? mentionedIds : undefined,
          ccUserIds,
        },
      });
      toast.success('已发送抄送');
      showNotificationWarning(result);
      setOpen(false);
      setNote('');
      setMentionedUsers([]);
      setCcUserIds([]);
    } catch (error) {
      toast.error(extractApiErrorMessage(error, '抄送失败，请稍后重试'));
    }
  };

  return (
    <>
      <Button
        type="button"
        variant="outline"
        size="sm"
        aria-label="抄送需求"
        onClick={() => setOpen(true)}
      >
        <Send className="size-4" aria-hidden="true" />
        抄送
      </Button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90vh] max-w-md overflow-y-auto">
          <DialogHeader>
            <DialogTitle>抄送需求</DialogTitle>
            <DialogDescription className="line-clamp-2">
              {demand.demandNo} · {demand.title}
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
              抄送不限需求状态，已归档需求同样可发起；提交后仅通知被抄送与@提及的人员，抄送记录会写入状态动态
            </p>
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setOpen(false)}
              disabled={ccDemand.isPending}
            >
              取消
            </Button>
            <Button
              type="button"
              disabled={ccDemand.isPending}
              onClick={() => {
                void handleSubmit();
              }}
            >
              {ccDemand.isPending ? '发送中…' : '发送抄送'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
};
