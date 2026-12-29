import { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { BellRing, Send } from 'lucide-react';
import { toast } from 'sonner';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from '@/components/ui/alert-dialog';
import { digestClock, digestDay, digestTime, nextDigestSlot } from '@shared/digest-schedule';
import { calendarYears } from '@shared/workday-calendar';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import {
  getDailyDigestConfig,
  sendDailyDigestNow,
  updateDailyDigestConfig,
} from '@client/src/api/daily-digest';
import { extractApiErrorMessage } from '@client/src/utils/api-error';
import type {
  DailyDigestConfigResult,
  DailyDigestSendResult,
  UpdateDailyDigestConfigRequest,
} from '@shared/api.interface';
import { SectionCard, SectionSkeleton } from './AdminCommon';

const HOUR_OPTIONS: number[] = Array.from(
  { length: 24 },
  (_, index: number): number => index,
);
const MINUTE_OPTIONS: number[] = [0, 30];

const formatMinute = (minute: number): string =>
  `${String(minute).padStart(2, '0')} 分`;

/** 每日待办汇总：定时开关 + 发送时间设置 + 手动立即发送 */
const DailyDigestTab = () => {
  const queryClient = useQueryClient();
  const { data, isLoading, isError, error, refetch } =
    useQuery<DailyDigestConfigResult>({
      queryKey: ['daily-digest-config'],
      queryFn: getDailyDigestConfig,
      refetchInterval: 60_000,
    });

  const [enabled, setEnabled] = useState<boolean>(false);
  const [sendHour, setSendHour] = useState<number>(9);
  const [sendMinute, setSendMinute] = useState<number>(0);
  /** 已同步到表单的服务端值签名：后台重新拉取但服务端值未变时不覆盖正在编辑的内容 */
  const syncedSignature = useRef<string | null>(null);
  const [sendSummary, setSendSummary] = useState<string | null>(null);

  useEffect(() => {
    if (!data) return;
    const signature: string = `${data.enabled}|${data.sendHour}|${data.sendMinute}`;
    if (syncedSignature.current === signature) return;
    syncedSignature.current = signature;
    setEnabled(data.enabled);
    setSendHour(data.sendHour);
    setSendMinute(data.sendMinute);
  }, [data]);

  const saveConfig = useMutation<
    DailyDigestConfigResult,
    unknown,
    UpdateDailyDigestConfigRequest
  >({
    mutationFn: (body: UpdateDailyDigestConfigRequest) =>
      updateDailyDigestConfig(body),
    retry: false,
    onSuccess: (result: DailyDigestConfigResult) => {
      syncedSignature.current = `${result.enabled}|${result.sendHour}|${result.sendMinute}`;
      setEnabled(result.enabled);
      setSendHour(result.sendHour);
      setSendMinute(result.sendMinute);
      toast.success('每日待办设置已保存');
      void queryClient.invalidateQueries({ queryKey: ['daily-digest-config'] });
    },
    onError: (mutationError: unknown) => {
      toast.error(
        extractApiErrorMessage(mutationError, '保存失败，请稍后重试'),
      );
    },
  });

  const sendNow = useMutation<DailyDigestSendResult, unknown, void>({
    mutationFn: () => sendDailyDigestNow(),
    retry: false,
    onSuccess: (result: DailyDigestSendResult) => {
      if (result.skippedDisabled && result.sentCount === 0 && result.failedCount === 0) {
        setSendSummary('通知触发器「每日待办提醒」已关闭，本次未发送');
        toast.warning('通知触发器已关闭，本次未发送');
        return;
      }
      const summary: string =
        result.userCount === 0
          ? '当前无人有待办，本次未发送'
          : `本次通知 ${result.userCount} 人，成功 ${result.sentCount} 条` +
            (result.failedCount > 0 ? `，失败 ${result.failedCount} 条` : '');
      setSendSummary(summary);
      if (result.failedCount > 0 || result.skippedDisabled) {
        toast.warning(summary);
      } else if (result.userCount > 0) {
        toast.success(summary);
      } else {
        toast.info(summary);
      }
    },
    onError: (mutationError: unknown) => {
      toast.error(
        extractApiErrorMessage(mutationError, '发送失败，请稍后重试'),
      );
    },
  });

  if (isError) {
    return (
      <Card className="p-6">
        <p className="text-[13px] text-destructive">
          {extractApiErrorMessage(error, '每日待办设置加载失败，请稍后重试')}
        </p>
        <Button
          variant="outline"
          size="sm"
          className="mt-3"
          onClick={() => {
            void refetch();
          }}
        >
          重新加载
        </Button>
      </Card>
    );
  }

  if (isLoading || !data) {
    return (
      <div className="space-y-5">
        <Card>
          <SectionSkeleton rows={1} />
        </Card>
        <SectionCard title="每日待办汇总">
          <SectionSkeleton rows={3} />
        </SectionCard>
        <SectionCard title="手动发送">
          <SectionSkeleton rows={2} />
        </SectionCard>
      </div>
    );
  }

  const now = digestClock();
  const day = digestDay(now.dateStr);
  const next = nextDigestSlot(sendHour, sendMinute, data.lastSentDate, now);
  const dirty = enabled !== data.enabled || sendHour !== data.sendHour || sendMinute !== data.sendMinute;
  const triggerOff = data.triggerEnabled === false;
  return (
    <div className="space-y-6">
      <Card className="flex flex-wrap items-center gap-3 border-primary/10 bg-primary/5 p-4">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-sm bg-primary/10 text-violet">
          <BellRing className="size-4.5" aria-hidden="true" />
        </span>
        <p className="min-w-0 flex-1 text-[13px] text-violet">
          {triggerOff
            ? '通知触发器已关闭，自动和手动提醒均不会发送'
            : data.enabled
              ? `已启用 · 每个工作日 ${digestTime(data.sendHour, data.sendMinute)}（北京时间）`
              : '自动提醒已关闭'}
          {data.lastSentDate ? (
            <>
              {' · 最近定时处理 '}
              <span className="tnum font-semibold text-foreground">
                {data.lastSentDate}
              </span>
            </>
          ) : null}
        </p>
      </Card>

      <SectionCard title="每日待办汇总">
        <div className="space-y-5 p-5">
          <div className="flex items-start justify-between gap-4 border-b border-border/70 pb-5">
            <div className="min-w-0">
              <Label htmlFor="digest-enabled" className="text-[14px] font-medium">
                工作日自动提醒
              </Label>
              <p className="mt-1 text-[12px] leading-relaxed text-muted-foreground">
                登机口机器人只向有待办的审批人、评估人、执行人和验收人私发各自的汇总。
              </p>
            </div>
            <Switch
              id="digest-enabled"
              checked={enabled}
              disabled={saveConfig.isPending}
              aria-label="工作日自动提醒"
              onCheckedChange={(checked: boolean) => setEnabled(checked)}
            />
          </div>

          <div className="flex flex-wrap items-end gap-3">
            <div className="space-y-2">
              <Label htmlFor="digest-hour" className="text-[14px] font-medium">
                发送时间
              </Label>
              <div className="flex items-center gap-2">
                <Select
                  value={String(sendHour)}
                  onValueChange={(value: string) => setSendHour(Number(value))}
                >
                  <SelectTrigger
                    id="digest-hour"
                    className="w-[104px]"
                    aria-label="发送时间小时"
                    disabled={saveConfig.isPending}
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {HOUR_OPTIONS.map((hour: number) => (
                      <SelectItem key={hour} value={String(hour)}>
                        {`${hour} 点`}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Select
                  value={String(sendMinute)}
                  onValueChange={(value: string) => setSendMinute(Number(value))}
                >
                  <SelectTrigger
                    id="digest-minute"
                    className="w-[104px]"
                    aria-label="发送时间分钟"
                    disabled={saveConfig.isPending}
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {MINUTE_OPTIONS.map((minute: number) => (
                      <SelectItem key={minute} value={String(minute)}>
                        {formatMinute(minute)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <p className="text-[12px] text-muted-foreground">
              北京时间，每半小时检查一次。错过设定时间仅在当天补发。
            </p>
          </div>

          <div className="space-y-1.5 rounded-sm bg-muted px-4 py-3 text-[13px]" aria-live="polite">
            <p className="font-medium">
              {dirty ? '保存后 · ' : ''}
              {!enabled ? '自动提醒关闭' : triggerOff ? '请先启用每日待办通知触发器'
                : next ? `预计下次提醒  ${next}` : '缺少下个工作日的日历，请更新节假日安排'}
            </p>
            <p className="text-[12px] leading-relaxed text-muted-foreground">
              {day === 'rest_day' ? '今天休息，自动提醒已跳过。' : ''}
              周末和法定节假日跳过，调休补班日照常提醒。已收录 {calendarYears.join('、')} 年日历，未收录年份暂停自动提醒。
            </p>
          </div>
          <div className="flex justify-end">
            <Button
              onClick={() => saveConfig.mutate({ enabled, sendHour, sendMinute })}
              disabled={saveConfig.isPending}
              aria-label="保存每日待办设置"
            >
              {saveConfig.isPending ? '保存中…' : '保存设置'}
            </Button>
          </div>
        </div>
      </SectionCard>

      <SectionCard title="手动发送">
        <div className="space-y-4 p-5">
          <p className="text-[12px] leading-relaxed text-muted-foreground">
            立即发送会通知所有当前有待办的人。休息日和自动提醒关闭时也能发送，当天的定时提醒仍会按计划执行。
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <AlertDialog>
              <AlertDialogTrigger asChild>
                <Button variant="outline" disabled={sendNow.isPending || triggerOff} aria-label="立即发送待办汇总">
                  <Send className="size-4" aria-hidden="true" />
                  {sendNow.isPending ? '发送中…' : '立即发送'}
                </Button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>立即通知所有有待办的人？</AlertDialogTitle>
                  <AlertDialogDescription>
                    {day === 'rest_day' ? '今天是休息日。' : day === 'missing_calendar' ? '今天缺少节假日日历。' : ''}
                    登机口机器人将向每位待办人发送真实飞书私聊。手动发送不会取消今天的自动提醒，可能重复通知。
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>取消</AlertDialogCancel>
                  <AlertDialogAction disabled={sendNow.isPending || triggerOff} onClick={() => sendNow.mutate()}>
                    确认发送
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
            {sendSummary ? (
              <span className="text-[13px] text-muted-foreground">
                {sendSummary}
              </span>
            ) : null}
          </div>
        </div>
      </SectionCard>
    </div>
  );
};

export default DailyDigestTab;
