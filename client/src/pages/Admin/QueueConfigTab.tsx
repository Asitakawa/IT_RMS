import { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ListOrdered } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { getQueueConfig, updateQueueConfig } from '@client/src/api/admin-config';
import { extractApiErrorMessage } from '@client/src/utils/api-error';
import type {
  QueueConfigResult,
  UpdateQueueConfigRequest,
} from '@shared/api.interface';
import { SectionCard, SectionSkeleton } from './AdminCommon';

const MIN_THRESHOLD: number = 1;
const MAX_THRESHOLD: number = 200;

const parseThreshold = (raw: string): number | null => {
  const trimmed: string = raw.trim();
  if (!/^\d+$/u.test(trimmed)) {
    return null;
  }
  const value: number = Number(trimmed);
  if (value < MIN_THRESHOLD || value > MAX_THRESHOLD) {
    return null;
  }
  return value;
};

/** 排队设置：机制开关 + 同时处理上限阈值 */
const QueueConfigTab = () => {
  const queryClient = useQueryClient();
  const { data, isLoading, isError, error, refetch } = useQuery<QueueConfigResult>({
    queryKey: ['queue-config'],
    queryFn: getQueueConfig,
  });

  const [enabled, setEnabled] = useState<boolean>(false);
  const [thresholdInput, setThresholdInput] = useState<string>('');
  const [thresholdError, setThresholdError] = useState<string | null>(null);
  /** 已同步到表单的服务端值签名：后台重新拉取但服务端值未变时不覆盖正在编辑的内容 */
  const syncedSignature = useRef<string | null>(null);

  useEffect(() => {
    if (!data) return;
    const signature: string = `${data.enabled}|${data.threshold}`;
    if (syncedSignature.current === signature) return;
    syncedSignature.current = signature;
    setEnabled(data.enabled);
    setThresholdInput(String(data.threshold));
    setThresholdError(null);
  }, [data]);

  const saveConfig = useMutation<
    QueueConfigResult,
    unknown,
    UpdateQueueConfigRequest
  >({
    mutationFn: (body: UpdateQueueConfigRequest) => updateQueueConfig(body),
    retry: false,
    onSuccess: (result: QueueConfigResult) => {
      syncedSignature.current = `${result.enabled}|${result.threshold}`;
      setEnabled(result.enabled);
      setThresholdInput(String(result.threshold));
      toast.success('排队设置已保存');
      void queryClient.invalidateQueries({ queryKey: ['queue-config'] });
    },
    onError: (mutationError: unknown) => {
      toast.error(extractApiErrorMessage(mutationError, '保存失败，请稍后重试'));
    },
  });

  const handleSave = (): void => {
    const threshold: number | null = parseThreshold(thresholdInput);
    if (threshold === null) {
      setThresholdError('同时处理上限需为 1-200 的整数');
      return;
    }
    setThresholdError(null);
    saveConfig.mutate({ enabled, threshold });
  };

  if (isError) {
    return (
      <Card className="p-6">
        <p className="text-[13px] text-destructive">
          {extractApiErrorMessage(error, '排队设置加载失败，请稍后重试')}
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
        <SectionCard title="排队机制">
          <SectionSkeleton rows={3} />
        </SectionCard>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <Card className="flex flex-wrap items-center gap-3 p-4">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-sm bg-primary/10 text-violet">
          <ListOrdered className="size-4.5" aria-hidden="true" />
        </span>
        <p className="text-[13px] text-muted-foreground">
          当前正在处理{' '}
          <span className="tnum font-semibold text-foreground">{data.processingCount}</span>{' '}
          个 / 排队中{' '}
          <span className="tnum font-semibold text-foreground">{data.queuedCount}</span> 个
        </p>
      </Card>

      <SectionCard title="排队机制">
        <div className="space-y-5 p-5">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="min-w-0">
              <Label htmlFor="queue-enabled" className="text-[14px] font-medium">
                启用排队机制
              </Label>
              <p className="mt-1 text-[12px] leading-relaxed text-muted-foreground">
                关闭后新通过审批的需求不再排队，直接进入评估
              </p>
            </div>
            <Switch
              id="queue-enabled"
              checked={enabled}
              disabled={saveConfig.isPending}
              aria-label="启用排队机制"
              onCheckedChange={(checked: boolean) => setEnabled(checked)}
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="queue-threshold" className="text-[14px] font-medium">
              同时处理上限
            </Label>
            <Input
              id="queue-threshold"
              type="number"
              inputMode="numeric"
              min={MIN_THRESHOLD}
              max={MAX_THRESHOLD}
              step={1}
              className="max-w-[200px]"
              value={thresholdInput}
              aria-invalid={thresholdError !== null}
              disabled={saveConfig.isPending}
              onChange={(event) => {
                setThresholdInput(event.target.value);
                setThresholdError(null);
              }}
            />
            {thresholdError ? (
              <p className="text-[12px] text-destructive">{thresholdError}</p>
            ) : (
              <p className="text-[12px] text-muted-foreground">
                评估中、执行中、待验收的需求合计达到该值时，新通过审批的需求进入排队
              </p>
            )}
          </div>

          <p className="tnum text-[12px] text-muted-foreground">
            可设置范围 {MIN_THRESHOLD}-{MAX_THRESHOLD}（整数）
          </p>

          <div className="flex justify-end">
            <Button
              onClick={handleSave}
              disabled={saveConfig.isPending}
              aria-label="保存排队设置"
            >
              {saveConfig.isPending ? '保存中…' : '保存设置'}
            </Button>
          </div>
        </div>
      </SectionCard>
    </div>
  );
};

export default QueueConfigTab;
