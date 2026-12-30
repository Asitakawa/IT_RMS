import { useState, type FormEvent } from 'react';
import { isAxiosError } from 'axios';
import { CalendarClock } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { UserDisplay } from '@/components/business-ui/user-display';
import { allocateTaskHours } from '@shared/task-hours';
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
  const [individual, setIndividual] = useState<Record<string, string>>({});
  const [launch, setLaunch] = useState('');
  const onOpenChange = (open: boolean) => {
    if (update.isPending) return;
    setOriginal(open ? demand : null);
    if (open) {
      setHours(String(demand.estimatedWorkload ?? ''));
      setIndividual(Object.fromEntries(demand.executions.map(task => [task.id, String(task.estimatedHours ?? '')])));
      setLaunch(demand.plannedLaunchDate ?? '');
    }
  };

  const today = new Date(Date.now() + 8 * 3600_000).toISOString().slice(0, 10);
  const earliest = demand.executions.reduce((min, task) => {
    const start = task.planStart;
    return task.status !== 'done' && start && start > min && validDate(start) ? start : min;
  }, today);
  const dateChanged = original !== null && launch !== original.plannedLaunchDate;
  const entries = (original?.executions ?? []).filter(task => task.status !== 'done');
  const allocations = entries.map(task => ({
    executionId: task.id, assigneeId: task.assigneeId,
    estimatedHours: individual[task.id] ? Number(individual[task.id]) : null,
  }));
  const splitChanged = entries.some((task, index) =>
    (task.estimatedHours ?? null) !== allocations[index].estimatedHours);
  const changed = dateChanged || Number(hours) !== original?.estimatedWorkload || splitChanged;
  const hoursInvalid = !/^[1-9]\d{0,2}$/.test(hours);
  const invalidEntry = (value: string) => Boolean(value) && !/^[1-9]\d{0,2}$/.test(value);
  const plan = allocateTaskHours(hoursInvalid ? 0 : Number(hours), (original?.executions ?? []).map(task => ({
    ...task, estimatedHours: !individual[task.id] || invalidEntry(individual[task.id])
      ? null : Number(individual[task.id]),
  })));
  const splitError = entries.some(task => invalidEntry(individual[task.id]))
    ? '个人预期请填写 1 至 999 的整数，留空则自动分配。'
    : hoursInvalid ? null : plan.error;
  const dateError = !validDate(launch)
    ? '请选择有效日期'
    : dateChanged && launch < earliest
      ? `新上线日期不能早于 ${earliest}`
      : null;
  const stale = original !== null && original.updatedAt !== demand.updatedAt;
  const canSave = changed && !hoursInvalid && !splitError && !dateError && !stale && !update.isPending;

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
          allocations,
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
            <dt>整单预期</dt>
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
              <Label htmlFor="plan-hours">整单预期（小时）</Label>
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
          {original && (original.executions.length > 1 || entries[0]?.estimatedHours != null) && (
            <fieldset className="min-w-0 space-y-3 rounded-md border p-3" disabled={update.isPending}>
              <legend className="px-1 text-sm font-medium">按任务分配工时</legend>
              <p className="text-xs leading-relaxed text-muted-foreground">
                留空的任务自动分配剩余小时。已完成任务只读，协助人不单独占用工时。
                {plan.spent > 0 && ` 前轮已报 ${plan.spent} 小时。`}
              </p>
              {original.executions.filter(task => task.round === plan.latest).map(task => {
                const done = task.status === 'done';
                const value = individual[task.id] ?? '';
                return (
                  <div key={task.id} className="flex items-center justify-between gap-3">
                    <div className="min-w-0 space-y-1">
                      <UserDisplay value={[task.assigneeId]} size="small" />
                      <p className="break-all text-xs text-muted-foreground">{task.taskTitle}</p>
                    </div>
                    {done ? (
                      <div className="shrink-0 text-right text-xs text-muted-foreground">
                        已完成 · {task.actualWorkdays == null ? '缺报' : `实报 ${task.actualWorkdays} 小时`}
                        {task.estimatedHours != null && <div>原预期 {task.estimatedHours} 小时</div>}
                      </div>
                    ) : (
                      <div className="w-28 shrink-0 text-right">
                        <Input aria-label={`${task.taskTitle} 个人预期小时`} type="number" inputMode="numeric"
                          min={1} max={999} step={1} className="tnum text-right" placeholder="自动"
                          value={value} aria-invalid={invalidEntry(value)}
                          onChange={event => setIndividual({ ...individual, [task.id]: event.target.value })} />
                        <p className="tnum mt-1 text-xs text-muted-foreground">
                          {invalidEntry(value) || hoursInvalid || plan.error ? '—'
                            : `${value ? '指定' : '自动'} ${plan.shares.get(task.id)} 小时`}
                        </p>
                      </div>
                    )}
                  </div>
                );
              })}
              <div aria-live="polite" className="border-t pt-2 text-xs leading-relaxed">
                {splitError ? <p role="alert" className="text-destructive">{splitError}</p> :
                  <p className="text-muted-foreground">本轮可分配 {plan.available} 小时 · 已指定 {plan.specified} 小时</p>}
                {!splitError && entries.some(task => plan.shares.get(task.id) === 0) &&
                  <p className="mt-1 text-destructive">有未完成任务预留为 0 小时，请核对整单和个人预期。</p>}
              </div>
            </fieldset>
          )}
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
