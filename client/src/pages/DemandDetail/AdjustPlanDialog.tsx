import { useState, type FormEvent } from 'react';
import { isAxiosError } from 'axios';
import { CalendarClock } from 'lucide-react';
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
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useUpdateDemandPlan } from '@client/src/hooks/use-demands';
import { extractApiErrorMessage } from '@client/src/utils/api-error';
import type { DemandDetail } from '@shared/api.interface';
import { parseDate, toDayKey } from '@shared/workday-calendar';
import { formatDate } from './utils';

function validDate(value: string): boolean {
  const date = parseDate(value);
  return date !== null && toDayKey(date) === value;
}

export function AdjustPlanDialog({ demand }: { demand: DemandDetail }) {
  const update = useUpdateDemandPlan();
  // 始终按打开弹窗时的版本保存，避免后台重新获取数据后覆盖他人更改。
  const [original, setOriginal] = useState<DemandDetail | null>(null);
  const [hours, setHours] = useState('');
  const [launch, setLaunch] = useState('');
  const onOpenChange = (open: boolean) => {
    if (update.isPending) return;
    setOriginal(open ? demand : null);
    if (open) {
      setHours(String(demand.estimatedWorkload ?? ''));
      setLaunch(demand.plannedLaunchDate ?? '');
    }
  };

  const today = new Date(Date.now() + 8 * 3600_000).toISOString().slice(0, 10);
  const earliest = demand.executions.reduce((min, task) => {
    const start = task.planStart;
    return task.status !== 'done' && start && start > min && validDate(start) ? start : min;
  }, today);
  const dateChanged = original !== null && launch !== original.plannedLaunchDate;
  const changed = dateChanged || Number(hours) !== original?.estimatedWorkload;
  const hoursInvalid = !/^[1-9]\d{0,2}$/.test(hours);
  const dateError = !validDate(launch)
    ? '请选择有效日期'
    : dateChanged && launch < earliest
      ? `新上线日期不能早于 ${earliest}`
      : null;
  const stale = original !== null && original.updatedAt !== demand.updatedAt;
  const canSave = changed && !hoursInvalid && !dateError && !stale && !update.isPending;

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!original || !canSave) return;
    try {
      await update.mutateAsync({
        id: original.id,
        body: {
          estimatedWorkload: Number(hours),
          plannedLaunchDate: launch,
          expectedUpdatedAt: original.updatedAt,
        },
      });
      setOriginal(null);
      toast.success('执行计划已更新，工时统计将按新计划计算');
    } catch (error) {
      if (isAxiosError(error) && error.response?.status === 409) {
        setOriginal(null);
        toast.error('需求已发生变化，请核对最新计划后再调整');
        return;
      }
      toast.error(extractApiErrorMessage(error, '保存失败，请检查权限和填写内容后重试'));
    }
  };

  return (
    <Dialog open={original !== null} onOpenChange={onOpenChange}>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-sm border border-border bg-muted/40 p-3">
        <dl className="flex flex-wrap gap-x-5 gap-y-2 text-xs text-muted-foreground">
          <div>
            <dt>预期工时</dt>
            <dd className="tnum mt-1 text-sm font-semibold text-foreground">
              {demand.estimatedWorkload === null ? '—' : `${demand.estimatedWorkload} 小时`}
            </dd>
          </div>
          <div>
            <dt>计划上线</dt>
            <dd className="tnum mt-1 text-sm font-semibold text-foreground">
              {formatDate(demand.plannedLaunchDate)}
            </dd>
          </div>
        </dl>
        <DialogTrigger asChild>
          <Button type="button" size="sm" className="max-sm:w-full">
            <CalendarClock aria-hidden="true" />
            调整计划
          </Button>
        </DialogTrigger>
      </div>
      <DialogContent
        className="max-h-[90dvh] overflow-y-auto p-5 sm:p-6"
        showCloseButton={!update.isPending}
      >
        <DialogHeader className="pr-6 text-left">
          <DialogTitle>调整执行计划</DialogTitle>
          <DialogDescription className="break-all">
            {demand.demandNo} · {demand.title}
          </DialogDescription>
        </DialogHeader>
        <form noValidate onSubmit={submit} className="min-w-0 space-y-5">
          <div className="grid min-w-0 gap-4 sm:grid-cols-2">
            <div className="min-w-0 space-y-2">
              <Label htmlFor="plan-hours">预期工时（小时）</Label>
              <Input
                id="plan-hours"
                className="tnum"
                type="number"
                inputMode="numeric"
                min={1}
                max={999}
                step={1}
                required
                value={hours}
                disabled={update.isPending}
                onChange={(event) => setHours(event.target.value)}
                aria-invalid={hoursInvalid}
                aria-describedby="plan-hours-hint"
              />
              <p
                id="plan-hours-hint"
                className={hoursInvalid ? 'text-xs text-destructive' : 'text-xs text-muted-foreground'}
              >
                {hoursInvalid
                  ? '请输入 1 至 999 的整数'
                  : `原计划 ${original?.estimatedWorkload ?? '—'} 小时`}
              </p>
            </div>
            <div className="min-w-0 space-y-2">
              <Label htmlFor="plan-launch">计划上线日期</Label>
              <Input
                id="plan-launch"
                className="tnum"
                type="date"
                min={dateChanged || launch >= earliest ? earliest : undefined}
                required
                value={launch}
                disabled={update.isPending}
                onChange={(event) => setLaunch(event.target.value)}
                aria-invalid={Boolean(dateError)}
                aria-describedby="plan-launch-hint"
              />
              <p
                id="plan-launch-hint"
                className={dateError ? 'text-xs text-destructive' : 'text-xs text-muted-foreground'}
              >
                {dateError ?? `原计划 ${formatDate(original?.plannedLaunchDate)}`}
              </p>
            </div>
          </div>
          <p className="rounded-sm bg-muted/60 p-3 text-xs leading-relaxed text-muted-foreground">
            {dateChanged
              ? '未完成任务将同步新的上线日期，单独设置且更早的截止日会保留。已完成任务和已填实际工时保持不变。'
              : '可单独修改一项。预期工时为整条需求的总工时，改动日期会重新分配跨月工时。'}
          </p>
          {stale && !update.isPending && (
            <p role="alert" className="text-sm text-destructive">
              需求已更新，请关闭并重新打开弹窗，核对最新计划。
            </p>
          )}
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={update.isPending}
              onClick={() => onOpenChange(false)}
            >
              取消
            </Button>
            <Button type="submit" disabled={!canSave}>
              {update.isPending ? '保存中…' : '保存计划'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
