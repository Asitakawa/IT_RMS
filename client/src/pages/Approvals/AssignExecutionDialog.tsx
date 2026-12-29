import { useEffect, useState } from 'react';
import dayjs from 'dayjs';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { CalendarIcon, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Calendar } from '@/components/ui/calendar';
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
import { Input } from '@/components/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { UserSelect } from '@/components/business-ui/user-select';
import { DispatchPanel } from '../Analytics/DispatchPanel';
import { useDemandDetail, useAssignExecution } from '@client/src/hooks/use-demands';
import { extractApiErrorMessage } from '@client/src/utils/api-error';
import type {
  AssignExecutionRequest,
  DemandSummary,
} from '@shared/api.interface';

interface AssignExecutionDialogProps {
  demand: DemandSummary | null;
  onClose: () => void;
}

const assignSchema = z
  .object({
    taskTitle: z
      .string()
      .trim()
      .min(1, '请填写任务标题')
      .max(200, '任务标题不超过 200 字'),
    assigneeId: z.string().min(1, '请选择执行人'),
    planStart: z.string(),
    planEnd: z.string(),
    estimatedWorkload: z.string().trim(),
  })
  .refine(
    (data) =>
      data.estimatedWorkload.length === 0 ||
      /^[1-9]\d{0,2}$/.test(data.estimatedWorkload),
    { message: '预期工时需为 1–999 的整数', path: ['estimatedWorkload'] },
  );

type AssignFormData = z.infer<typeof assignSchema>;
const todayInBeijing = () => new Date(Date.now() + 8 * 3600_000).toISOString().slice(0, 10);

/** 待分派需求补建执行任务：执行人 + 计划周期，提交后需求进入执行中 */
const AssignExecutionDialog = ({
  demand,
  onClose,
}: AssignExecutionDialogProps) => {
  const assign = useAssignExecution();
  const { data: detail } = useDemandDetail(demand?.id);
  const isPending = assign.isPending;
  const [startOpen, setStartOpen] = useState<boolean>(false);
  const [endOpen, setEndOpen] = useState<boolean>(false);

  const form = useForm<AssignFormData>({
    resolver: zodResolver(assignSchema),
    defaultValues: {
      taskTitle: '',
      assigneeId: '',
      planStart: '',
      planEnd: '',
      estimatedWorkload: '',
    },
  });

  useEffect(() => {
    if (!demand) return;
    setStartOpen(false);
    setEndOpen(false);
    form.reset({
      taskTitle: demand.title,
      assigneeId: '',
      planStart: todayInBeijing(),
      planEnd: '',
      estimatedWorkload: '',
    });
  }, [demand, form]);

  const hoursInput = form.watch('estimatedWorkload');
  const explicitEnd = form.watch('planEnd');
  const plannedEnd = explicitEnd || detail?.plannedLaunchDate || null;
  const plannedStart = form.watch('planStart') || todayInBeijing();
  const invalidRange = plannedEnd !== null && plannedEnd < plannedStart;
  const selected = form.watch('assigneeId');
  const onSubmit = form.handleSubmit(async (data: AssignFormData) => {
    if (!demand || isPending || invalidRange) return;
    const hours: string = data.estimatedWorkload.trim();
    const body: AssignExecutionRequest = {
      taskTitle: data.taskTitle.trim(),
      assigneeId: data.assigneeId,
      planStart: plannedStart,
      planEnd: plannedEnd,
      estimatedWorkload: hours.length > 0 ? Number(hours) : undefined,
    };
    try {
      await assign.mutateAsync({ id: demand.id, body });
      toast.success('已创建执行任务，需求进入执行中');
      onClose();
    } catch (error) {
      toast.error(
        extractApiErrorMessage(error, '创建执行任务失败，请稍后重试'),
      );
    }
  });

  return (
    <Dialog
      open={Boolean(demand)}
      onOpenChange={(open: boolean) => {
        if (!open && !isPending) {
          onClose();
        }
      }}
    >
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>创建执行任务</DialogTitle>
          <DialogDescription>
            {demand
              ? `${demand.demandNo} · ${demand.title}`
              : '为该需求指定执行人与计划周期'}
          </DialogDescription>
        </DialogHeader>

        <Form {...form}>
          <form onSubmit={onSubmit} className="space-y-4">
            <FormField
              control={form.control}
              name="taskTitle"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>
                    任务标题{' '}
                    <span aria-hidden="true" className="text-destructive">
                      *
                    </span>
                  </FormLabel>
                  <FormControl>
                    <Input
                      maxLength={200}
                      placeholder="执行任务标题，默认与需求标题一致"
                      {...field}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="assigneeId"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>
                    执行人{' '}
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
                      placeholder="选择负责执行此需求的人员"
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <div className="grid min-w-0 grid-cols-1 gap-4 sm:grid-cols-2">
              <FormField
                control={form.control}
                name="planStart"
                render={({ field }) => (
                  <FormItem className="min-w-0 flex-1">
                    <FormLabel>计划开始</FormLabel>
                    <div className="flex items-center gap-2">
                      <Popover open={startOpen} onOpenChange={setStartOpen}>
                        <PopoverTrigger asChild>
                          <FormControl>
                            <Button
                              type="button"
                              variant="outline"
                              className="min-w-0 flex-1 justify-start font-normal"
                            >
                              <CalendarIcon aria-hidden="true" />
                              <span className="tnum min-w-0 truncate">
                                {field.value
                                  ? dayjs(field.value).format('YYYY-MM-DD')
                                  : '选择日期'}
                              </span>
                            </Button>
                          </FormControl>
                        </PopoverTrigger>
                        <PopoverContent className="w-auto p-0" align="start">
                          <Calendar
                            mode="single"
                            selected={
                              field.value ? new Date(field.value) : undefined
                            }
                            onSelect={(date: Date | undefined) => {
                              field.onChange(
                                date ? dayjs(date).format('YYYY-MM-DD') : '',
                              );
                              setStartOpen(false);
                            }}
                          />
                        </PopoverContent>
                      </Popover>
                      {field.value ? (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="shrink-0 text-muted-foreground"
                          onClick={() => field.onChange('')}
                        >
                          清空
                        </Button>
                      ) : null}
                    </div>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="planEnd"
                render={({ field }) => (
                  <FormItem className="min-w-0 flex-1">
                    <FormLabel>计划结束</FormLabel>
                    <div className="flex items-center gap-2">
                      <Popover open={endOpen} onOpenChange={setEndOpen}>
                        <PopoverTrigger asChild>
                          <FormControl>
                            <Button
                              type="button"
                              variant="outline"
                              className="min-w-0 flex-1 justify-start font-normal"
                            >
                              <CalendarIcon aria-hidden="true" />
                              <span className="tnum min-w-0 truncate">
                                {field.value
                                  ? dayjs(field.value).format('YYYY-MM-DD')
                                  : '选择日期'}
                              </span>
                            </Button>
                          </FormControl>
                        </PopoverTrigger>
                        <PopoverContent className="w-auto p-0" align="start">
                          <Calendar
                            mode="single"
                            selected={
                              field.value ? new Date(field.value) : undefined
                            }
                            onSelect={(date: Date | undefined) => {
                              field.onChange(
                                date ? dayjs(date).format('YYYY-MM-DD') : '',
                              );
                              setEndOpen(false);
                            }}
                          />
                        </PopoverContent>
                      </Popover>
                      {field.value ? (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="shrink-0 text-muted-foreground"
                          onClick={() => field.onChange('')}
                        >
                          清空
                        </Button>
                      ) : null}
                    </div>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>

            {invalidRange ? (
              <p className="text-sm text-destructive" role="alert">
                {explicitEnd ? '计划结束日期不能早于开始日期。'
                  : `原上线日 ${plannedEnd} 早于开始日期，请重新选择计划结束日期。`}
              </p>
            ) : !explicitEnd && plannedEnd ? (
              <p className="text-xs text-muted-foreground">未选结束日，沿用原上线日 {plannedEnd}。</p>
            ) : null}

            <FormField
              control={form.control}
              name="estimatedWorkload"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>整单预期工时（小时）</FormLabel>
                  <FormControl>
                    <Input
                      type="number"
                      inputMode="numeric"
                      min={1}
                      max={999}
                      step={1}
                      placeholder={detail?.estimatedWorkload
                        ? `留空保留原预估 ${detail.estimatedWorkload} 小时`
                        : '填写预计投入，如 5 小时（可不填）'}
                      {...field}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            {detail?.viewerIsAdmin && detail.executionMode !== 'external' && !invalidRange && (
              <DispatchPanel
                input={{
                  categoryId: detail.categoryId ?? undefined,
                  demandId: detail.id,
                  hours: hoursInput ? Number(hoursInput) : detail.estimatedWorkload ?? undefined,
                  start: plannedStart,
                  due: plannedEnd ?? undefined,
                }}
                selected={selected}
                onChoose={(id) => form.setValue('assigneeId', id, {
                  shouldValidate: true, shouldDirty: true,
                })}
                onEstimate={(hours) => form.setValue('estimatedWorkload', String(hours), {
                  shouldValidate: true, shouldDirty: true,
                })}
              />
            )}
            <p className="text-[11px] leading-4 text-muted-foreground">
              提交后需求进入「执行中」，并通知执行人与需求提交人。
            </p>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={onClose}
                disabled={isPending}
              >
                取消
              </Button>
              <Button type="submit" disabled={isPending || invalidRange}>
                {isPending ? (
                  <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                ) : null}
                {isPending ? '创建中…' : '创建任务'}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
};

export default AssignExecutionDialog;
