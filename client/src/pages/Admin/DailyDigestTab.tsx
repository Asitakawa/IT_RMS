import { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { BellRing, Send } from 'lucide-react';
import { toast } from 'sonner';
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
      if (result.skippedDisabled) {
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
      if (result.failedCount > 0) {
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
      <div className="space-y-6">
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

  return (
    <div className="space-y-6">
      <Card className="flex flex-wrap items-center gap-3 p-4">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-sm bg-primary/10 text-violet">
          <BellRing className="size-4.5" aria-hidden="true" />
        </span>
        <p className="text-[13px] text-muted-foreground">
          {data.enabled
            ? `已启用，每天 ${data.sendHour}:${String(data.sendMinute).padStart(2, '0')} 向有待办的处理人发送汇总`
            : '未启用，开启后将按设定时间发送每日待办汇总'}
          {data.lastSentDate ? (
            <>
              {'，上次发送 '}
              <span className="tnum font-semibold text-foreground">
                {data.lastSentDate}
              </span>
            </>
          ) : null}
        </p>
      </Card>

      <SectionCard title="每日待办汇总">
        <div className="space-y-5 p-5">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="min-w-0">
              <Label htmlFor="digest-enabled" className="text-[14px] font-medium">
                启用每日汇总
              </Label>
              <p className="mt-1 text-[12px] leading-relaxed text-muted-foreground">
                每天定时向审批人、评估人、执行人、验收人发送各自的待办数量汇总
              </p>
            </div>
            <Switch
              id="digest-enabled"
              checked={enabled}
              disabled={saveConfig.isPending}
              aria-label="启用每日汇总"
              onCheckedChange={(checked: boolean) => setEnabled(checked)}
            />
          </div>

          <div className="flex flex-wrap items-end gap-3">
            <div className="min-w-0 space-y-2">
              <Label htmlFor="digest-hour" className="text-[14px] font-medium">
                发送时间
              </Label>
              <div className="flex w-56 max-w-full items-center gap-2">
                <Select
                  value={String(sendHour)}
                  onValueChange={(value: string) => setSendHour(Number(value))}
                >
                  <SelectTrigger
                    id="digest-hour"
                    className="min-w-0 flex-1"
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
                    className="min-w-0 flex-1"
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
              时间粒度为 30 分钟，当天到点后由系统自动补发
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
            立即按当前待办发送一轮汇总通知，用于验证效果或临时提醒，不影响当日定时发送
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <Button
              variant="outline"
              onClick={() => sendNow.mutate()}
              disabled={sendNow.isPending}
              aria-label="立即发送待办汇总"
            >
              <Send className="size-4" aria-hidden="true" />
              {sendNow.isPending ? '发送中…' : '立即发送'}
            </Button>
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
