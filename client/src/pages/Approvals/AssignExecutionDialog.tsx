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
import { useAssignExecution } from '@client/src/hooks/use-demands';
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
    estimatedWorkdays: z.string().trim(),
  })
  .refine(
    (data) =>
      data.estimatedWorkdays.length === 0 ||
      (/^\d+(\.\d+)?$/.test(data.estimatedWorkdays) &&
        Number(data.estimatedWorkdays) > 0),
    { message: '预估工作日需为大于 0 的数字', path: ['estimatedWorkdays'] },
  )
  .refine(
    (data) =>
      !data.planStart ||
      !data.planEnd ||
      dayjs(data.planEnd).isAfter(dayjs(data.planStart)),
    { message: '计划结束日期需晚于开始日期', path: ['planEnd'] },
  );

type AssignFormData = z.infer<typeof assignSchema>;

/** 待分派需求补建执行任务：执行人 + 计划周期，提交后需求进入执行中 */
const AssignExecutionDialog = ({
  demand,
  onClose,
}: AssignExecutionDialogProps) => {
  const assign = useAssignExecution();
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
      estimatedWorkdays: '',
    },
  });

  useEffect(() => {
    if (!demand) return;
    setStartOpen(false);
    setEndOpen(false);
    form.reset({
      taskTitle: demand.title,
      assigneeId: '',
      planStart: dayjs().format('YYYY-MM-DD'),
      planEnd: '',
      estimatedWorkdays: '',
    });
  }, [demand, form]);

  const onSubmit = form.handleSubmit(async (data: AssignFormData) => {
    if (!demand || isPending) return;
    const workdays: string = data.estimatedWorkdays.trim();
    const body: AssignExecutionRequest = {
      taskTitle: data.taskTitle.trim(),
      assigneeId: data.assigneeId,
      planStart: data.planStart.length > 0 ? data.planStart : null,
      planEnd: data.planEnd.length > 0 ? data.planEnd : null,
      estimatedWorkdays: workdays.length > 0 ? Number(workdays) : null,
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
      <DialogContent className="max-w-lg">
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

            <div className="flex flex-wrap gap-4">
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
                              <span className="tnum truncate">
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
                              <span className="tnum truncate">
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

            <FormField
              control={form.control}
              name="estimatedWorkdays"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>预估工作日</FormLabel>
                  <FormControl>
                    <Input
                      type="number"
                      inputMode="decimal"
                      min={0}
                      step={0.5}
                      placeholder="如：5（可不填）"
                      {...field}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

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
              <Button type="submit" disabled={isPending}>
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
